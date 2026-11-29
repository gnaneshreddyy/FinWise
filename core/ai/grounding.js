// Number grounding: every rupee amount and percentage in a reply must match a
// number the tools actually returned (or one the user said). Anything else is
// treated as made up, however plausible it looks.

const MULTIPLIERS = { k: 1e3, thousand: 1e3, l: 1e5, lakh: 1e5, lakhs: 1e5, lac: 1e5, cr: 1e7, crore: 1e7, crores: 1e7 };
// Grouped with commas (Indian "1,23,456" or Western "123,456") or with spaces
// ("60 000", which models emit with narrow no-break spaces), else plain digits.
const NUMBER = String.raw`(\d{1,3}(?:(?:,\d{2,3})+|(?: \d{3})+)(?:\.\d+)?|\d+(?:\.\d+)?)`;
const digitsOnly = (text) => text.replace(/[, ]/g, '');
// Typographic spaces (U+00A0, U+2007, U+2009, U+202F) behave as plain spaces.
const normalizeSpaces = (text) => String(text).replace(/[\u00A0\u2007\u2009\u202F]/g, ' ');
const SUFFIX = String.raw`\s*(k|thousand|lakhs?|lac|l|crores?|cr)?\b`;
const MONEY_PATTERNS = [
  new RegExp(String.raw`(?:₹|\brs\.?|\binr)\s*${NUMBER}${SUFFIX}`, 'gi'),
  new RegExp(String.raw`${NUMBER}${SUFFIX}\s*(?:rupees|rs\b|inr\b)`, 'gi'),
];
const PERCENT_PATTERN = new RegExp(String.raw`${NUMBER}\s*(?:%|percent\b)`, 'gi');

// How precisely a figure was written decides how far it may sit from the true
// value: "₹30k" may stand for 29,790, but "₹29,790" has to be exact.
function moneyFigure(text, digits, suffix) {
  const raw = Number(digitsOnly(digits));
  if (!Number.isFinite(raw)) return null;
  const multiplier = MULTIPLIERS[suffix?.toLowerCase()] || 1;
  const value = raw * multiplier;
  const decimals = digits.split('.')[1]?.length || 0;
  const trailingZeros = decimals ? 0 : (digitsOnly(digits).match(/0+$/)?.[0].length || 0);
  const unit = decimals ? multiplier / 10 ** decimals : multiplier * 10 ** trailingZeros;
  const cap = multiplier > 1 ? 0.05 : 0.02;
  return { kind: 'money', text: text.trim(), value, tolerance: Math.max(1, Math.min(unit / 2, value * cap)) };
}

export function extractFigures(reply = '') {
  const text = normalizeSpaces(reply).replace(/\*\*/g, '');
  const figures = [];
  const seen = new Set();
  MONEY_PATTERNS.forEach((pattern) => {
    for (const match of text.matchAll(pattern)) {
      if (seen.has(match.index)) continue;
      seen.add(match.index);
      const figure = moneyFigure(match[0], match[1], match[2]);
      if (figure) figures.push(figure);
    }
  });
  for (const match of text.matchAll(PERCENT_PATTERN)) {
    const value = Number(digitsOnly(match[1]));
    const decimals = match[1].split('.')[1]?.length || 0;
    figures.push({ kind: 'percent', text: match[0].trim(), value, tolerance: Math.max(0.5, 10 ** -decimals / 2) });
  }
  return figures;
}

// Every number found anywhere in the evidence: tool results, the user's message,
// remembered facts. Strings are scanned too, so "₹60,000" in a fact counts.
export function collectEvidence(sources = []) {
  const money = [];
  const percent = [];
  const visit = (value) => {
    if (typeof value === 'number' && Number.isFinite(value)) {
      money.push(Math.abs(value));
      percent.push(Math.abs(value));
      // Shares and rates are stored as fractions (0.41) but quoted as 41%.
      if (Math.abs(value) <= 10) percent.push(Math.abs(value * 100));
    } else if (typeof value === 'string') {
      extractFigures(value).forEach((figure) => (figure.kind === 'money' ? money : percent).push(figure.value));
      // Plain numbers in user text ("I earn 45000") count as evidence too, but not
      // the pieces of dates and times, or "₹28" would match the 28th of a month.
      const prose = value.replace(/\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?|\d{1,2}:\d{2}/g, ' ');
      for (const match of prose.matchAll(/\d[\d,]*(?:\.\d+)?/g)) money.push(Number(match[0].replace(/,/g, '')));
    } else if (Array.isArray(value)) {
      value.forEach(visit);
    } else if (value && typeof value === 'object') {
      Object.values(value).forEach(visit);
    }
  };
  sources.forEach(visit);
  return { money, percent };
}

const matches = (figure, pool) => pool.some((value) => Math.abs(value - figure.value) <= figure.tolerance);

// status: "verified" (every figure traced), "no_figures", or "unverified".
export function checkGrounding(reply, sources) {
  const figures = extractFigures(reply);
  const evidence = collectEvidence(sources);
  const ungrounded = figures.filter((figure) => !matches(figure, figure.kind === 'money' ? evidence.money : evidence.percent));
  return {
    status: figures.length === 0 ? 'no_figures' : ungrounded.length ? 'unverified' : 'verified',
    checked: figures.length,
    ungrounded: ungrounded.map(({ kind, text, value }) => ({ kind, text, value })),
  };
}

// Last line of defence after a failed repair: drop every sentence that still
// carries an untraceable figure, so a made-up number never reaches the user.
// Returns null when nothing meaningful is left.
export function redactUngrounded(reply, ungrounded) {
  const offending = ungrounded.map((figure) => normalizeSpaces(figure.text).replace(/\s+/g, ' '));
  const hasOffending = (sentence) => {
    const plain = normalizeSpaces(sentence).replace(/\*\*/g, '').replace(/\s+/g, ' ');
    return offending.some((text) => plain.includes(text));
  };
  const kept = String(reply)
    .split('\n')
    .map((line) =>
      line
        .split(/(?<=[.!?])\s+/)
        .filter((sentence) => !hasOffending(sentence))
        .join(' ')
    )
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return kept.replace(/[*\s\-–•]/g, '').length >= 20 ? kept : null;
}

export function repairInstruction(ungrounded) {
  return [
    'Some figures in your answer do not appear in any tool result or in what the user said:',
    ...ungrounded.map((figure) => `- ${figure.text}`),
    'Rewrite the answer. Quote only figures that appear in tool results. If you need a figure you do not have',
    '(a difference, a total for another period), call a tool that returns it instead of calculating it yourself.',
    'If no tool provides it, leave the figure out.',
  ].join('\n');
}
