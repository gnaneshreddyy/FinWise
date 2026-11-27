import { normalizeTransactions } from './transactions.js';
import { daysBetween, mad, median, percentile, round2 } from './stats.js';
import { monthKeyOf, shiftMonthKey, toDateKey } from './dates.js';
import { merchantKey } from './merchants.js';

// Flags spending that is unusual for this user, judged against their own history
// rather than fixed thresholds.

const CATEGORY_Z = 3; // month-to-date vs the same point in earlier months
const TRANSACTION_Z = 3.5; // a single payment vs usual payments, on a log scale
const MIN_RATIO = 2.5; // and at least this many times the usual amount
const MIN_CATEGORY_MONTHS = 2;
const MIN_CATEGORY_PAYMENTS = 6;
const MIN_MERCHANT_PAYMENTS = 4;
const RECENT_DAYS = 30;
const MIN_EXTRA_RUPEES = 500; // ignore "anomalies" too small to matter
const MIN_RELATIVE_SPREAD = 0.25;
const NEW_CATEGORY_RUPEES = 3000;
const CATEGORY_HIGH_END_MULTIPLE = 2;
const MIN_LOG_SPREAD = 0.25; // about ±28% counts as ordinary variation

// Category pace: compare spend from the 1st to today with spend over the same
// days of previous months, so a partial month is never compared with a full one.
function categoryPaceAnomalies(expenses, todayKey, lookbackMonths) {
  const currentMonth = monthKeyOf(todayKey);
  const dayOfMonth = Number(todayKey.slice(8, 10));
  const priorMonths = Array.from({ length: lookbackMonths }, (_, index) => shiftMonthKey(currentMonth, -(index + 1)));
  // Skip months before the history starts, and the first month if it began part-way through.
  const firstDate = expenses.at(-1)?.date;
  const firstMonth = firstDate ? monthKeyOf(firstDate) : null;
  const firstMonthComplete = firstDate ? Number(firstDate.slice(8, 10)) <= 3 : false;
  const comparable = priorMonths.filter((month) => firstMonth && (month > firstMonth || (month === firstMonth && firstMonthComplete)));

  const totals = new Map(); // category -> month -> to-date spend
  expenses.forEach((row) => {
    const month = monthKeyOf(row.date);
    if (Number(row.date.slice(8, 10)) > dayOfMonth) return;
    if (month !== currentMonth && !comparable.includes(month)) return;
    if (!totals.has(row.category)) totals.set(row.category, new Map());
    const byMonth = totals.get(row.category);
    byMonth.set(month, (byMonth.get(month) || 0) - row.amount);
  });

  const findings = [];
  totals.forEach((byMonth, category) => {
    if (comparable.length < MIN_CATEGORY_MONTHS) return;
    const history = comparable.map((month) => byMonth.get(month) || 0);
    const current = byMonth.get(currentMonth) || 0;
    const usual = median(history);
    // With only a few months of history the observed spread is unreliable, so it
    // is never taken as smaller than a quarter of the usual spend (or ₹500).
    const spread = Math.max(mad(history), usual * MIN_RELATIVE_SPREAD, MIN_EXTRA_RUPEES);
    const z = (current - usual) / spread;
    if (z < CATEGORY_Z || current - usual < MIN_EXTRA_RUPEES) return;
    // A category that is usually empty only matters once the amount is meaningful.
    if (usual === 0 && current < NEW_CATEGORY_RUPEES) return;
    findings.push({
      type: 'category_pace',
      category,
      amount: round2(current),
      usual: round2(usual),
      extra: round2(current - usual),
      ratio: usual > 0 ? round2(current / usual) : null,
      throughDay: dayOfMonth,
      monthsCompared: comparable.length,
      score: round2(Math.min(z, 99)),
    });
  });
  return findings;
}

// Single payments far above what is usual. A payment is compared with earlier
// payments to the same merchant when there are enough of them (a ₹600 Swiggy
// order is normal for Swiggy even if most "food" is ₹40 chai), otherwise with
// the whole category. Scores use log amounts because spending varies by ratios.
function largeTransactionAnomalies(expenses, todayKey, recurringMerchants) {
  const byCategory = new Map();
  const byMerchant = new Map();
  expenses.forEach((row) => {
    const merchant = merchantKey(row.description);
    if (!byCategory.has(row.category)) byCategory.set(row.category, []);
    byCategory.get(row.category).push(row);
    if (merchant) {
      if (!byMerchant.has(merchant)) byMerchant.set(merchant, []);
      byMerchant.get(merchant).push(row);
    }
  });

  const earlier = (rows, row) => rows.filter((other) => other !== row && other.date < row.date).map((other) => -other.amount);
  const findings = [];
  expenses.forEach((row) => {
    if (daysBetween(row.date, todayKey) > RECENT_DAYS) return;
    const merchant = merchantKey(row.description);
    if (recurringMerchants.has(merchant)) return; // rent is big but expected

    const merchantHistory = merchant ? earlier(byMerchant.get(merchant), row) : [];
    const comparedWith = merchantHistory.length >= MIN_MERCHANT_PAYMENTS ? 'merchant' : 'category';
    const history = comparedWith === 'merchant' ? merchantHistory : earlier(byCategory.get(row.category), row);
    if (history.length < (comparedWith === 'merchant' ? MIN_MERCHANT_PAYMENTS : MIN_CATEGORY_PAYMENTS)) return;

    const amount = -row.amount;
    const usual = median(history);
    // Log scale; the spread floor stops a perfectly consistent price history
    // (every order exactly ₹450) from making the score meaningless.
    const logHistory = history.map((value) => Math.log(value));
    const z = (Math.log(amount) - median(logHistory)) / Math.max(mad(logHistory), MIN_LOG_SPREAD);
    if (z < TRANSACTION_Z || amount / usual < MIN_RATIO || amount - usual < MIN_EXTRA_RUPEES) return;
    // Categories mix very different payments (₹40 chai, ₹500 delivery), so it must
    // also clearly exceed the category's own high end, not just its median.
    const highEnd = percentile(history, 0.9);
    if (comparedWith === 'category' && amount < highEnd * CATEGORY_HIGH_END_MULTIPLE) return;
    findings.push({
      type: 'large_transaction',
      category: row.category,
      date: row.date,
      description: row.description,
      amount: round2(amount),
      usual: round2(usual),
      comparedWith,
      highEnd: round2(highEnd),
      ratio: round2(amount / usual),
      score: round2(Math.min(z, 99)),
    });
  });
  return findings;
}

export function detectAnomalies(transactions = [], { now = new Date(), recurring = [], lookbackMonths = 3 } = {}) {
  const todayKey = toDateKey(now);
  const expenses = normalizeTransactions(transactions).filter((row) => row.amount < 0 && row.date <= todayKey);
  const recurringMerchants = new Set(recurring.map((item) => item.merchant));

  return [
    ...categoryPaceAnomalies(expenses, todayKey, lookbackMonths),
    ...largeTransactionAnomalies(expenses, todayKey, recurringMerchants),
  ].sort((a, b) => b.score - a.score);
}
