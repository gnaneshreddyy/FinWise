import { normalizeTransactions } from './transactions.js';
import { daysInMonth, monthKeyOf, toDateKey } from './dates.js';
import { daysBetween, round2 } from './stats.js';
import { merchantKey } from './merchants.js';

// Budgets (monthly limit per category) and savings goals, evaluated against
// real spending. Pure functions: storage lives in the API.

// Status thresholds: over = already past the limit; at_risk = on pace to pass it.
export function evaluateBudgets(budgets = [], transactions = [], { now = new Date(), recurring = [] } = {}) {
  const todayKey = toDateKey(now);
  const month = monthKeyOf(todayKey);
  const elapsed = Number(todayKey.slice(8, 10));
  const totalDays = daysInMonth(month);
  const daysLeft = totalDays - elapsed;

  const recurringMerchants = new Set(recurring.map((item) => item.merchant));
  const spentByCategory = new Map();
  const everydayByCategory = new Map(); // excludes recurring payments, used for the pace
  normalizeTransactions(transactions)
    .filter((row) => row.amount < 0 && monthKeyOf(row.date) === month && row.date <= todayKey)
    .forEach((row) => {
      spentByCategory.set(row.category, (spentByCategory.get(row.category) || 0) - row.amount);
      if (!recurringMerchants.has(merchantKey(row.description))) {
        everydayByCategory.set(row.category, (everydayByCategory.get(row.category) || 0) - row.amount);
      }
    });

  // Recurring payments still due this month are certain, so they are added in
  // full instead of being spread across the remaining days.
  const dueByCategory = new Map();
  recurring
    .filter((item) => item.active && item.direction === 'expense' && item.nextDate > todayKey && monthKeyOf(item.nextDate) === month)
    .forEach((item) => dueByCategory.set(item.category, (dueByCategory.get(item.category) || 0) + item.typicalAmount));

  return budgets.map((budget) => {
    const limit = Number(budget.monthlyLimit);
    const spent = round2(spentByCategory.get(budget.category) || 0);
    const due = round2(dueByCategory.get(budget.category) || 0);
    const pace = elapsed > 0 ? (everydayByCategory.get(budget.category) || 0) / elapsed : 0;
    const projected = round2(spent + due + pace * daysLeft);
    const remaining = round2(limit - spent);
    const status = spent > limit ? 'over' : projected > limit ? 'at_risk' : 'on_track';
    return {
      ...budget,
      month,
      limit,
      spent,
      dueRecurring: due,
      remaining,
      usedShare: limit > 0 ? round2(spent / limit) : null,
      projected,
      // What can still be spent per day without breaking the limit.
      dailyAllowance: daysLeft > 0 ? round2(Math.max(0, remaining - due) / daysLeft) : 0,
      status,
    };
  });
}

// `monthlyCapacity` is what the user typically keeps each month (income minus
// spending), taken from the snapshot's trailing average.
export function evaluateGoal(goal, { now = new Date(), monthlyCapacity = 0 } = {}) {
  const todayKey = toDateKey(now);
  const target = Number(goal.targetAmount);
  const saved = Math.min(Number(goal.savedAmount) || 0, target);
  const remaining = round2(target - saved);
  const daysLeft = goal.targetDate ? daysBetween(todayKey, goal.targetDate) : null;
  const monthsLeft = daysLeft === null ? null : Math.max(daysLeft / 30.44, 0);
  const requiredPerMonth = monthsLeft === null ? null : monthsLeft > 0 ? round2(remaining / monthsLeft) : remaining;
  const capacity = Math.max(0, Number(monthlyCapacity) || 0);

  let status;
  if (remaining <= 0) status = 'reached';
  else if (daysLeft !== null && daysLeft < 0) status = 'missed';
  else if (requiredPerMonth === null) status = capacity > 0 ? 'open' : 'no_capacity';
  else if (capacity >= requiredPerMonth) status = 'on_track';
  else if (capacity > 0) status = 'stretch';
  else status = 'no_capacity';

  const monthsAtCapacity = capacity > 0 ? remaining / capacity : null;
  const projectedDate =
    monthsAtCapacity === null || remaining <= 0
      ? null
      : new Date(Date.parse(`${todayKey}T00:00:00Z`) + Math.ceil(monthsAtCapacity * 30.44) * 86_400_000).toISOString().slice(0, 10);

  return {
    ...goal,
    targetAmount: target,
    savedAmount: saved,
    remaining,
    progress: target > 0 ? round2(saved / target) : 0,
    daysLeft,
    requiredPerMonth,
    monthlyCapacity: round2(capacity),
    // Share of the usual monthly surplus this goal would take.
    capacityShare: requiredPerMonth !== null && capacity > 0 ? round2(requiredPerMonth / capacity) : null,
    shortfallPerMonth: requiredPerMonth !== null ? round2(Math.max(0, requiredPerMonth - capacity)) : null,
    projectedDate,
    status,
  };
}
