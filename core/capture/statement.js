import { parseStatementAmount } from './amounts.js';
import { suggestCategory } from './categorize.js';
import { toDateKey } from '../finance/dates.js';

// Bank statement CSV import. Banks export wildly different layouts, so columns
// are found by header names, dates are read day-first (Indian convention), and
// UPI narrations are reduced to the payee name.

// RFC 4180-style parser: quoted fields, escaped quotes, commas and newlines inside quotes.
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  const source = String(text || '').replace(/^\uFEFF/, '');
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[i + 1] === '\n') i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += char;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.map((cells) => cells.map((cell) => cell.trim())).filter((cells) => cells.some(Boolean));
}

const HEADERS = {
  date: /^(txn |transaction |tran |value |posting )?date$|^date$/i,
  description: /narration|description|particulars|remarks|details|transaction details/i,
  debit: /debit|withdrawal|withdrawl|dr\b|paid out|money out/i,
  credit: /credit|deposit|cr\b|paid in|money in/i,
  amount: /^(txn |transaction )?amount( \(inr\))?$|^amount/i,
  type: /^(type|dr\/cr|cr\/dr|debit\/credit|txn type)$/i,
};

function findColumns(header) {
  const find = (key, exclude = []) => header.findIndex((cell, index) => HEADERS[key].test(cell) && !exclude.includes(index));
  const date = find('date');
  const description = find('description');
  const debit = find('debit');
  const credit = find('credit', [debit]);
  const amount = debit === -1 && credit === -1 ? find('amount') : -1;
  const type = find('type');
  if (date === -1 || description === -1 || (amount === -1 && (debit === -1 || credit === -1))) return null;
  return { date, description, debit, credit, amount, type };
}

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };

// dd/mm/yyyy, dd-mm-yy, dd.mm.yyyy, dd-MMM-yyyy, dd MMM yy, yyyy-mm-dd.
export function parseStatementDate(cell) {
  const text = String(cell || '').trim().toLowerCase();
  let match = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (match) return build(Number(match[1]), Number(match[2]), Number(match[3]));
  match = text.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/);
  if (match) return build(year(match[3]), Number(match[2]), Number(match[1]));
  match = text.match(/^(\d{1,2})[\s/-]([a-z]{3,4})[a-z]*[\s/,-]+(\d{2,4})/);
  if (match && MONTHS[match[2]]) return build(year(match[3]), MONTHS[match[2]], Number(match[1]));
  return null;
}
const year = (text) => Number(text.length === 2 ? `20${text}` : text);
function build(y, m, d) {
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const date = new Date(y, m - 1, d);
  return date.getMonth() === m - 1 ? toDateKey(date) : null;
}

// "UPI/DR/412345678901/SWIGGY LTD/YESB/swiggy@ybl/Food" -> "Swiggy Ltd"
// "UPI-ZOMATO LTD-zomato@hdfcbank-HDFC0000001-123456789012-PAYMENT" -> "Zomato Ltd"
export function cleanNarration(text) {
  const raw = String(text || '').trim();
  const parts = raw.split(/[/-]/).map((part) => part.trim()).filter(Boolean);
  if (/^(upi|imps|neft|rtgs)$/i.test(parts[0] || '') && parts.length > 2) {
    const payee = parts.slice(1).find((part) => /[a-z]{3}/i.test(part) && !/^(dr|cr|p2a|p2m|upi)$/i.test(part) && !/@/.test(part) && !/^[a-z]{4}0[a-z0-9]{6}$/i.test(part) && !/^\d+$/.test(part));
    if (payee) return titleCase(payee);
  }
  // "NEFT CR ACME PVT LTD SALARY" -> "Acme Pvt Ltd Salary"
  const unprefixed = raw.replace(/^(neft|imps|rtgs|upi|ach|nach)\s+(cr|dr)?\s*/i, '');
  return titleCase((unprefixed || raw).replace(/\s+/g, ' ').slice(0, 80));
}
const titleCase = (text) => text.toLowerCase().replace(/\b[a-z]/g, (char) => char.toUpperCase());

export function parseStatementCsv(text, { model = null } = {}) {
  const rows = parseCsv(text);
  const headerIndex = rows.slice(0, 30).findIndex((row) => findColumns(row));
  if (headerIndex === -1) {
    return { drafts: [], skipped: rows.length, error: 'Could not find date, description and amount columns in this file.' };
  }
  const columns = findColumns(rows[headerIndex]);
  const drafts = [];
  let skipped = 0;

  rows.slice(headerIndex + 1).forEach((row) => {
    const date = parseStatementDate(row[columns.date]);
    let amount = null;
    if (columns.amount !== -1) {
      const parsed = parseStatementAmount(row[columns.amount]);
      if (parsed) {
        const typeCell = columns.type !== -1 ? String(row[columns.type] || '').toLowerCase() : '';
        const sign = /^(cr|credit|c)$/.test(typeCell) ? 1 : /^(dr|debit|d)$/.test(typeCell) ? -1 : parsed.sign || -1;
        amount = sign * parsed.value;
      }
    } else {
      const debit = parseStatementAmount(row[columns.debit]);
      const credit = parseStatementAmount(row[columns.credit]);
      amount = debit ? -debit.value : credit ? credit.value : null;
    }
    // Opening balances, totals and blank lines have no date or no amount.
    if (!date || !amount) {
      skipped += 1;
      return;
    }
    const description = cleanNarration(row[columns.description]);
    const direction = amount > 0 ? 'money_in' : 'money_out';
    const suggestion = suggestCategory(model, description, { direction });
    drafts.push({
      date,
      time: '12:00',
      amount: Math.round(amount * 100) / 100,
      description,
      category: suggestion.category,
      categorySource: suggestion.source,
      confidence: 0.9,
      origin: row[columns.description],
      source: 'statement',
    });
  });

  const dates = drafts.map((draft) => draft.date).sort();
  return { drafts, skipped, error: drafts.length ? null : 'No transactions found in this file.', range: dates.length ? { from: dates[0], to: dates.at(-1) } : null };
}
