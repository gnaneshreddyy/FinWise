import { normalizeTransactions } from './transactions.js';
import { merchantKey } from './merchants.js';
import { nextOccurrence } from './recurring.js';
import { addDays, daysBetween, round2 } from './stats.js';
import { daysInMonth, monthKeyOf, toDateKey } from './dates.js';

// Projects the balance day by day: known recurring payments land on their
// expected dates, and everything else is spread as an average daily spend.

const WINDOW_DAYS = 60; // history used for the everyday spending rate

// Average daily spend that is NOT a recurring payment, over the recent window.
export function everydaySpendRate(rows, todayKey, recurringMerchants) {
  const first = rows.at(-1)?.date;
  if (!first) return { perDay: 0, windowDays: 0 };
  const windowStart = addDays(todayKey, -(WINDOW_DAYS - 1));
  const start = first > windowStart ? first : windowStart;
  const windowDays = daysBetween(start, todayKey) + 1;
  const total = rows
    .filter((row) => row.amount < 0 && row.date >= start && row.date <= todayKey)
    .filter((row) => !recurringMerchants.has(merchantKey(row.description)))
    .reduce((sum, row) => sum - row.amount, 0);
  return { perDay: round2(total / windowDays), windowDays };
}

function expandRecurring(recurring, todayKey, endKey) {
  const events = [];
  recurring
    .filter((item) => item.active)
    .forEach((item) => {
      const typicalDay = Number(item.nextDate.slice(8, 10));
      let scheduled = item.nextDate;
      for (let guard = 0; guard < 60; guard += 1) {
        // A payment already due but not yet logged is assumed to land tomorrow.
        const date = scheduled <= todayKey ? addDays(todayKey, 1) : scheduled;
        if (date > endKey) break;
        events.push({
          date,
          label: item.label,
          category: item.category,
          amount: item.direction === 'income' ? item.typicalAmount : -item.typicalAmount,
          overdue: scheduled <= todayKey,
        });
        scheduled = nextOccurrence(scheduled, item.cadence, typicalDay);
      }
    });
  return events.sort((a, b) => a.date.localeCompare(b.date));
}

export function forecastCashflow(transactions = [], { now = new Date(), recurring = [], horizon = 'month_end', days = 30 } = {}) {
  const todayKey = toDateKey(now);
  const rows = normalizeTransactions(transactions).filter((row) => row.date <= todayKey);
  const balance = round2(rows.reduce((sum, row) => sum + row.amount, 0));
  const endKey =
    horizon === 'month_end' ? `${monthKeyOf(todayKey)}-${String(daysInMonth(monthKeyOf(todayKey))).padStart(2, '0')}` : addDays(todayKey, days);

  const recurringMerchants = new Set(recurring.map((item) => item.merchant));
  const { perDay, windowDays } = everydaySpendRate(rows, todayKey, recurringMerchants);
  const events = expandRecurring(recurring, todayKey, endKey);

  const series = [{ date: todayKey, balance }];
  let running = balance;
  let lowest = { date: todayKey, balance };
  let firstNegativeDate = balance < 0 ? todayKey : null;
  for (let date = addDays(todayKey, 1); date <= endKey; date = addDays(date, 1)) {
    const dayEvents = events.filter((event) => event.date === date);
    running = round2(running - perDay + dayEvents.reduce((sum, event) => sum + event.amount, 0));
    series.push({ date, balance: running, events: dayEvents.map((event) => event.label) });
    if (running < lowest.balance) lowest = { date, balance: running };
    if (running < 0 && !firstNegativeDate) firstNegativeDate = date;
  }

  const sumEvents = (sign) => round2(events.filter((event) => Math.sign(event.amount) === sign).reduce((sum, event) => sum + event.amount, 0));
  const remainingDays = daysBetween(todayKey, endKey);

  return {
    asOf: todayKey,
    endDate: endKey,
    startingBalance: balance,
    endingBalance: running,
    lowest,
    firstNegativeDate,
    assumptions: {
      everydaySpendPerDay: perDay,
      basedOnDays: windowDays,
      projectedEverydaySpend: round2(perDay * remainingDays),
      upcomingIncome: sumEvents(1),
      upcomingCommitted: round2(-sumEvents(-1)),
    },
    upcoming: events,
    series,
  };
}
