import { toDateKey, toTimeKey } from '../finance/dates.js';
import { suggestCategory } from './categorize.js';
import { parseStatementDate } from './statement.js';

// Reads the text OCR pulls out of a UPI payment screenshot (Google Pay, PhonePe,
// Paytm, BHIM). OCR is noisy, so every field is optional except the amount, and
// the result always goes to the review list rather than straight to the ledger.

const MONTHS = 'jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec';

function findAmount(lines) {
  // Prefer an explicit currency marker; OCR often reads ₹ as "%", "2" or "Z" though.
  for (const line of lines) {
    const match = line.match(/(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d{1,2})?)/i);
    if (match) return Number(match[1].replace(/,/g, ''));
  }
  // Otherwise the big number standing alone on its own line near the top.
  for (const line of lines.slice(0, 8)) {
    const match = line.match(/^[%z2₹]?\s*([\d,]{1,9}(?:\.\d{1,2})?)$/i);
    if (match && !/^\d{10,}$/.test(match[1].replace(/,/g, ''))) return Number(match[1].replace(/,/g, ''));
  }
  return null;
}

function findParty(lines) {
  for (let i = 0; i < lines.length; i += 1) {
    const match = lines[i].match(/^(paid to|sent to|payment to|to|received from|from)\s*:?\s*(.*)$/i);
    if (!match) continue;
    const incoming = /from/i.test(match[1]);
    // The name is either on the same line or the next one.
    const name = (match[2] || lines[i + 1] || '').replace(/[^\w\s.&'-]/g, '').trim();
    if (name && !/@/.test(name) && !/^\d+$/.test(name)) return { name, incoming };
  }
  return null;
}

function findDateTime(text, now) {
  const time = text.match(/\b(\d{1,2}):(\d{2})\s*(am|pm)?\b/i);
  let timeKey = null;
  if (time) {
    let hour = Number(time[1]) % 12;
    if (/pm/i.test(time[3] || '')) hour += 12;
    if (!time[3]) hour = Number(time[1]);
    timeKey = `${String(hour).padStart(2, '0')}:${time[2]}`;
  }
  const written =
    text.match(new RegExp(`\\b\\d{1,2}\\s+(?:${MONTHS})[a-z]*,?\\s+\\d{4}`, 'i'))?.[0] ||
    text.match(/\b\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\b/)?.[0] ||
    null;
  const usMatch = !written && text.match(new RegExp(`\\b(${MONTHS})[a-z]*\\s+(\\d{1,2}),?\\s+(\\d{4})`, 'i'));
  const date = written ? parseStatementDate(written.replace(',', '')) : usMatch ? parseStatementDate(`${usMatch[2]} ${usMatch[1]} ${usMatch[3]}`) : null;
  const today = toDateKey(now);
  return { date: date && date <= today ? date : null, time: timeKey };
}

export function parseUpiReceipt(text, { now = new Date(), model = null } = {}) {
  const lines = String(text || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const joined = lines.join('\n');

  if (/\b(failed|declined|unsuccessful|cancelled)\b/i.test(joined)) return { draft: null, reason: 'This screenshot shows a failed payment.' };
  const amount = findAmount(lines);
  if (!amount) return { draft: null, reason: "Couldn't find an amount in this screenshot." };

  const party = findParty(lines);
  const incoming = party?.incoming ?? /\b(received|credited)\b/i.test(joined);
  const { date, time } = findDateTime(joined, now);
  const description = party?.name || 'UPI payment';
  const suggestion = suggestCategory(model, description, { direction: incoming ? 'money_in' : 'money_out' });
  const reference = joined.match(/(?:upi (?:transaction|ref(?:erence)?) (?:id|no)|utr|transaction id)\s*:?\s*([a-z0-9]{8,})/i)?.[1] || null;

  return {
    draft: {
      date: date || toDateKey(now),
      time: time || (date ? '12:00' : toTimeKey(now)),
      amount: incoming ? amount : -amount,
      description,
      category: suggestion.category,
      categorySource: suggestion.source,
      // Lower confidence when we had to guess the date or the payee.
      confidence: 0.5 + (date ? 0.2 : 0) + (party ? 0.2 : 0),
      source: 'screenshot',
      reference,
    },
    reason: null,
  };
}
