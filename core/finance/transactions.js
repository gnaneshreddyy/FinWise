import { normalizeDateKey } from './dates.js';

export function normalizeCategory(category) {
  const value = typeof category === 'string' ? category.trim().toLowerCase() : '';
  return value || 'other';
}

// Coerce any stored or UI transaction into { date, amount, category, description }.
// UI rows carry a display date ("28 Oct 2026") plus rawDate ("2026-10-28T09:00");
// rawDate wins so we never depend on the browser parsing a display string.
export function normalizeTransactions(transactions = []) {
  return transactions
    .map((transaction) => {
      const date = normalizeDateKey(transaction.rawDate ?? transaction.date);
      const amount = Number(transaction.amount);
      if (!date || !Number.isFinite(amount) || amount === 0) return null;
      return {
        date,
        amount,
        category: normalizeCategory(transaction.category),
        description: String(transaction.description || transaction.name || '').slice(0, 120),
      };
    })
    .filter(Boolean)
    .sort((a, b) => b.date.localeCompare(a.date));
}
