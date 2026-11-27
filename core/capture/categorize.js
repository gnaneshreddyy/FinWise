import { merchantKey } from '../finance/merchants.js';

// Category suggestions, most specific evidence first:
//   1. history  - how this user filed the same merchant before (their corrections win)
//   2. rule     - a curated list of Indian merchants and keywords
//   3. similar  - words shared with descriptions the user already filed
//   4. default  - "other", flagged as low confidence so the UI asks
// Runs in the browser on the user's own transactions; nothing leaves the device.

const INCOME_CATEGORIES = new Set(['salary', 'freelance', 'refund', 'other']);
const STOPWORDS = new Set(['the', 'and', 'for', 'from', 'with', 'payment', 'paid', 'order', 'upi', 'bill', 'card', 'via', 'pvt', 'ltd', 'india']);

const RULES = [
  { pattern: /\b(salary|payroll|stipend)\b/, category: 'salary', direction: 'money_in' },
  { pattern: /\b(freelance|client|invoice|consulting)\b/, category: 'freelance', direction: 'money_in' },
  { pattern: /\b(refund|cashback|reversal|reversed)\b/, category: 'refund', direction: 'money_in' },
  { pattern: /\b(rent|landlord|pg|hostel)\b/, category: 'rent' },
  { pattern: /\b(blinkit|zepto|bigbasket|big basket|instamart|dmart|d mart|jiomart|grocer\w*|supermarket|kirana|sabzi|vegetables?|fruits?|milk|dairy)\b/, category: 'groceries' },
  { pattern: /\b(swiggy|zomato|eatsure|domino'?s|pizza|kfc|mcdonald'?s|burger|subway|starbucks|cafe|coffee|chai|tea|samosa|biryani|restaurant|dhaba|dinner|lunch|breakfast|snacks?|food)\b/, category: 'food' },
  { pattern: /\b(uber|ola|rapido|namma yatri|metro|auto|rickshaw|cab|taxi|petrol|diesel|fuel|bus|irctc|train|railway|parking|fastag|toll|flight|indigo)\b/, category: 'transport' },
  { pattern: /\b(netflix|spotify|hotstar|jiocinema|prime video|youtube premium|movies?|pvr|inox|bookmyshow|concert|bowling|gaming|steam|playstation)\b/, category: 'entertainment' },
  { pattern: /\b(electricity|bescom|msedcl|tata power|adani electricity|broadband|wifi|wi-fi|act fibernet|airtel|jio|vodafone|recharge|gas|cylinder|water bill|dth|postpaid|maintenance)\b/, category: 'bills' },
  { pattern: /\b(pharmacy|chemist|apollo|medplus|1mg|pharmeasy|netmeds|doctor|clinic|hospital|medicines?|lab test|dental|gym|cult\.?fit)\b/, category: 'health' },
  { pattern: /\b(udemy|coursera|course|tuition|college|school|fees|books?|unacademy|byju'?s|exam)\b/, category: 'education' },
  { pattern: /\b(amazon|flipkart|myntra|ajio|meesho|nykaa|croma|reliance digital|decathlon|ikea|shopping|mall|clothes|shoes)\b/, category: 'shopping' },
];

const tokensOf = (text) =>
  String(text || '')
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length >= 3 && !STOPWORDS.has(token));

const allowed = (category, direction) => (direction === 'money_in' ? INCOME_CATEGORIES.has(category) : category !== 'salary' && category !== 'freelance');

// Learns from the user's own history. More recent filings weigh more, so a
// correction made today outweighs an old habit.
export function buildCategoryModel(transactions = []) {
  const merchants = new Map(); // key -> Map(category -> weight)
  const tokens = new Map(); // token -> Map(category -> weight)
  const sorted = [...transactions].filter((row) => row.description && row.category).sort((a, b) => String(a.rawDate || a.date).localeCompare(String(b.rawDate || b.date)));
  sorted.forEach((row, index) => {
    const weight = 1 + index / Math.max(sorted.length, 1); // 1 for the oldest, ~2 for the newest
    const add = (map, key) => {
      if (!key) return;
      const counts = map.get(key) || new Map();
      counts.set(row.category, (counts.get(row.category) || 0) + weight);
      map.set(key, counts);
    };
    add(merchants, merchantKey(row.description));
    new Set(tokensOf(row.description)).forEach((token) => add(tokens, token));
  });
  return { merchants, tokens, size: sorted.length };
}

function best(counts, direction) {
  let top = null;
  let total = 0;
  counts.forEach((weight, category) => {
    if (!allowed(category, direction)) return;
    total += weight;
    if (!top || weight > top.weight) top = { category, weight };
  });
  return top ? { ...top, share: top.weight / total, total } : null;
}

export function suggestCategory(model, description, { direction = 'money_out' } = {}) {
  const text = String(description || '').toLowerCase();
  const key = merchantKey(description);

  const fromHistory = key && model?.merchants.get(key) ? best(model.merchants.get(key), direction) : null;
  if (fromHistory && fromHistory.share >= 0.6) {
    // Three or more consistent filings is as sure as it gets.
    return { category: fromHistory.category, source: 'history', confidence: Math.min(0.99, fromHistory.share * Math.min(1, fromHistory.total / 3)) };
  }

  const rule = RULES.find((item) => item.pattern.test(text) && (!item.direction || item.direction === direction) && allowed(item.category, direction));
  if (rule) return { category: rule.category, source: 'rule', confidence: 0.8 };

  if (model?.tokens.size) {
    const scores = new Map();
    tokensOf(description).forEach((token) => {
      const counts = model.tokens.get(token);
      if (!counts) return;
      // Rare words say more than common ones.
      const spread = [...counts.values()].reduce((sum, value) => sum + value, 0);
      counts.forEach((weight, category) => scores.set(category, (scores.get(category) || 0) + weight / Math.sqrt(spread)));
    });
    const similar = best(scores, direction);
    if (similar && similar.share >= 0.55) return { category: similar.category, source: 'similar', confidence: Math.min(0.75, similar.share * 0.8) };
  }

  return { category: 'other', source: 'default', confidence: 0.2 };
}
