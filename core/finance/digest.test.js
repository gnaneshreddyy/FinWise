import { describe, expect, it } from 'vitest';
import { buildWeeklyDigest, computedDigestSummary, lastCompleteWeek, weekLabel } from './digest.js';
import { buildDigestMessages, parseDigestCompletion } from '../ai/digest.js';
import { checkGrounding } from '../ai/grounding.js';
import { generateSampleTransactions } from './sampleData.js';

const now = new Date(2026, 10, 25, 9, 0); // Wed 25 Nov 2026
const tx = (date, amount, description, category) => ({ date, amount, description, category });

describe('lastCompleteWeek', () => {
  it('returns the previous Monday to Sunday', () => {
    expect(lastCompleteWeek(now)).toEqual({ start: '2026-11-16', end: '2026-11-22' });
    expect(lastCompleteWeek(new Date(2026, 10, 23, 1))).toEqual({ start: '2026-11-16', end: '2026-11-22' }); // a Monday
    expect(lastCompleteWeek(new Date(2026, 10, 22, 23))).toEqual({ start: '2026-11-09', end: '2026-11-15' }); // a Sunday
  });

  it('labels weeks inside and across months', () => {
    expect(weekLabel('2026-11-16', '2026-11-22')).toBe('16–22 Nov');
    expect(weekLabel('2026-11-30', '2026-12-06')).toBe('30 Nov – 6 Dec');
  });
});

describe('buildWeeklyDigest', () => {
  // Eight steady weeks of ₹1,000 food, then a ₹2,500 week with a new merchant.
  const history = [];
  for (let week = 1; week <= 8; week += 1) {
    const monday = new Date(2026, 10, 16 - week * 7);
    const key = `${monday.getFullYear()}-${String(monday.getMonth() + 1).padStart(2, '0')}-${String(monday.getDate()).padStart(2, '0')}`;
    history.push(tx(key, -1000, 'Swiggy', 'food'));
  }
  const transactions = [
    ...history,
    tx('2026-11-17', -1500, 'Swiggy', 'food'),
    tx('2026-11-19', -1000, 'Decathlon', 'shopping'),
    tx('2026-11-20', 5000, 'Freelance payment', 'freelance'),
    tx('2026-11-24', -300, 'Swiggy', 'food'), // this week, not last week
  ];
  const digest = buildWeeklyDigest(transactions, { now });

  it('summarises only last week', () => {
    expect(digest.week).toEqual({ start: '2026-11-16', end: '2026-11-22', label: '16–22 Nov' });
    expect(digest).toMatchObject({ has_activity: true, spent: 2500, earned: 5000, net: 2500, transaction_count: 3, days_logged: 3 });
  });

  it('compares with the median of earlier weeks and computes the difference itself', () => {
    expect(digest.typical_week_spent).toBe(1000);
    expect(digest.weeks_compared).toBe(8);
    expect(digest.difference_vs_typical).toBe(1500);
    expect(digest.change_vs_typical_pct).toBe(150);
  });

  it('breaks down categories against their own usual week', () => {
    expect(digest.top_categories[0]).toEqual({ category: 'food', amount: 1500, share: 0.6, usual_week: 1000, difference_vs_usual: 500 });
    expect(digest.top_categories[1]).toMatchObject({ category: 'shopping', usual_week: 0 });
  });

  it('spots merchants seen for the first time', () => {
    expect(digest.new_merchants).toEqual([{ date: '2026-11-19', description: 'Decathlon', category: 'shopping', amount: 1000 }]);
  });

  it('handles a week with nothing logged', () => {
    const empty = buildWeeklyDigest(history, { now });
    expect(empty).toMatchObject({ has_activity: false, spent: 0, transaction_count: 0, typical_week_spent: 1000 });
    expect(computedDigestSummary(empty)).toMatch(/Nothing was logged for 16–22 Nov/);
  });

  it('does not compare when history is too short', () => {
    const fresh = buildWeeklyDigest([tx('2026-11-18', -400, 'Chai', 'food')], { now });
    expect(fresh.typical_week_spent).toBeNull();
    expect(fresh.difference_vs_typical).toBeNull();
    expect(fresh.new_merchants).toEqual([]);
  });

  it('lists recurring payments due in the next 7 days from the sample history', () => {
    const sample = buildWeeklyDigest(generateSampleTransactions({ now, months: 4 }), { now });
    expect(sample.coming_up.every((event) => event.date > '2026-11-25' && event.date <= '2026-12-02')).toBe(true);
    // Salary lands on the 1st (inside the window); rent on the 3rd falls just outside it.
    expect(sample.coming_up.map((event) => event.label)).toContain('Salary credit');
    expect(sample.coming_up.map((event) => event.label)).not.toContain('Rent');
  });

  it('writes a computed summary whose every figure is grounded in the digest', () => {
    const summary = computedDigestSummary(digest);
    expect(summary).toMatch(/₹2,500 across 3 transactions in 16–22 Nov/);
    expect(summary).toMatch(/₹1,500 more than your typical week of ₹1,000/);
    expect(checkGrounding(summary, [digest]).status).toBe('verified');
  });
});

describe('AI digest recap', () => {
  const digest = buildWeeklyDigest([tx('2026-11-18', -1200, 'Blinkit', 'groceries')], { now });

  it('sends the digest as data with the no-arithmetic rule', () => {
    const [system, user] = buildDigestMessages(digest);
    expect(system.content).toMatch(/Do not add up, subtract or compute percentages/);
    expect(user.content).toContain('"spent":1200');
  });

  it('keeps a grounded recap and rejects one with invented figures', () => {
    expect(parseDigestCompletion('{"summary":"You spent ₹1,200 last week, all on groceries."}', digest)).toMatchObject({
      summary: expect.stringContaining('₹1,200'),
      grounding: { status: 'verified' },
    });
    expect(parseDigestCompletion('{"summary":"You spent ₹1,350 last week, a big jump."}', digest)).toBeNull();
    expect(parseDigestCompletion('not json', digest)).toBeNull();
  });
});
