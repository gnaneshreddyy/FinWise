import { merchantKey } from '../finance/merchants.js';
import { daysBetween } from '../finance/stats.js';
import { normalizeDateKey } from '../finance/dates.js';

// Flags drafts that look like something already logged: same amount (to the
// rupee), dates at most a day apart (banks post late), and a compatible merchant.
// Flagged drafts are unticked in the review list, never silently dropped.

function sameMerchant(a, b) {
  const keyA = merchantKey(a);
  const keyB = merchantKey(b);
  if (!keyA || !keyB) return true; // one side has no note: amount and date decide
  if (keyA === keyB || keyA.includes(keyB) || keyB.includes(keyA)) return true;
  const wordsA = new Set(keyA.split(' '));
  return keyB.split(' ').some((word) => word.length >= 4 && wordsA.has(word));
}

export function markDuplicates(drafts = [], existing = []) {
  const pool = existing
    .map((row) => ({ id: row.id, date: normalizeDateKey(row.rawDate ?? row.date), amount: Number(row.amount), description: row.description || row.name || '' }))
    .filter((row) => row.date && Number.isFinite(row.amount));
  const claimed = new Set();

  return drafts.map((draft) => {
    const match = pool.find(
      (row) =>
        !claimed.has(row.id) &&
        Math.abs(Math.abs(row.amount) - Math.abs(draft.amount)) < 1 &&
        Math.sign(row.amount) === Math.sign(draft.amount) &&
        Math.abs(daysBetween(row.date, draft.date)) <= 1 &&
        sameMerchant(row.description, draft.description)
    );
    if (!match) return { ...draft, duplicateOf: null };
    claimed.add(match.id); // one existing row can only explain one draft
    return { ...draft, duplicateOf: { id: match.id, date: match.date, description: match.description } };
  });
}
