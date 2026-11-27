import { describe, expect, it } from 'vitest';
import { buildCategoryModel, suggestCategory } from './categorize.js';
import { parseAmount, parseStatementAmount } from './amounts.js';
import { findDatePhrase } from './when.js';
import { parseQuickAdd } from './quickAdd.js';
import { markDuplicates } from './dedupe.js';
import { cleanNarration, parseCsv, parseStatementCsv, parseStatementDate } from './statement.js';
import { parseUpiReceipt } from './receipt.js';
import { generateSampleTransactions } from '../finance/sampleData.js';

const now = new Date(2026, 9, 20, 18, 30); // Tue 20 Oct 2026, 6:30 pm

describe('suggestCategory', () => {
  it('uses merchant rules when there is no history', () => {
    expect(suggestCategory(null, 'Swiggy order')).toMatchObject({ category: 'food', source: 'rule' });
    expect(suggestCategory(null, 'Rapido ride')).toMatchObject({ category: 'transport', source: 'rule' });
    expect(suggestCategory(null, 'Salary Oct', { direction: 'money_in' })).toMatchObject({ category: 'salary' });
    expect(suggestCategory(null, 'xyz')).toMatchObject({ category: 'other', source: 'default' });
  });

  it("lets the user's own filing override the rules", () => {
    const history = ['2026-09-01', '2026-09-08', '2026-09-15'].map((date) => ({ date, description: 'Swiggy Instamart', category: 'groceries', amount: -400 }));
    expect(suggestCategory(buildCategoryModel(history), 'SWIGGY INSTAMART')).toMatchObject({ category: 'groceries', source: 'history' });
  });

  it('learns from words shared with past descriptions', () => {
    const history = [
      { date: '2026-09-01', description: 'Badminton court booking', category: 'entertainment', amount: -300 },
      { date: '2026-09-09', description: 'Badminton shuttles', category: 'entertainment', amount: -450 },
    ];
    expect(suggestCategory(buildCategoryModel(history), 'badminton coaching')).toMatchObject({ category: 'entertainment', source: 'similar' });
  });

  it('never suggests an income category for spending', () => {
    const history = [{ date: '2026-09-01', description: 'Client lunch', category: 'freelance', amount: 5000 }];
    expect(suggestCategory(buildCategoryModel(history), 'client lunch').category).not.toBe('freelance');
  });

  it('files at least 95% of a realistic history correctly (leave-one-out)', () => {
    const rows = generateSampleTransactions({ now, months: 4 }).map((row) => ({ ...row, date: row.rawDate.slice(0, 10) }));
    let correct = 0;
    rows.forEach((row, index) => {
      const model = buildCategoryModel(rows.filter((_, other) => other !== index));
      const { category } = suggestCategory(model, row.description, { direction: row.amount > 0 ? 'money_in' : 'money_out' });
      if (category === row.category) correct += 1;
    });
    expect(correct / rows.length).toBeGreaterThanOrEqual(0.95);
  });
});

describe('amounts', () => {
  it.each([
    ['240 chai', 240],
    ['1,200 rent', 1200],
    ['1.2k groceries', 1200],
    ['₹3.5L car', 350000],
    ['rs 99 recharge', 99],
    ['450/- auto', 450],
  ])('%s -> %d', (text, value) => expect(parseAmount(text).value).toBe(value));

  it('reads statement cells', () => {
    expect(parseStatementAmount('1,23,456.00')).toEqual({ value: 123456, sign: 0 });
    expect(parseStatementAmount('(500.00)')).toEqual({ value: 500, sign: -1 });
    expect(parseStatementAmount('500.00 Cr')).toEqual({ value: 500, sign: 1 });
    expect(parseStatementAmount('')).toBeNull();
  });
});

describe('findDatePhrase', () => {
  it.each([
    ['chai yesterday', '2026-10-19'],
    ['kal auto', '2026-10-19'],
    ['day before yesterday', '2026-10-18'],
    ['on monday', '2026-10-19'],
    ['on tuesday', '2026-10-13'], // said on a Tuesday: last week
    ['12 oct', '2026-10-12'],
    ['oct 3rd', '2026-10-03'],
    ['28 dec', '2025-12-28'], // never in the future
    ['5/10', '2026-10-05'],
  ])('%s -> %s', (text, date) => expect(findDatePhrase(text, now).date).toBe(date));

  it('returns null without a date', () => expect(findDatePhrase('240 chai', now)).toBeNull());
});

describe('parseQuickAdd', () => {
  it('splits a sentence into drafts, sharing a trailing date', () => {
    const { drafts, unparsed } = parseQuickAdd('240 chai, 1.2k groceries yesterday', { now });
    expect(unparsed).toEqual([]);
    expect(drafts).toEqual([
      expect.objectContaining({ amount: -240, description: 'Chai', category: 'food', date: '2026-10-19' }),
      expect.objectContaining({ amount: -1200, description: 'Groceries', category: 'groceries', date: '2026-10-19' }),
    ]);
  });

  it('scopes a trailing date to the pieces before it, and a leading date to everything', () => {
    const trailing = parseQuickAdd('240 chai, 1.2k zepto yesterday, 649 netflix', { now }).drafts.map((draft) => draft.date);
    expect(trailing).toEqual(['2026-10-19', '2026-10-19', '2026-10-20']);
    const leading = parseQuickAdd('yesterday 240 chai, 100 auto', { now }).drafts.map((draft) => draft.date);
    expect(leading).toEqual(['2026-10-19', '2026-10-19']);
  });

  it('detects income and keeps thousand separators intact', () => {
    const { drafts } = parseQuickAdd('got 5,000 from rahul and paid 1,200 to landlord', { now });
    expect(drafts.map((draft) => draft.amount)).toEqual([5000, -1200]);
    expect(drafts[1].category).toBe('rent');
  });

  it('understands simple Hinglish', () => {
    const { drafts } = parseQuickAdd('kal 150 ka auto aur 300 swiggy pe', { now });
    expect(drafts).toEqual([
      expect.objectContaining({ amount: -150, category: 'transport', date: '2026-10-19' }),
      expect.objectContaining({ amount: -300, category: 'food', date: '2026-10-19' }),
    ]);
  });

  it('hands back pieces without an amount', () => {
    expect(parseQuickAdd('coffee with priya', { now })).toEqual({ drafts: [], unparsed: ['coffee with priya'] });
  });

  it("stamps today's entries with the current time", () => {
    expect(parseQuickAdd('99 netflix', { now }).drafts[0]).toMatchObject({ date: '2026-10-20', time: '18:30', category: 'entertainment' });
  });
});

describe('markDuplicates', () => {
  const existing = [{ id: 'a', rawDate: '2026-10-19T09:00', amount: -1200, description: 'Blinkit' }];

  it('flags same amount, adjacent day and compatible merchant', () => {
    const [draft] = markDuplicates([{ date: '2026-10-20', amount: -1200, description: 'BLINKIT COMMERCE' }], existing);
    expect(draft.duplicateOf).toMatchObject({ id: 'a' });
  });

  it('ignores a different merchant or a different direction', () => {
    const drafts = markDuplicates(
      [
        { date: '2026-10-19', amount: -1200, description: 'Myntra' },
        { date: '2026-10-19', amount: 1200, description: 'Blinkit refund' },
      ],
      existing
    );
    expect(drafts.map((draft) => draft.duplicateOf)).toEqual([null, null]);
  });

  it('lets one existing row explain only one draft', () => {
    const drafts = markDuplicates(
      [
        { date: '2026-10-19', amount: -1200, description: 'Blinkit' },
        { date: '2026-10-19', amount: -1200, description: 'Blinkit' },
      ],
      existing
    );
    expect(drafts.filter((draft) => draft.duplicateOf)).toHaveLength(1);
  });
});

describe('statement import', () => {
  it('parses quoted CSV fields', () => {
    expect(parseCsv('a,"b, c","say ""hi"""\r\n1,2,3\n')).toEqual([
      ['a', 'b, c', 'say "hi"'],
      ['1', '2', '3'],
    ]);
  });

  it.each([
    ['05/10/2026', '2026-10-05'],
    ['05-10-26', '2026-10-05'],
    ['05-Oct-2026', '2026-10-05'],
    ['5 Oct 26', '2026-10-05'],
    ['2026-10-05', '2026-10-05'],
    ['31/02/2026', null],
  ])('date %s -> %s', (cell, date) => expect(parseStatementDate(cell)).toBe(date));

  it('reduces UPI narrations to the payee', () => {
    expect(cleanNarration('UPI/DR/412345678901/SWIGGY LTD/YESB/swiggy@ybl/Food')).toBe('Swiggy Ltd');
    expect(cleanNarration('UPI-ZOMATO LTD-zomato@hdfcbank-HDFC0000001-123456789012-PAYMENT')).toBe('Zomato Ltd');
    expect(cleanNarration('ATM CASH WITHDRAWAL')).toBe('Atm Cash Withdrawal');
    expect(cleanNarration('NEFT CR ACME PVT LTD SALARY NOV')).toBe('Acme Pvt Ltd Salary Nov');
  });

  it('reads a debit/credit layout with preamble rows and totals', () => {
    const csv = [
      'HDFC BANK LTD,,,,',
      'Statement for account XXXX1234,,,,',
      'Date,Narration,Chq/Ref No,Withdrawal Amt,Deposit Amt,Closing Balance',
      '01/10/26,SALARY OCT ACME PVT LTD,,,"42,000.00","52,000.00"',
      '03/10/26,UPI/DR/1234/LANDLORD SHARMA/SBIN/x@okaxis/rent,,"12,000.00",,"40,000.00"',
      '05/10/26,UPI-SWIGGY-swiggy@icici-ICIC0000001-998877-ORDER,,450.00,,"39,550.00"',
      ',Total,,"12,450.00","42,000.00",',
    ].join('\n');
    const result = parseStatementCsv(csv);
    expect(result.error).toBeNull();
    expect(result.skipped).toBe(1);
    expect(result.range).toEqual({ from: '2026-10-01', to: '2026-10-05' });
    expect(result.drafts.map(({ amount, description, category }) => ({ amount, description, category }))).toEqual([
      { amount: 42000, description: 'Salary Oct Acme Pvt Ltd', category: 'salary' },
      { amount: -12000, description: 'Landlord Sharma', category: 'rent' },
      { amount: -450, description: 'Swiggy', category: 'food' },
    ]);
  });

  it('reads a single amount column with a Dr/Cr type column', () => {
    const csv = 'Txn Date,Description,Amount,Type\n2026-10-02,Netflix,649,DR\n2026-10-03,Refund Amazon,1299,CR\n';
    expect(parseStatementCsv(csv).drafts.map((draft) => draft.amount)).toEqual([-649, 1299]);
  });

  it('explains files it cannot read', () => {
    expect(parseStatementCsv('foo,bar\n1,2').error).toMatch(/Could not find/);
  });
});

describe('parseUpiReceipt', () => {
  it('reads a Google Pay style screenshot', () => {
    const text = ['₹450', 'Paid to', 'Swiggy', 'swiggy@icici', 'Completed', '18 Oct 2026, 8:41 pm', 'UPI transaction ID: 412345678901'].join('\n');
    const { draft } = parseUpiReceipt(text, { now });
    expect(draft).toMatchObject({ amount: -450, description: 'Swiggy', category: 'food', date: '2026-10-18', time: '20:41', reference: '412345678901' });
    expect(draft.confidence).toBeCloseTo(0.9);
  });

  it('reads money received and OCR that mangled the rupee sign', () => {
    const text = ['%2,500', 'Received from Rahul Verma', 'Oct 19, 2026 10:05 AM'].join('\n');
    expect(parseUpiReceipt(text, { now }).draft).toMatchObject({ amount: 2500, description: 'Rahul Verma', date: '2026-10-19', time: '10:05' });
  });

  it('refuses failed payments and screenshots without an amount', () => {
    expect(parseUpiReceipt('₹300\nPayment failed', { now }).draft).toBeNull();
    expect(parseUpiReceipt('Hello world', { now }).reason).toMatch(/amount/);
  });
});
