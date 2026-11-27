import { toDateKey } from '../finance/dates.js';
import { addDays } from '../finance/stats.js';

// Date phrases in quick-add text, resolved against "now" in the user's timezone.
// Always lands on or before today: nobody logs spending in the future.

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

const PHRASES = [
  { pattern: /\b(day before yesterday|parso)\b/i, offset: -2 },
  { pattern: /\b(yesterday|yday|last night|kal)\b/i, offset: -1 },
  { pattern: /\b(today|tonight|this morning|this evening|aaj)\b/i, offset: 0 },
];

function pastDate(year, monthIndex, day, todayKey) {
  const candidate = toDateKey(new Date(year, monthIndex, day));
  // "28 dec" typed on 3 Jan means last December.
  return candidate > todayKey ? toDateKey(new Date(year - 1, monthIndex, day)) : candidate;
}

// Returns { date, match } or null when the text has no date phrase.
export function findDatePhrase(text, now = new Date()) {
  const todayKey = toDateKey(now);
  const source = String(text || '');

  for (const phrase of PHRASES) {
    const match = source.match(phrase.pattern);
    if (match) return { date: addDays(todayKey, phrase.offset), match: match[0] };
  }

  const weekday = source.match(new RegExp(`\\b(?:on |last )?(${WEEKDAYS.join('|')})\\b`, 'i'));
  if (weekday) {
    const target = WEEKDAYS.indexOf(weekday[1].toLowerCase());
    const back = (now.getDay() - target + 7) % 7 || 7; // "on monday" said on a Monday means last week
    return { date: addDays(todayKey, -back), match: weekday[0] };
  }

  // "12 oct", "12th october", "oct 12"
  const dayMonth = source.match(new RegExp(`\\b(?:on )?(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTHS.join('|')})[a-z]*\\b`, 'i'));
  const monthDay = source.match(new RegExp(`\\b(?:on )?(${MONTHS.join('|')})[a-z]*\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b`, 'i'));
  if (dayMonth || monthDay) {
    const [day, month] = dayMonth ? [Number(dayMonth[1]), dayMonth[2]] : [Number(monthDay[2]), monthDay[1]];
    if (day >= 1 && day <= 31) {
      return { date: pastDate(now.getFullYear(), MONTHS.indexOf(month.slice(0, 3).toLowerCase()), day, todayKey), match: (dayMonth || monthDay)[0] };
    }
  }

  // "12/10" (day/month, as written in India)
  const numeric = source.match(/\b(?:on )?(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
  if (numeric) {
    const day = Number(numeric[1]);
    const month = Number(numeric[2]);
    if (day >= 1 && day <= 31 && month >= 1 && month <= 12) {
      if (numeric[3]) {
        const year = Number(numeric[3].length === 2 ? `20${numeric[3]}` : numeric[3]);
        const date = toDateKey(new Date(year, month - 1, day));
        return { date: date > todayKey ? todayKey : date, match: numeric[0] };
      }
      return { date: pastDate(now.getFullYear(), month - 1, day, todayKey), match: numeric[0] };
    }
  }
  return null;
}
