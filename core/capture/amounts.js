// Rupee amounts as people type them: "240", "1,200", "1.2k", "₹3.5L", "rs 99", "450/-".

const MULTIPLIERS = { k: 1e3, thousand: 1e3, l: 1e5, lakh: 1e5, lakhs: 1e5, lac: 1e5, cr: 1e7, crore: 1e7 };

export const AMOUNT_PATTERN = /(?:₹|\brs\.?|\binr)?\s*(\d[\d,]*(?:\.\d+)?)\s*(k|thousand|lakhs?|lac|l|cr|crore)?\b(?:\s*\/-)?(?:\s*(?:rs|rupees|inr)\b)?/i;

export function parseAmount(text) {
  const match = String(text || '').match(AMOUNT_PATTERN);
  if (!match) return null;
  const base = Number(match[1].replace(/,/g, ''));
  if (!Number.isFinite(base) || base <= 0) return null;
  const value = Math.round(base * (MULTIPLIERS[match[2]?.toLowerCase()] || 1) * 100) / 100;
  return { value, match: match[0], index: match.index };
}

// Statement cells: "1,23,456.00", "(500.00)", "500.00 Dr", "-500".
export function parseStatementAmount(cell) {
  const text = String(cell ?? '').trim();
  if (!text || text === '-') return null;
  const negative = /^\(.*\)$/.test(text) || /^-/.test(text) || /\bdr\.?$/i.test(text);
  const credit = /\bcr\.?$/i.test(text);
  const digits = text.replace(/[^\d.]/g, '');
  if (!digits) return null;
  const value = Number(digits);
  if (!Number.isFinite(value) || value === 0) return null;
  return { value, sign: negative ? -1 : credit ? 1 : 0 };
}
