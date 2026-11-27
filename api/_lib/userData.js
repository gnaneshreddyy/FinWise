import { getUser } from './userStore.js';
import { listTransactions } from './transactionStore.js';
import { listBudgets, listGoals } from './planStore.js';
import { shiftMonthKey, toDateKey } from '../../core/finance/dates.js';

const DEFAULT_TIME_ZONE = 'Asia/Kolkata';

// The engine reads calendar fields (year, month, day) from the Date it is given.
// Servers run in UTC, so build a Date whose local fields match the user's wall
// clock; otherwise "today" is wrong for Indian users between 00:00 and 05:30.
export function nowInTimeZone(timeZone, now = new Date()) {
  let zone = DEFAULT_TIME_ZONE;
  try {
    if (timeZone) {
      new Intl.DateTimeFormat('en-US', { timeZone }).format(now);
      zone = timeZone;
    }
  } catch {
    // Unknown zone from the header: fall back to the default.
  }
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
      .formatToParts(now)
      .map(({ type, value }) => [type, value])
  );
  return new Date(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute));
}

export function requestNow(req) {
  return nowInTimeZone(req?.headers?.['x-timezone']);
}

// Reads the signed-in user's data on the server, so the model only ever sees
// what is actually stored for that uid, never a client-supplied payload.
export async function loadUserFinancialData(uid, { months = 12, now = new Date() } = {}) {
  const fromDate = `${shiftMonthKey(toDateKey(now).slice(0, 7), -(months - 1))}-01`;
  const [profile, transactions, budgets, goals] = await Promise.all([
    getUser(uid),
    listTransactions(uid, { fromDate }),
    listBudgets(uid),
    listGoals(uid),
  ]);
  return { profile, transactions, budgets, goals };
}
