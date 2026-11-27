import { z } from 'zod';
import { analyzeFinances, summarizeForModel } from '../finance/engine.js';
import { forecastCashflow } from '../finance/forecast.js';
import { normalizeTransactions } from '../finance/transactions.js';
import { merchantKey } from '../finance/merchants.js';
import { PERIODS, resolvePeriod } from '../finance/periods.js';
import { daysBetween, round2 } from '../finance/stats.js';
import { toDateKey } from '../finance/dates.js';
import { TRANSACTION_CATEGORIES } from '../schemas.js';
import { searchGuides } from '../knowledge/guides.js';
import { createIndex, search } from '../knowledge/retrieval.js';

// The assistant's tools. The model decides WHAT to look up; these functions do
// every calculation, so any figure in a reply can be traced to a tool result.
// All executors are pure: they only read the context built from the user's data.

const DIRECTIONS = ['money_out', 'money_in'];

const periodJson = {
  period: { type: 'string', enum: PERIODS, description: 'Named period. Use "custom" with from/to for anything else (e.g. a specific month).' },
  from: { type: 'string', description: 'YYYY-MM-DD, only with period "custom".' },
  to: { type: 'string', description: 'YYYY-MM-DD, only with period "custom".' },
};
const periodZod = {
  period: z.enum(PERIODS).default('this_month'),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
};
const filterJson = {
  category: { type: 'string', enum: TRANSACTION_CATEGORIES, description: 'Only this category.' },
  merchant: { type: 'string', description: 'Only transactions whose description matches this text, e.g. "swiggy".' },
  direction: { type: 'string', enum: DIRECTIONS, description: 'money_out (spending, default) or money_in (income).' },
};
const filterZod = {
  category: z.enum(TRANSACTION_CATEGORIES).optional(),
  merchant: z.string().trim().min(1).max(40).optional(),
  direction: z.enum(DIRECTIONS).default('money_out'),
};

// `searchConversations(query)` is optional and async: the server passes one that
// searches the user's earlier chats; tests and evals can pass a stub.
export function createToolContext({ transactions = [], budgets = [], goals = [], profile = null, now = new Date(), searchConversations = null } = {}) {
  const today = toDateKey(now);
  let analysis;
  let historyIndex;
  const rows = normalizeTransactions(transactions).filter((row) => row.date <= today);
  return {
    now,
    today,
    transactions,
    budgets,
    goals,
    rows,
    searchConversations,
    get analysis() {
      analysis ??= analyzeFinances(transactions, { now, profile, budgets, goals });
      return analysis;
    },
    get historyIndex() {
      historyIndex ??= createIndex(rows.map((row, index) => ({ id: index, row, text: `${row.description} ${row.category}` })));
      return historyIndex;
    },
  };
}

function selectRows(context, { from, to, category, merchant, direction }) {
  const needle = merchant ? merchantKey(merchant) || merchant.toLowerCase() : null;
  return context.rows.filter((row) => {
    if (row.date < from || row.date > to) return false;
    if (direction === 'money_in' ? row.amount <= 0 : row.amount >= 0) return false;
    if (category && row.category !== category) return false;
    if (needle) {
      const text = row.description.toLowerCase();
      if (!merchantKey(row.description).includes(needle) && !text.includes(merchant.toLowerCase())) return false;
    }
    return true;
  });
}

const amountOf = (row) => round2(Math.abs(row.amount));
const describe = (row) => ({ date: row.date, description: row.description || '(no note)', category: row.category, amount: amountOf(row) });

function groupRows(rows, groupBy, total) {
  const groups = new Map();
  rows.forEach((row) => {
    const key = groupBy === 'month' ? row.date.slice(0, 7) : groupBy === 'merchant' ? merchantKey(row.description) || '(no note)' : row.category;
    const group = groups.get(key) || { key, amount: 0, count: 0 };
    group.amount += Math.abs(row.amount);
    group.count += 1;
    groups.set(key, group);
  });
  return [...groups.values()]
    .map((group) => ({ ...group, amount: round2(group.amount), share: total > 0 ? round2(group.amount / total) : 0 }))
    .sort((a, b) => (groupBy === 'month' ? a.key.localeCompare(b.key) : b.amount - a.amount))
    .slice(0, 12);
}

function summarizeRange(context, args) {
  const range = resolvePeriod(args, context.now);
  const rows = selectRows(context, { ...range, ...args });
  const total = round2(rows.reduce((sum, row) => sum + Math.abs(row.amount), 0));
  return { range, rows, total };
}

export const TOOLS = [
  {
    name: 'get_overview',
    description: 'Balance, this month and last month totals, usual monthly income and spending, savings rate. Start here for general "how am I doing" questions.',
    parameters: {},
    schema: z.object({}),
    run(context) {
      const { snapshot } = context.analysis;
      const { current_month: current, previous_month: previous, trailing_average: usual } = snapshot;
      return {
        as_of: snapshot.as_of,
        has_data: snapshot.has_data,
        balance: snapshot.all_time.net_balance,
        transaction_count: snapshot.all_time.transaction_count,
        first_transaction_date: snapshot.all_time.first_transaction_date,
        this_month: {
          month: current.month,
          days_elapsed: current.days_elapsed,
          income: current.income,
          spent: current.expenses,
          net: current.net,
          savings_rate: current.savings_rate,
          projected_month_spending: current.projected_expenses,
          top_categories: current.by_category.slice(0, 4),
        },
        last_month: { month: previous.month, income: previous.income, spent: previous.expenses, net: previous.net, savings_rate: previous.savings_rate },
        usual_month: { months_used: usual.months_used, income: usual.monthly_income, spent: usual.monthly_expenses, savings_rate: usual.savings_rate },
        // Names only, so the model knows to call get_budgets_and_goals instead of
        // suggesting the user "set up a budget" they already have.
        budgets_set_for: context.budgets.map((budget) => budget.category),
        goals_set: context.goals.map((goal) => goal.name),
      };
    },
  },
  {
    name: 'get_spending_summary',
    description: 'Total spent (or earned) in a period, optionally for one category or merchant, with a breakdown and the largest transactions.',
    parameters: {
      ...periodJson,
      ...filterJson,
      group_by: { type: 'string', enum: ['category', 'merchant', 'month'], description: 'Breakdown to return. Default category.' },
    },
    schema: z.object({ ...periodZod, ...filterZod, group_by: z.enum(['category', 'merchant', 'month']).default('category') }),
    run(context, args) {
      const { range, rows, total } = summarizeRange(context, args);
      const days = daysBetween(range.from, range.to) + 1;
      return {
        period: range,
        filters: { category: args.category ?? null, merchant: args.merchant ?? null, direction: args.direction },
        total,
        transaction_count: rows.length,
        average_per_transaction: rows.length ? round2(total / rows.length) : 0,
        // Only meaningful for bounded periods; all-time averages are skipped.
        average_per_day: args.period === 'all_time' ? null : round2(total / days),
        breakdown: groupRows(rows, args.group_by, total),
        largest: [...rows].sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount)).slice(0, 3).map(describe),
      };
    },
  },
  {
    name: 'compare_periods',
    description: 'Compare spending (or income) between two periods, e.g. this month vs last month, optionally for one category. Returns both totals, the difference and the percentage change.',
    parameters: {
      current: { type: 'object', properties: periodJson, description: 'The period being judged, e.g. {"period":"this_month"}.' },
      previous: { type: 'object', properties: periodJson, description: 'The baseline, e.g. {"period":"last_month"}.' },
      ...filterJson,
    },
    schema: z.object({ current: z.object(periodZod), previous: z.object(periodZod), ...filterZod }),
    run(context, args) {
      const filters = { category: args.category, merchant: args.merchant, direction: args.direction };
      const a = summarizeRange(context, { ...args.current, ...filters });
      const b = summarizeRange(context, { ...args.previous, ...filters });
      const byCategory = (rows) => new Map(groupRows(rows, 'category', 0).map((group) => [group.key, group.amount]));
      const categoriesA = byCategory(a.rows);
      const categoriesB = byCategory(b.rows);
      const categoryChanges = [...new Set([...categoriesA.keys(), ...categoriesB.keys()])]
        .map((category) => {
          const now = categoriesA.get(category) || 0;
          const before = categoriesB.get(category) || 0;
          return { category, current: now, previous: before, difference: round2(now - before) };
        })
        .sort((x, y) => Math.abs(y.difference) - Math.abs(x.difference))
        .slice(0, 5);
      return {
        current: { period: a.range, total: a.total, transaction_count: a.rows.length },
        previous: { period: b.range, total: b.total, transaction_count: b.rows.length },
        difference: round2(a.total - b.total),
        change_pct: b.total > 0 ? round2(((a.total - b.total) / b.total) * 100) : null,
        biggest_category_changes: args.category ? [] : categoryChanges,
        note: a.range.to === context.today && args.current.period === 'this_month' ? 'The current month is not finished yet.' : null,
      };
    },
  },
  {
    name: 'list_transactions',
    description: 'Individual transactions in a period: the largest or most recent, filtered by category, merchant or direction.',
    parameters: {
      ...periodJson,
      ...filterJson,
      sort: { type: 'string', enum: ['largest', 'recent'], description: 'Default largest.' },
      limit: { type: 'integer', minimum: 1, maximum: 15, description: 'Default 5.' },
    },
    schema: z.object({ ...periodZod, ...filterZod, sort: z.enum(['largest', 'recent']).default('largest'), limit: z.number().int().min(1).max(15).default(5) }),
    run(context, args) {
      const { range, rows, total } = summarizeRange(context, args);
      const sorted = args.sort === 'recent' ? [...rows].sort((a, b) => b.date.localeCompare(a.date)) : [...rows].sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
      return { period: range, matching_count: rows.length, matching_total: total, transactions: sorted.slice(0, args.limit).map(describe) };
    },
  },
  {
    name: 'get_recurring_payments',
    description: 'Detected repeating payments and income (rent, salary, subscriptions, EMIs) with amounts, cadence and next expected date, plus monthly totals.',
    parameters: {},
    schema: z.object({}),
    run(context) {
      const { recurring, recurringSummary } = context.analysis;
      return {
        monthly_totals: {
          recurring_income: recurringSummary.monthlyIncome,
          committed_spending: recurringSummary.monthlyCommitted,
          subscriptions: recurringSummary.monthlySubscriptions,
        },
        items: recurring
          .filter((item) => item.active)
          .slice(0, 15)
          .map((item) => ({
            label: item.label,
            category: item.category,
            direction: item.direction === 'income' ? 'money_in' : 'money_out',
            cadence: item.cadence,
            amount: item.typicalAmount,
            monthly_equivalent: item.monthlyEquivalent,
            next_date: item.nextDate,
            is_subscription: item.isSubscription,
          })),
      };
    },
  },
  {
    name: 'get_cashflow_forecast',
    description: 'Projected balance for the next N days from known recurring payments and the usual daily spend: lowest point, whether it goes negative, and upcoming payments.',
    parameters: { days: { type: 'integer', minimum: 7, maximum: 90, description: 'Horizon in days. Default 30.' } },
    schema: z.object({ days: z.number().int().min(7).max(90).default(30) }),
    run(context, args) {
      const forecast = forecastCashflow(context.transactions, { now: context.now, recurring: context.analysis.recurring, horizon: 'days', days: args.days });
      return {
        balance_now: forecast.startingBalance,
        end_date: forecast.endDate,
        projected_end_balance: forecast.endingBalance,
        lowest_balance: forecast.lowest.balance,
        lowest_on: forecast.lowest.date,
        goes_negative_on: forecast.firstNegativeDate,
        everyday_spend_per_day: forecast.assumptions.everydaySpendPerDay,
        upcoming_income: forecast.assumptions.upcomingIncome,
        upcoming_committed: forecast.assumptions.upcomingCommitted,
        upcoming: forecast.upcoming.slice(0, 10).map(({ date, label, amount }) => ({ date, label, amount })),
      };
    },
  },
  {
    name: 'simulate_purchase',
    description: 'Answer "can I afford X": adds a one-off purchase to the forecast and reports the balance before and after, the new lowest point, whether it goes negative, and how much it delays savings goals.',
    parameters: {
      amount: { type: 'number', description: 'Purchase amount in rupees.' },
      date: { type: 'string', description: 'YYYY-MM-DD. Default today.' },
      label: { type: 'string', description: 'What it is, e.g. "phone".' },
    },
    schema: z.object({
      amount: z.number().positive().max(100_000_000),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      label: z.string().trim().max(60).default('purchase'),
    }),
    run(context, args) {
      const date = !args.date || args.date < context.today ? context.today : args.date;
      const days = Math.min(Math.max(30, daysBetween(context.today, date) + 14), 120);
      const forecast = forecastCashflow(context.transactions, { now: context.now, recurring: context.analysis.recurring, horizon: 'days', days });
      const series = forecast.series.map((point) => ({ ...point, after: round2(point.date >= date ? point.balance - args.amount : point.balance) }));
      const onDate = series.find((point) => point.date >= date) || series.at(-1);
      const lowestAfter = series.reduce((low, point) => (point.after < low.after ? point : low), series[0]);
      const capacity = context.analysis.monthlyCapacity;
      return {
        purchase: { amount: round2(args.amount), date, label: args.label },
        balance_before_purchase: onDate.balance,
        balance_after_purchase: round2(onDate.balance - args.amount),
        lowest_balance_without: forecast.lowest.balance,
        lowest_balance_with: lowestAfter.after,
        lowest_with_on: lowestAfter.date,
        goes_negative_on_with: series.find((point) => point.after < 0)?.date ?? null,
        horizon_end: forecast.endDate,
        usual_monthly_surplus: capacity,
        months_of_usual_surplus: capacity > 0 ? round2(args.amount / capacity) : null,
        goal_delays: context.analysis.goals
          .filter((goal) => goal.status !== 'reached')
          .map((goal) => ({ goal: goal.name, delay_days: capacity > 0 ? Math.ceil((args.amount / capacity) * 30.44) : null })),
      };
    },
  },
  {
    name: 'get_budgets_and_goals',
    description: "The user's monthly category budgets (spent, remaining, projected, daily allowance) and savings goals (required per month, shortfall, projected completion).",
    parameters: {},
    schema: z.object({}),
    run(context) {
      const digest = summarizeForModel(context.analysis);
      return { usual_monthly_surplus: digest.usual_monthly_surplus, budgets: digest.budgets, goals: digest.goals };
    },
  },
  {
    name: 'get_unusual_spending',
    description: 'Spending that is unusual for this user: categories running well above their normal pace this month, and single payments far above the usual amount.',
    parameters: {},
    schema: z.object({}),
    run(context) {
      return { findings: summarizeForModel(context.analysis).unusual_spending };
    },
  },
  {
    name: 'search_finance_guides',
    description:
      'Search curated, dated guides on Indian personal finance (income tax regimes and slabs, 80C/80D, PPF, EPF, NPS, SIPs, capital gains, FDs, deposit insurance, credit cards, credit score, UPI fraud, loan apps, insurance). Use for any rule, limit, rate or "what is / how does" question instead of answering from memory.',
    parameters: { query: { type: 'string', description: 'The question in plain words, e.g. "PPF yearly limit".' } },
    schema: z.object({ query: z.string().trim().min(2).max(200) }),
    run(_context, args) {
      const results = searchGuides(args.query, { limit: 3 });
      return {
        results: results.map(({ title, source, reviewed, excerpt }) => ({ title, source: source.name, url: source.url, reviewed, excerpt })),
        note: results.length
          ? 'Educational information. Cite the guide title. Rates and rules change; mention the reviewed date for any rate.'
          : 'No guide covers this. Say so instead of answering from memory.',
      };
    },
  },
  {
    name: 'search_my_history',
    description:
      "Search the user's own past: transactions by what they were for (e.g. \"gym\", \"flight\", \"birthday gift\") and earlier conversations with you. Use for \"when did I last...\", \"how often do I...\", or \"what did we discuss about...\".",
    parameters: { query: { type: 'string', description: 'What to look for, e.g. "netflix" or "laptop goal".' } },
    schema: z.object({ query: z.string().trim().min(2).max(120) }),
    async run(context, args) {
      const matches = search(context.historyIndex, args.query, { limit: 40 }).map((hit) => hit.row);
      const sorted = [...matches].sort((a, b) => b.date.localeCompare(a.date));
      const total = round2(sorted.reduce((sum, row) => sum + Math.abs(row.amount), 0));
      const conversations = context.searchConversations ? await context.searchConversations(args.query) : [];
      return {
        transactions: {
          matching_count: sorted.length,
          matching_total: total,
          most_recent: sorted[0] ? describe(sorted[0]) : null,
          oldest: sorted.length > 1 ? describe(sorted.at(-1)) : null,
          recent: sorted.slice(0, 8).map(describe),
        },
        past_conversations: conversations.slice(0, 4),
      };
    },
  },
];

const TOOLS_BY_NAME = new Map(TOOLS.map((tool) => [tool.name, tool]));

// OpenAI-compatible "tools" array for the chat completions API.
export function toolDefinitions(tools = TOOLS) {
  return tools.map((tool) => ({
    type: 'function',
    function: {
      name: tool.name,
      description: tool.description,
      parameters: { type: 'object', properties: tool.parameters, additionalProperties: false },
    },
  }));
}

// Runs one tool call. Never throws: bad arguments or failures come back as
// { error } so the model can correct itself on the next step. Most tools are
// synchronous; async ones (history search) return a promise that also never rejects.
export function executeTool(context, name, rawArgs) {
  const tool = TOOLS_BY_NAME.get(name);
  if (!tool) return { error: `Unknown tool "${name}".` };
  let args = rawArgs;
  if (typeof rawArgs === 'string') {
    try {
      args = rawArgs.trim() ? JSON.parse(rawArgs) : {};
    } catch {
      return { error: 'Arguments were not valid JSON.' };
    }
  }
  const parsed = tool.schema.safeParse(args ?? {});
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { error: `Invalid arguments: ${issue.path.join('.') || 'input'} ${issue.message}` };
  }
  try {
    const result = tool.run(context, parsed.data);
    return result instanceof Promise ? result.catch((error) => ({ error: error.message })) : result;
  } catch (error) {
    return { error: error.message };
  }
}

