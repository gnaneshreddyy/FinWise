import { daysInMonth, monthKeyOf, shiftMonthKey, toDateKey } from './dates.js';
import { addDays } from './stats.js';

// Named periods the assistant can ask about. Resolved in code so "last month"
// always means the same calendar range, whatever the model thinks today is.
export const PERIODS = Object.freeze([
  'this_month',
  'last_month',
  'last_7_days',
  'last_30_days',
  'last_90_days',
  'this_year',
  'all_time',
  'custom',
]);

const monthBounds = (month) => ({ from: `${month}-01`, to: `${month}-${String(daysInMonth(month)).padStart(2, '0')}` });

// Returns { from, to, label } with inclusive "YYYY-MM-DD" bounds, never past today.
export function resolvePeriod({ period = 'this_month', from, to } = {}, now = new Date()) {
  const today = toDateKey(now);
  const thisMonth = monthKeyOf(today);
  const clamp = (range, label) => ({ from: range.from, to: range.to > today ? today : range.to, label });

  switch (period) {
    case 'this_month':
      return clamp(monthBounds(thisMonth), `this month (${thisMonth})`);
    case 'last_month': {
      const month = shiftMonthKey(thisMonth, -1);
      return clamp(monthBounds(month), `last month (${month})`);
    }
    case 'last_7_days':
      return { from: addDays(today, -6), to: today, label: 'the last 7 days' };
    case 'last_30_days':
      return { from: addDays(today, -29), to: today, label: 'the last 30 days' };
    case 'last_90_days':
      return { from: addDays(today, -89), to: today, label: 'the last 90 days' };
    case 'this_year':
      return { from: `${today.slice(0, 4)}-01-01`, to: today, label: `this year (${today.slice(0, 4)})` };
    case 'all_time':
      return { from: '1970-01-01', to: today, label: 'all time' };
    case 'custom': {
      if (!from || !to) throw new Error('custom period needs both from and to (YYYY-MM-DD)');
      const [start, end] = from <= to ? [from, to] : [to, from];
      return clamp({ from: start, to: end }, `${start} to ${end > today ? today : end}`);
    }
    default:
      throw new Error(`unknown period "${period}"`);
  }
}
