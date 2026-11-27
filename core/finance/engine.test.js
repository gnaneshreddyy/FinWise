import { describe, expect, it } from 'vitest';
import { addDays, daysBetween, mad, median, percentile, robustZ } from './stats.js';
import { merchantKey, merchantLabel } from './merchants.js';
import { detectRecurring, nextOccurrence, summarizeRecurring } from './recurring.js';
import { detectAnomalies } from './anomalies.js';
import { forecastCashflow } from './forecast.js';
import { evaluateBudgets, evaluateGoal } from './planning.js';
import { analyzeFinances, summarizeForModel } from './engine.js';
import { generateSampleTransactions } from './sampleData.js';

const tx = (date, amount, description, category = 'other') => ({ date, amount, description, category });

// Builds n monthly payments on a fixed day, ending in `lastMonth` (YYYY-MM).
function monthly(day, amount, description, category, lastMonth, n) {
  const [year, month] = lastMonth.split('-').map(Number);
  return Array.from({ length: n }, (_, index) => {
    const date = new Date(Date.UTC(year, month - 1 - (n - 1 - index), day));
    return tx(date.toISOString().slice(0, 10), amount, description, category);
  });
}

describe('stats', () => {
  it('computes median, MAD and percentiles', () => {
    expect(median([5, 1, 3])).toBe(3);
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(mad([1, 1, 1, 1])).toBe(0);
    expect(mad([1, 2, 3, 4, 100])).toBeCloseTo(1.4826, 4); // outlier barely moves it
    expect(percentile([10, 20, 30, 40, 50], 0.9)).toBe(46);
  });

  it('robustZ handles flat histories', () => {
    expect(robustZ(10, [10, 10, 10])).toBe(0);
    expect(robustZ(20, [10, 10, 10])).toBe(10);
    expect(robustZ(5, [0, 0])).toBe(Infinity);
  });

  it('does day arithmetic on calendar keys', () => {
    expect(daysBetween('2026-02-27', '2026-03-02')).toBe(3);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
});

describe('merchantKey', () => {
  it.each([
    ['UPI/Netflix/ref 88123', 'netflix'],
    ['NETFLIX.COM 4421', 'netflix'],
    ['Paid to Swiggy order #9981', 'swiggy'],
    ['Electricity bill', 'electricity bill'],
  ])('%s -> %s', (input, expected) => {
    expect(merchantKey(input)).toBe(expected);
  });

  it('labels a group with its most common spelling', () => {
    expect(merchantLabel(['Netflix', 'NETFLIX.COM 1', 'Netflix'])).toBe('Netflix');
  });
});

describe('detectRecurring', () => {
  const now = new Date(2026, 9, 20);

  it('finds monthly rent and salary with their next dates', () => {
    const rows = [
      ...monthly(3, -12000, 'Rent', 'rent', '2026-10', 4),
      ...monthly(1, 42000, 'Salary credit', 'salary', '2026-10', 4),
    ];
    const found = detectRecurring(rows, { now });
    const rent = found.find((item) => item.label === 'Rent');
    expect(rent).toMatchObject({ cadence: 'monthly', typicalAmount: 12000, nextDate: '2026-11-03', direction: 'expense', active: true });
    expect(found.find((item) => item.label === 'Salary credit')).toMatchObject({ direction: 'income', nextDate: '2026-11-01' });
  });

  it('tolerates small amount changes but rejects irregular amounts', () => {
    const stable = monthly(6, -1000, 'Electricity bill', 'bills', '2026-10', 4).map((row, index) => ({ ...row, amount: row.amount - index * 30 }));
    expect(detectRecurring(stable, { now })).toHaveLength(1);
    const wild = monthly(6, -1000, 'Amazon', 'shopping', '2026-10', 4).map((row, index) => ({ ...row, amount: [-200, -3000, -900, -5000][index] }));
    expect(detectRecurring(wild, { now })).toHaveLength(0);
  });

  it('ignores frequent irregular spending like chai', () => {
    const chai = [1, 2, 4, 5, 6, 9, 11, 12, 15, 16, 18, 19].map((day) => tx(`2026-10-${String(day).padStart(2, '0')}`, -40, 'Chai', 'food'));
    expect(detectRecurring(chai, { now })).toHaveLength(0);
  });

  it('detects weekly payments', () => {
    const rows = [0, 7, 14, 21, 28].map((offset) => tx(addDays('2026-09-19', offset), -300, 'Badminton court', 'entertainment'));
    expect(detectRecurring(rows, { now: new Date(2026, 9, 18) })[0]).toMatchObject({ cadence: 'weekly', nextDate: '2026-10-24' });
  });

  it('marks a schedule inactive once it has clearly stopped', () => {
    const rows = monthly(15, -199, 'Spotify', 'entertainment', '2026-06', 4);
    expect(detectRecurring(rows, { now })[0].active).toBe(false);
  });

  it('keeps the day of month and clamps for short months', () => {
    expect(nextOccurrence('2026-01-31', 'monthly', 31)).toBe('2026-02-28');
    expect(nextOccurrence('2026-02-28', 'monthly', 31)).toBe('2026-03-31');
    expect(nextOccurrence('2026-10-03', 'quarterly')).toBe('2027-01-03');
  });

  it('summarises monthly commitments', () => {
    const rows = [...monthly(3, -12000, 'Rent', 'rent', '2026-10', 3), ...monthly(18, -649, 'Netflix', 'entertainment', '2026-10', 3)];
    expect(summarizeRecurring(detectRecurring(rows, { now }))).toMatchObject({ monthlyCommitted: 12649, monthlySubscriptions: 649 });
  });

  it('finds exactly the scheduled items in the sample data', () => {
    const sample = generateSampleTransactions({ now });
    const labels = detectRecurring(sample, { now }).map((item) => item.label).sort();
    expect(labels).toEqual(['Broadband', 'Electricity bill', 'Mobile recharge', 'Netflix', 'Rent', 'Salary credit', 'Spotify']);
  });
});

describe('detectAnomalies', () => {
  const now = new Date(2026, 9, 28, 20);

  it('flags a payment far above what that merchant usually costs', () => {
    const rows = [
      ...['2026-08-03', '2026-08-17', '2026-09-02', '2026-09-20', '2026-10-05'].map((date) => tx(date, -450, 'Swiggy', 'food')),
      tx('2026-10-25', -2400, 'Swiggy', 'food'),
    ];
    const finding = detectAnomalies(rows, { now }).find((item) => item.type === 'large_transaction');
    expect(finding).toMatchObject({ type: 'large_transaction', comparedWith: 'merchant', amount: 2400, usual: 450 });
  });

  it('flags a category running well ahead of the same point in earlier months', () => {
    const rows = [
      ...['2026-07', '2026-08', '2026-09'].flatMap((month) => [tx(`${month}-05`, -1000, 'Myntra', 'shopping'), tx(`${month}-20`, -1200, 'Amazon', 'shopping')]),
      tx('2026-10-04', -9000, 'Croma', 'shopping'),
    ];
    const pace = detectAnomalies(rows, { now }).find((item) => item.type === 'category_pace');
    expect(pace).toMatchObject({ category: 'shopping', amount: 9000, usual: 2200, throughDay: 28 });
  });

  it('never flags recurring payments, however large', () => {
    const rows = [...monthly(3, -12000, 'Rent', 'rent', '2026-10', 4), ...Array.from({ length: 8 }, (_, i) => tx(`2026-09-${10 + i}`, -100, `Snack ${i}`, 'rent'))];
    const recurring = detectRecurring(rows, { now });
    expect(detectAnomalies(rows, { now, recurring }).filter((item) => item.type === 'large_transaction')).toHaveLength(0);
  });

  // Calibration on 180 synthetic histories: few alerts on normal data, and a
  // genuinely unusual payment is always caught.
  it('keeps false alarms rare and catches injected spikes', () => {
    let runsWithAlerts = 0;
    let runs = 0;
    let caught = 0;
    for (let seed = 1; seed <= 60; seed += 1) {
      for (const day of [10, 20, 28]) {
        const at = new Date(2026, 9, day, 20);
        const rows = generateSampleTransactions({ now: at, seed });
        runs += 1;
        if (detectAnomalies(rows, { now: at, recurring: detectRecurring(rows, { now: at }) }).length) runsWithAlerts += 1;
      }
      const spiked = [...generateSampleTransactions({ now, seed }), { rawDate: '2026-10-26T13:00', amount: -4500, category: 'food', description: 'Birthday dinner' }];
      if (detectAnomalies(spiked, { now, recurring: detectRecurring(spiked, { now }) }).some((item) => item.description === 'Birthday dinner')) caught += 1;
    }
    expect(runsWithAlerts / runs).toBeLessThanOrEqual(0.05);
    expect(caught).toBe(60);
  });
});

describe('forecastCashflow', () => {
  const now = new Date(2026, 9, 20);
  const history = [
    tx('2026-08-21', 30000, 'Salary credit', 'salary'),
    ...Array.from({ length: 60 }, (_, index) => tx(addDays('2026-08-22', index), -100, 'Groceries', 'groceries')),
    ...monthly(25, -8000, 'Rent', 'rent', '2026-09', 3),
  ];

  it('applies recurring payments on their dates and everyday spend per day', () => {
    const recurring = detectRecurring(history, { now });
    const forecast = forecastCashflow(history, { now, recurring });
    // Everyday rate excludes rent: 60 daily ₹100 grocery payments in the 60-day window.
    expect(forecast.assumptions.everydaySpendPerDay).toBe(100);
    expect(forecast.upcoming).toEqual([expect.objectContaining({ date: '2026-10-25', label: 'Rent', amount: -8000 })]);
    const balanceNow = history.reduce((sum, row) => sum + row.amount, 0);
    expect(forecast.startingBalance).toBe(balanceNow);
    expect(forecast.endingBalance).toBeCloseTo(balanceNow - 8000 - 100 * 11, 1);
  });

  it('reports the first day the balance would go negative', () => {
    const tight = [tx('2026-10-01', 30000, 'Salary credit', 'salary'), ...monthly(25, -8000, 'Rent', 'rent', '2026-09', 3), tx('2026-10-02', -500, 'Groceries', 'groceries')];
    const forecast = forecastCashflow(tight, { now, recurring: detectRecurring(tight, { now }) });
    expect(forecast.firstNegativeDate).toBe('2026-10-25');
    expect(forecast.lowest.date).toBe('2026-10-31');
  });

  it('treats an overdue payment as landing tomorrow', () => {
    const rows = monthly(10, -5000, 'EMI', 'bills', '2026-09', 3);
    const forecast = forecastCashflow(rows, { now, recurring: detectRecurring(rows, { now }) });
    expect(forecast.upcoming[0]).toMatchObject({ date: '2026-10-21', overdue: true });
  });
});

describe('evaluateBudgets', () => {
  const now = new Date(2026, 9, 10);

  it('projects from everyday pace and adds recurring payments still due', () => {
    const rows = [
      ...monthly(18, -649, 'Netflix', 'entertainment', '2026-09', 3),
      tx('2026-10-02', -300, 'Movie', 'entertainment'),
      tx('2026-10-08', -200, 'Bowling', 'entertainment'),
    ];
    const recurring = detectRecurring(rows, { now });
    const [budget] = evaluateBudgets([{ category: 'entertainment', monthlyLimit: 2500 }], rows, { now, recurring });
    // 500 spent in 10 days -> 50/day for 21 more days, plus Netflix due on the 18th.
    expect(budget).toMatchObject({ spent: 500, dueRecurring: 649, projected: 500 + 649 + 1050, status: 'on_track' });
    expect(budget.dailyAllowance).toBe(Math.round(((2500 - 500 - 649) / 21) * 100) / 100);
  });

  it('marks budgets at risk and over', () => {
    const rows = [tx('2026-10-05', -3000, 'Swiggy', 'food')];
    const [atRisk, over] = evaluateBudgets(
      [{ category: 'food', monthlyLimit: 5000 }, { category: 'food', monthlyLimit: 2000 }],
      rows,
      { now }
    );
    expect(atRisk.status).toBe('at_risk');
    expect(over.status).toBe('over');
  });
});

describe('evaluateGoal', () => {
  const now = new Date(2026, 9, 29);

  it('works out the monthly amount and compares it with capacity', () => {
    const goal = evaluateGoal({ name: 'Laptop', targetAmount: 60000, savedAmount: 10000, targetDate: '2027-03-29' }, { now, monthlyCapacity: 12000 });
    expect(goal.status).toBe('on_track');
    expect(goal.requiredPerMonth).toBeCloseTo(50000 / (151 / 30.44), 0);
    expect(goal.shortfallPerMonth).toBe(0);
  });

  it('reports stretch goals with the monthly shortfall', () => {
    const goal = evaluateGoal({ name: 'Trip', targetAmount: 40000, savedAmount: 0, targetDate: '2026-12-29' }, { now, monthlyCapacity: 10000 });
    expect(goal.status).toBe('stretch');
    expect(goal.shortfallPerMonth).toBeGreaterThan(9000);
  });

  it('handles reached, missed, open and no-surplus goals', () => {
    expect(evaluateGoal({ targetAmount: 100, savedAmount: 150 }, { now }).status).toBe('reached');
    expect(evaluateGoal({ targetAmount: 100, savedAmount: 0, targetDate: '2026-01-01' }, { now }).status).toBe('missed');
    const open = evaluateGoal({ targetAmount: 12000, savedAmount: 0 }, { now, monthlyCapacity: 3000 });
    expect(open).toMatchObject({ status: 'open', projectedDate: '2027-02-28' });
    expect(evaluateGoal({ targetAmount: 1000, savedAmount: 0 }, { now, monthlyCapacity: -500 }).status).toBe('no_capacity');
  });
});

describe('analyzeFinances', () => {
  it('ranks alerts and produces a compact model digest', () => {
    const now = new Date(2026, 9, 20, 20);
    const analysis = analyzeFinances(generateSampleTransactions({ now }), {
      now,
      budgets: [{ category: 'food', monthlyLimit: 1000 }],
      goals: [{ name: 'Trip', targetAmount: 200000, savedAmount: 0, targetDate: '2026-12-31' }],
    });
    expect(analysis.alerts[0]).toMatchObject({ kind: 'budget_over', severity: 3 });
    expect(analysis.alerts.some((alert) => alert.kind === 'goal_off_track')).toBe(true);

    const digest = summarizeForModel(analysis);
    expect(digest.recurring_payments).toHaveLength(7);
    expect(digest.budgets[0]).toMatchObject({ category: 'food', status: 'over' });
    expect(JSON.stringify(digest).length).toBeLessThan(4000);
  });
});
