import { toDateKey, toTimeKey } from '../finance/dates.js';
import { parseAmount } from './amounts.js';
import { findDatePhrase } from './when.js';
import { suggestCategory } from './categorize.js';

// Deterministic parser for quick-add text such as
//   "240 chai, 1.2k groceries yesterday, got 5000 from rahul"
// Each comma/and-separated piece becomes one draft. Pieces it cannot read are
// returned in `unparsed` so the server can try the LLM on just those.

const SPLIT = /\s*(?:,(?!\d)|;|\n|\band\b|\baur\b|&|\+)\s*/i;
const INCOME_WORDS = /\b(received|recieved|got|earned|salary|credited|refund(?:ed)?|cashback|income|mila)\b/i;
const FILLER = /\b(spent|spend|paid|pay|bought|buy|for|on|at|to|the|a|an|rs\.?|rupees|inr|worth|of|received|recieved|got|earned|credited|kharcha|mila|ka|ki|ke|pe)\b/gi;

function cleanDescription(text) {
  const cleaned = text
    .replace(/₹|\/-/g, ' ')
    .replace(FILLER, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[^\w]+|[^\w)]+$/g, '');
  return cleaned ? cleaned.charAt(0).toUpperCase() + cleaned.slice(1) : '';
}

export function parseQuickAdd(text, { now = new Date(), model = null } = {}) {
  const pieces = String(text || '')
    .split(SPLIT)
    .map((piece) => piece.trim())
    .filter(Boolean)
    .slice(0, 30);

  // A date reaches pieces that have none of their own the way people speak:
  // "240 chai, 1.2k groceries yesterday" dates both pieces before it, and
  // "yesterday 240 chai, 100 auto" (date leading the first piece) dates everything.
  // Pieces after a trailing date stay on today.
  const dates = pieces.map((piece) => findDatePhrase(piece, now));
  const inherited = pieces.map((_, index) => {
    if (dates[index]) return dates[index];
    const leading = dates[0] && pieces[0].toLowerCase().startsWith(dates[0].match.toLowerCase().trim());
    if (leading) return dates[0];
    const next = dates.findIndex((date, other) => other > index && date);
    return next === -1 ? null : dates[next];
  });
  const drafts = [];
  const unparsed = [];

  pieces.forEach((piece, index) => {
    const own = dates[index];
    const withoutDate = own ? piece.replace(own.match, ' ') : piece;
    const amount = parseAmount(withoutDate);
    if (!amount) {
      unparsed.push(piece);
      return;
    }
    const rest = `${withoutDate.slice(0, amount.index)} ${withoutDate.slice(amount.index + amount.match.length)}`;
    const direction = INCOME_WORDS.test(piece) ? 'money_in' : 'money_out';
    const description = cleanDescription(rest);
    const suggestion = suggestCategory(model, description || piece, { direction });
    const date = inherited[index]?.date || toDateKey(now);

    drafts.push({
      date,
      time: date === toDateKey(now) ? toTimeKey(now) : '12:00',
      amount: direction === 'money_in' ? amount.value : -amount.value,
      description: description || suggestion.category.charAt(0).toUpperCase() + suggestion.category.slice(1),
      category: suggestion.category,
      categorySource: suggestion.source,
      confidence: description ? Math.min(0.95, 0.6 + suggestion.confidence / 2) : 0.5,
      origin: piece,
      source: 'quick_add',
    });
  });

  return { drafts, unparsed };
}
