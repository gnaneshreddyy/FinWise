import { merchantKey, merchantLabel } from './merchants.js';
import { normalizeTransactions } from './transactions.js';
import { addDays, daysBetween, mad, median, round2 } from './stats.js';
import { toDateKey } from './dates.js';

// Finds payments that repeat on a schedule (rent, salary, subscriptions, EMIs)
// from transaction history alone: same merchant, regular gaps, stable amount.

export const CADENCES = [
  { id: 'weekly', days: 7, tolerance: 1.5 },
  { id: 'fortnightly', days: 14, tolerance: 2 },
  { id: 'monthly', days: 30.44, tolerance: 4 },
  { id: 'quarterly', days: 91.3, tolerance: 8 },
  { id: 'yearly', days: 365.25, tolerance: 15 },
];

const MIN_OCCURRENCES = { weekly: 4, fortnightly: 3, monthly: 3, quarterly: 2, yearly: 2 };
const MAX_INTERVAL_SPREAD = 0.2; // MAD of gaps relative to the median gap
const MAX_AMOUNT_SPREAD = 0.15; // MAD of amounts relative to the median amount
const SUBSCRIPTION_CATEGORIES = new Set(['entertainment', 'bills', 'education']);

function matchCadence(intervalDays) {
  return CADENCES.find((cadence) => Math.abs(intervalDays - cadence.days) <= cadence.tolerance) || null;
}

const MONTH_STEPS = { monthly: 1, quarterly: 3, yearly: 12 };

// Next date on the schedule after `lastDate`. Month-based cadences keep their day
// of month (rent on the 3rd stays on the 3rd), clamped for short months.
export function nextOccurrence(lastDate, cadenceId, typicalDay = Number(lastDate.slice(8, 10))) {
  const step = MONTH_STEPS[cadenceId];
  if (step) {
    const [year, month] = lastDate.split('-').map(Number);
    const target = new Date(Date.UTC(year, month - 1 + step, 1));
    const lastDayOfMonth = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
    target.setUTCDate(Math.min(typicalDay, lastDayOfMonth));
    return target.toISOString().slice(0, 10);
  }
  return addDays(lastDate, Math.round(CADENCES.find((cadence) => cadence.id === cadenceId).days));
}

function analyseGroup(rows, todayKey) {
  const sorted = [...rows].sort((a, b) => a.date.localeCompare(b.date));
  // Several payments on one day to the same merchant count once.
  const byDay = new Map();
  sorted.forEach((row) => byDay.set(row.date, (byDay.get(row.date) || 0) + row.amount));
  const dates = [...byDay.keys()];
  if (dates.length < 2) return null;

  const gaps = dates.slice(1).map((date, index) => daysBetween(dates[index], date));
  const typicalGap = median(gaps);
  const cadence = matchCadence(typicalGap);
  if (!cadence || dates.length < MIN_OCCURRENCES[cadence.id]) return null;

  const gapSpread = gaps.length > 1 ? mad(gaps) / typicalGap : 0;
  const amounts = [...byDay.values()].map(Math.abs);
  const typicalAmount = median(amounts);
  const amountSpread = typicalAmount > 0 ? mad(amounts) / typicalAmount : 1;
  if (gapSpread > MAX_INTERVAL_SPREAD || amountSpread > MAX_AMOUNT_SPREAD) return null;

  const lastDate = dates.at(-1);
  const typicalDay = median(dates.map((date) => Number(date.slice(8, 10))));
  const nextDate = nextOccurrence(lastDate, cadence.id, Math.round(typicalDay));
  const daysSinceLast = daysBetween(lastDate, todayKey);
  const isIncome = sorted[0].amount > 0;
  const category = sorted.at(-1).category;

  // More occurrences and tighter spreads give more confidence, capped at 0.99.
  const confidence = Math.min(
    0.99,
    round2((1 - gapSpread) * (1 - amountSpread) * Math.min(1, dates.length / (MIN_OCCURRENCES[cadence.id] + 2)))
  );

  return {
    merchant: merchantKey(sorted.at(-1).description),
    label: merchantLabel(sorted.map((row) => row.description)),
    category,
    direction: isIncome ? 'income' : 'expense',
    cadence: cadence.id,
    intervalDays: Math.round(typicalGap),
    typicalAmount: round2(typicalAmount),
    lastAmount: round2(Math.abs(byDay.get(lastDate))),
    monthlyEquivalent: round2((typicalAmount * 30.44) / cadence.days),
    occurrences: dates.length,
    firstDate: dates[0],
    lastDate,
    nextDate,
    // A schedule is stale once it has been missed by more than half a cycle.
    active: daysSinceLast <= cadence.days * 1.5,
    isSubscription: !isIncome && SUBSCRIPTION_CATEGORIES.has(category) && typicalAmount < 5000,
    confidence,
  };
}

export function detectRecurring(transactions = [], { now = new Date() } = {}) {
  const todayKey = toDateKey(now);
  const groups = new Map();
  normalizeTransactions(transactions).forEach((row) => {
    const key = merchantKey(row.description);
    if (!key) return;
    // Income and spending at the same merchant (refunds) are separate schedules.
    const groupKey = `${key}|${row.amount > 0 ? 'in' : 'out'}`;
    if (!groups.has(groupKey)) groups.set(groupKey, []);
    groups.get(groupKey).push(row);
  });

  return [...groups.values()]
    .map((rows) => analyseGroup(rows, todayKey))
    .filter(Boolean)
    .sort((a, b) => b.monthlyEquivalent - a.monthlyEquivalent);
}

export function summarizeRecurring(recurring) {
  const active = recurring.filter((item) => item.active);
  const sum = (items) => round2(items.reduce((total, item) => total + item.monthlyEquivalent, 0));
  return {
    monthlyIncome: sum(active.filter((item) => item.direction === 'income')),
    monthlyCommitted: sum(active.filter((item) => item.direction === 'expense')),
    monthlySubscriptions: sum(active.filter((item) => item.isSubscription)),
    count: active.length,
  };
}
