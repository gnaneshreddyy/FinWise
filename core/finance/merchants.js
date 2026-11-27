// Turns free-text descriptions into a stable merchant key, so "Netflix",
// "NETFLIX.COM 8842" and "UPI/Netflix/ref 551" group together.

const NOISE_PREFIXES = /^(upi|imps|neft|pos|ach|nach|paid to|payment to|sent to|to|bill payment|autopay|recharge of)[\s/:-]+/i;
const NOISE_TOKENS = /\b(ref|txn|utr|id|no|order|inv|invoice)\b[\s:#-]*\w*/gi;
const DOMAIN_SUFFIX = /\.(com|in|co|net|org)\b/gi;

export function merchantKey(description = '') {
  let text = String(description).toLowerCase().trim();
  for (let i = 0; i < 3 && NOISE_PREFIXES.test(text); i += 1) text = text.replace(NOISE_PREFIXES, '');
  return text
    .replace(NOISE_TOKENS, ' ')
    .replace(DOMAIN_SUFFIX, ' ')
    .replace(/[@#*/\\|_.,:;()[\]{}-]+/g, ' ')
    .replace(/\b\d+\b/g, ' ') // reference numbers, amounts, dates
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .slice(0, 3)
    .join(' ');
}

// Readable label from the most common original spelling.
export function merchantLabel(descriptions) {
  const counts = new Map();
  descriptions.forEach((text) => {
    const clean = String(text || '').trim();
    if (clean) counts.set(clean, (counts.get(clean) || 0) + 1);
  });
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].length - b[0].length)[0]?.[0] || 'Unknown';
}
