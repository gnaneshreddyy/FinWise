import { analyzeFinances } from './engine.js';
import { normalizeTransactions } from './transactions.js';
import { merchantKey } from './merchants.js';
import { addDays, median, round2 } from './stats.js';
import { toDateKey } from './dates.js';

// Weekly digest: what happened last week, judged against this user's own normal
// week, plus what is coming next. Every figure is computed here; the optional AI
// recap only rewords these facts (and is grounding-checked against them).

const COMPARISON_WEEKS = 8;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// The most recent complete Monday-to-Sunday week before `now`.
export function lastCompleteWeek(now = new Date()) {
  const today = toDateKey(now);
  const daysSinceMonday = (now.getDay() + 6) % 7;
  const start = addDays(today, -daysSinceMonday - 7);
  return { start, end: addDays(start, 6) };
}

export function weekLabel(start, end) {
  const [, startMonth, startDay] = start.split('-').map(Number);
  const [, endMonth, endDay] = end.split('-').map(Number);
  return startMonth === endMonth
    ? `${startDay}–${endDay} ${MONTHS[endMonth - 1]}`
    : `${startDay} ${MONTHS[startMonth - 1]} – ${endDay} ${MONTHS[endMonth - 1]}`;
}

const inRange = (row, start, end) => row.date >= start && row.date <= end;
const sumOut = (rows) => round2(rows.filter((row) => row.amount < 0).reduce((sum, row) => sum - row.amount, 0));
const sumIn = (rows) => round2(rows.filter((row) => row.amount > 0).reduce((sum, row) => sum + row.amount, 0));
const describe = (row) => ({ date: row.date, description: row.description || '(no note)', category: row.category, amount: round2(Math.abs(row.amount)) });

function byCategory(rows) {
  const totals = new Map();
  rows.filter((row) => row.amount < 0).forEach((row) => totals.set(row.category, (totals.get(row.category) || 0) - row.amount));
  return totals;
}

export function buildWeeklyDigest(transactions = [], { now = new Date(), budgets = [], goals = [], profile = null, week = lastCompleteWeek(now) } = {}) {
  const rows = normalizeTransactions(transactions).filter((row) => row.date <= toDateKey(now));
  const weekRows = rows.filter((row) => inRange(row, week.start, week.end));
  const firstDate = rows.at(-1)?.date ?? null;

  // Earlier full weeks that fall inside the user's history form the baseline.
  const priorWeeks = Array.from({ length: COMPARISON_WEEKS }, (_, index) => {
    const start = addDays(week.start, -7 * (index + 1));
    return { start, end: addDays(start, 6) };
  }).filter((prior) => firstDate && prior.start >= firstDate);
  const priorRows = priorWeeks.map((prior) => rows.filter((row) => inRange(row, prior.start, prior.end)));
  // Whole rupees: a median of an even number of weeks would otherwise show "₹5,306.5".
  const typicalSpent = priorRows.length >= 2 ? Math.round(median(priorRows.map(sumOut))) : null;

  const spent = sumOut(weekRows);
  const categories = byCategory(weekRows);
  const priorCategories = priorRows.map(byCategory);
  const topCategories = [...categories.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([category, amount]) => {
      const usual = priorCategories.length >= 2 ? Math.round(median(priorCategories.map((totals) => totals.get(category) || 0))) : null;
      return {
        category,
        amount: round2(amount),
        share: spent > 0 ? round2(amount / spent) : 0,
        usual_week: usual,
        difference_vs_usual: usual === null ? null : round2(amount - usual),
      };
    });

  // Merchants seen for the first time this week (only meaningful with history).
  const seenBefore = new Set(rows.filter((row) => row.date < week.start).map((row) => merchantKey(row.description)).filter(Boolean));
  const newMerchants =
    priorWeeks.length >= 2
      ? [...new Map(weekRows.filter((row) => row.amount < 0 && merchantKey(row.description) && !seenBefore.has(merchantKey(row.description))).map((row) => [merchantKey(row.description), row])).values()]
          .sort((a, b) => a.amount - b.amount)
          .slice(0, 3)
          .map(describe)
      : [];

  const analysis = analyzeFinances(transactions, { now, profile, budgets, goals });
  const today = toDateKey(now);
  const nextWeekEnd = addDays(today, 7);

  return {
    week: { ...week, label: weekLabel(week.start, week.end) },
    generated_on: today,
    has_activity: weekRows.length > 0,
    spent,
    earned: sumIn(weekRows),
    net: round2(sumIn(weekRows) - spent),
    transaction_count: weekRows.length,
    days_logged: new Set(weekRows.map((row) => row.date)).size,
    typical_week_spent: typicalSpent,
    weeks_compared: priorRows.length,
    difference_vs_typical: typicalSpent === null ? null : round2(spent - typicalSpent),
    change_vs_typical_pct: typicalSpent ? round2(((spent - typicalSpent) / typicalSpent) * 100) : null,
    top_categories: topCategories,
    biggest_expenses: [...weekRows].filter((row) => row.amount < 0).sort((a, b) => a.amount - b.amount).slice(0, 3).map(describe),
    new_merchants: newMerchants,
    coming_up: analysis.forecast.upcoming
      .filter((event) => event.date <= nextWeekEnd)
      .slice(0, 5)
      .map(({ date, label, amount }) => ({ date, label, amount: round2(Math.abs(amount)), direction: amount > 0 ? 'money_in' : 'money_out' })),
    budgets_needing_attention: analysis.budgets
      .filter((budget) => budget.status !== 'on_track')
      .map(({ category, limit, spent: monthSpent, remaining, status }) => ({ category, limit, spent: monthSpent, remaining, status })),
    goals: analysis.goals.map(({ name, savedAmount, targetAmount, progress, status }) => ({ name, saved: savedAmount, target: targetAmount, progress, status })),
    unusual: analysis.anomalies.slice(0, 2).map((anomaly) =>
      anomaly.type === 'category_pace'
        ? { kind: 'category_running_high', category: anomaly.category, so_far_this_month: anomaly.amount, usual_by_now: anomaly.usual }
        : { kind: 'large_payment', description: anomaly.description, date: anomaly.date, amount: anomaly.amount, usual: anomaly.usual }
    ),
    forecast: {
      lowest_balance: analysis.forecast.lowest.balance,
      lowest_on: analysis.forecast.lowest.date,
      goes_negative_on: analysis.forecast.firstNegativeDate,
    },
  };
}

const rupees = (value) => `₹${Math.round(value).toLocaleString('en-IN')}`;
const titleCase = (text) => text.charAt(0).toUpperCase() + text.slice(1);

// Plain sentences built only from the digest's own numbers. Used when the AI
// recap is skipped (cron runs) or fails the grounding check.
export function computedDigestSummary(digest) {
  if (!digest.has_activity) {
    return `Nothing was logged for ${digest.week.label}. A quick add takes seconds and keeps next week's digest useful.`;
  }
  const parts = [`You spent ${rupees(digest.spent)} across ${digest.transaction_count} transactions in ${digest.week.label}.`];
  if (digest.difference_vs_typical !== null && Math.abs(digest.difference_vs_typical) >= 1) {
    parts.push(
      `That is ${rupees(Math.abs(digest.difference_vs_typical))} ${digest.difference_vs_typical > 0 ? 'more' : 'less'} than your typical week of ${rupees(digest.typical_week_spent)}.`
    );
  }
  const top = digest.top_categories[0];
  if (top) parts.push(`${titleCase(top.category)} was the biggest category at ${rupees(top.amount)}.`);
  if (digest.coming_up.length) {
    const next = digest.coming_up.find((event) => event.direction === 'money_out');
    if (next) {
      const [, month, day] = next.date.split('-').map(Number);
      parts.push(`Coming up: ${next.label} (${rupees(next.amount)}) on ${day} ${MONTHS[month - 1]}.`);
    }
  }
  return parts.join(' ');
}
