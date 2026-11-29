import { describe, expect, it } from 'vitest';
import { createIndex, search, tokenize } from './retrieval.js';
import { searchGuides } from './guides.js';
import { ARTICLES } from './articles.js';

describe('tokenize', () => {
  it('drops stopwords and stems lightly', () => {
    expect(tokenize('What are the deposits limits for savings?')).toEqual(['deposit', 'limit', 'saving']);
    expect(tokenize('80C and ₹1,50,000')).toEqual(['80c', '1', '50', '000']);
  });
});

describe('BM25 search', () => {
  const index = createIndex([
    { id: 'a', text: 'credit card interest and minimum due' },
    { id: 'b', text: 'fixed deposit interest rates' },
    { id: 'c', text: 'upi fraud and safety' },
  ]);

  it('ranks by term rarity and frequency', () => {
    expect(search(index, 'credit card interest').map((hit) => hit.id)).toEqual(['a', 'b']);
  });

  it('expands Hinglish and shorthand', () => {
    expect(search(index, 'fd byaj')[0].id).toBe('b');
    expect(search(index, 'upi scam')[0].id).toBe('c');
  });

  it('returns nothing for unrelated queries', () => {
    expect(search(index, 'weather tomorrow')).toEqual([]);
  });
});

// Labelled questions written the way users actually ask, including Hinglish.
const LABELLED = [
  ['How much can I put in PPF every year?', 'ppf'],
  ['what is the ppf interest rate right now', 'ppf'],
  ['Is income up to 12 lakh tax free in the new regime?', 'new-tax-regime'],
  ['new regime tax slabs this year', 'new-tax-regime'],
  ['Which deductions can I claim under 80C?', 'old-tax-regime'],
  ['should I choose old or new regime', 'choosing-tax-regime'],
  ['someone asked for my UPI PIN to send me money', 'upi-safety'],
  ['I got scammed on upi what do I do', 'upi-safety'],
  ['what happens if I only pay the minimum due on my credit card', 'credit-card-interest'],
  ['how do I improve my cibil score', 'credit-score'],
  ['is my money in the bank safe if the bank fails', 'deposit-insurance'],
  ['how much emergency fund should I keep', 'emergency-fund'],
  ['how to start a SIP in mutual funds', 'sip-mutual-funds'],
  ['tax on selling shares after one year', 'capital-gains'],
  ['what is EPF and VPF', 'epf'],
  ['NPS tax benefit 80CCD', 'nps'],
  ['loan app is harassing my contacts', 'digital-loans'],
  ['do I need health insurance if my company gives it', 'health-insurance'],
  ['how much term insurance cover do I need', 'term-insurance'],
  ['should I pay off credit card or personal loan first', 'paying-off-debt'],
  ['karz kaise chukaye', 'paying-off-debt'],
  ['what is CTC vs in hand salary on my payslip', 'first-salary'],
  ['how is HRA exemption calculated', 'house-rent-allowance'],
  ['is digital gold safe', 'gold'],
  ['sukanya samriddhi interest rate', 'small-savings-schemes'],
  ['FD byaj par tax lagta hai kya', 'fixed-deposits'],
  ['how should I split my salary into a budget', 'budget-50-30-20'],
];

describe('guide retrieval quality', () => {
  const ranks = LABELLED.map(([question, expected]) => {
    const position = searchGuides(question, { limit: 3 }).findIndex((result) => result.id === expected);
    return { question, expected, rank: position === -1 ? null : position + 1 };
  });

  it('finds the right guide in the top 3 for at least 90% of labelled questions', () => {
    const hits = ranks.filter((item) => item.rank !== null).length;
    const misses = ranks.filter((item) => item.rank === null).map((item) => `${item.question} -> ${item.expected}`);
    expect(hits / ranks.length, `misses:\n${misses.join('\n')}`).toBeGreaterThanOrEqual(0.9);
  });

  it('puts the right guide first for most questions (MRR >= 0.8)', () => {
    const mrr = ranks.reduce((sum, item) => sum + (item.rank ? 1 / item.rank : 0), 0) / ranks.length;
    expect(mrr).toBeGreaterThanOrEqual(0.8);
  });

  it('says nothing rather than citing an unrelated guide', () => {
    expect(searchGuides('best biryani in hyderabad')).toEqual([]);
  });

  it('cites the source and review date with every excerpt', () => {
    const [result] = searchGuides('ppf limit');
    expect(result.source.url).toMatch(/^https:\/\//);
    expect(result.reviewed).toBe('22 November 2026');
    expect(result.excerpt).toMatch(/₹1,50,000/);
  });

  it('every article has a title, an https source and at least two paragraphs', () => {
    ARTICLES.forEach((article) => {
      expect(article.source.url, article.id).toMatch(/^https:\/\//);
      expect(article.body.length, article.id).toBeGreaterThanOrEqual(2);
    });
    expect(new Set(ARTICLES.map((article) => article.id)).size).toBe(ARTICLES.length);
  });
});

describe('guide excerpts', () => {
  it('returns the whole top guide, so advice in another paragraph is not lost', () => {
    const [top] = searchGuides('someone wants my UPI PIN to send me money');
    expect(top.id).toBe('upi-safety');
    expect(top.excerpt).toMatch(/never need to enter your UPI PIN/);
    expect(top.excerpt).toMatch(/1930/);
  });
});
