import React, { useRef, useState } from 'react';
import { Camera, FileSpreadsheet, Loader2, Sparkles, X } from 'lucide-react';
import { parseQuickAdd } from '../../../core/capture/quickAdd.js';
import { parseStatementCsv } from '../../../core/capture/statement.js';
import { parseUpiReceipt } from '../../../core/capture/receipt.js';
import { markDuplicates } from '../../../core/capture/dedupe.js';
import { api } from '../services/backendApi';
import { readImageText } from '../services/ocr';
import { formatCurrency } from '../services/financeSummary';
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES } from '../config/categories';

// Three fast ways in: type a sentence, scan UPI screenshots, or import a bank
// statement CSV. Everything lands in a review list first; nothing is saved
// until the user confirms.

const SOURCE_LABELS = { history: 'your history', rule: 'merchant rule', similar: 'similar entries', ai: 'AI', default: 'guess' };
const MAX_STATEMENT_BYTES = 2_000_000;

let draftCounter = 0;
const withKeys = (drafts) => drafts.map((draft) => ({ ...draft, key: `d${(draftCounter += 1)}`, selected: !draft.duplicateOf }));

export default function QuickCapture({ transactions = [], categoryModel, onSave }) {
  const [text, setText] = useState('');
  const [drafts, setDrafts] = useState([]);
  const [busy, setBusy] = useState(null); // null | 'parse' | 'scan' | 'import' | 'save'
  const [notes, setNotes] = useState([]);
  const [error, setError] = useState('');
  const imageInput = useRef(null);
  const csvInput = useRef(null);

  const review = (incoming, extraNotes = []) => {
    setDrafts((prev) => [...prev, ...withKeys(markDuplicates(incoming, transactions))]);
    setNotes(extraNotes);
    setError('');
  };

  const handleText = async (event) => {
    event.preventDefault();
    if (!text.trim()) return;
    setBusy('parse');
    const { drafts: parsed, unparsed } = parseQuickAdd(text, { model: categoryModel });
    const extra = [];
    // Only the pieces the local parser could not read go to the server's LLM.
    if (unparsed.length) {
      try {
        const { drafts: fromAi } = await api.post('/capture', { pieces: unparsed.slice(0, 10) });
        parsed.push(...fromAi);
        if (!fromAi.length) extra.push(`Couldn't find an amount in: ${unparsed.join(', ')}`);
      } catch (requestError) {
        extra.push(`Couldn't read "${unparsed.join(', ')}" (${requestError.message})`);
      }
    }
    review(parsed, extra);
    if (parsed.length) setText('');
    setBusy(null);
  };

  const handleImages = async (event) => {
    const files = [...(event.target.files || [])].slice(0, 10);
    event.target.value = '';
    if (!files.length) return;
    setBusy('scan');
    const found = [];
    const extra = [];
    for (const file of files) {
      try {
        const { draft, reason } = parseUpiReceipt(await readImageText(file), { model: categoryModel });
        if (draft) found.push(draft);
        else extra.push(`${file.name}: ${reason}`);
      } catch (scanError) {
        extra.push(`${file.name}: ${scanError.message}`);
      }
    }
    review(found, extra);
    setBusy(null);
  };

  const handleStatement = async (event) => {
    const [file] = event.target.files || [];
    event.target.value = '';
    if (!file) return;
    if (file.size > MAX_STATEMENT_BYTES) {
      setError('That file is larger than 2 MB. Export a shorter date range.');
      return;
    }
    setBusy('import');
    const result = parseStatementCsv(await file.text(), { model: categoryModel });
    if (result.error) setError(result.error);
    else review(result.drafts, result.skipped ? [`Skipped ${result.skipped} ${result.skipped === 1 ? 'row' : 'rows'} without a date or amount (balances, totals).`] : []);
    setBusy(null);
  };

  const update = (key, changes) => setDrafts((prev) => prev.map((draft) => (draft.key === key ? { ...draft, ...changes } : draft)));
  const selected = drafts.filter((draft) => draft.selected);

  const save = async () => {
    setBusy('save');
    try {
      await onSave(selected.map(({ date, time, amount, description, category, source }) => ({ rawDate: `${date}T${time}`, amount, description, category, source })));
      setDrafts([]);
      setNotes([]);
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="mb-6 rounded-xl border border-line bg-surface p-4">
      <form onSubmit={handleText} className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Sparkles className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-accent" />
          <input
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="Quick add: 240 chai, 1.2k groceries yesterday, got 5000 from Rahul"
            maxLength={500}
            className="w-full rounded-lg border border-line bg-raised py-2.5 pl-9 pr-3 text-sm text-ink placeholder-ink-subtle focus:border-accent focus:outline-none"
            aria-label="Quick add transactions"
          />
        </div>
        <div className="flex gap-2">
          <button type="submit" disabled={!text.trim() || busy} className="rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-accent-ink hover:bg-accent-hover disabled:opacity-50">
            {busy === 'parse' ? 'Reading…' : 'Add'}
          </button>
          <button type="button" onClick={() => imageInput.current?.click()} disabled={Boolean(busy)} title="Scan UPI screenshots (read on this device)" className="inline-flex items-center gap-1.5 rounded-lg border border-line-strong px-3 py-2.5 text-sm text-ink hover:bg-raised disabled:opacity-50">
            {busy === 'scan' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
            <span className="hidden md:inline">Screenshot</span>
          </button>
          <button type="button" onClick={() => csvInput.current?.click()} disabled={Boolean(busy)} title="Import a bank statement (CSV)" className="inline-flex items-center gap-1.5 rounded-lg border border-line-strong px-3 py-2.5 text-sm text-ink hover:bg-raised disabled:opacity-50">
            {busy === 'import' ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSpreadsheet className="h-4 w-4" />}
            <span className="hidden md:inline">Statement</span>
          </button>
          <input ref={imageInput} type="file" accept="image/*" multiple hidden onChange={handleImages} />
          <input ref={csvInput} type="file" accept=".csv,text/csv" hidden onChange={handleStatement} />
        </div>
      </form>

      {error ? <p className="mt-3 text-sm text-loss">{error}</p> : null}
      {notes.map((note) => (
        <p key={note} className="mt-2 text-xs text-ink-subtle">{note}</p>
      ))}

      {drafts.length ? (
        <div className="mt-4">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-sm font-semibold">Review before saving</h3>
            <button onClick={() => setDrafts([])} className="text-xs text-ink-subtle hover:text-ink">Discard all</button>
          </div>
          <ul className="max-h-96 divide-y divide-line overflow-y-auto rounded-lg border border-line">
            {drafts.map((draft) => {
              const categories = draft.amount > 0 ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
              return (
                <li key={draft.key} className={`grid grid-cols-[auto_1fr_auto] items-center gap-3 px-3 py-2.5 text-sm ${draft.selected ? '' : 'opacity-60'}`}>
                  <input type="checkbox" checked={draft.selected} onChange={(event) => update(draft.key, { selected: event.target.checked })} aria-label={`Include ${draft.description}`} />
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        value={draft.description}
                        onChange={(event) => update(draft.key, { description: event.target.value })}
                        className="min-w-0 flex-1 rounded border border-transparent bg-transparent px-1 text-ink hover:border-line focus:border-accent focus:outline-none"
                        aria-label="Description"
                      />
                      <input type="date" value={draft.date} onChange={(event) => update(draft.key, { date: event.target.value })} className="rounded border border-line bg-raised px-1.5 py-0.5 text-xs text-ink-muted" aria-label="Date" />
                      <select
                        value={draft.category}
                        onChange={(event) => update(draft.key, { category: event.target.value, categorySource: 'you' })}
                        className="rounded border border-line bg-raised px-1.5 py-0.5 text-xs text-ink"
                        aria-label="Category"
                      >
                        {categories.map((item) => (
                          <option key={item.value} value={item.value}>{item.label}</option>
                        ))}
                      </select>
                    </div>
                    <p className="text-xs text-ink-subtle">
                      {SOURCE_LABELS[draft.categorySource] ? `Category from ${SOURCE_LABELS[draft.categorySource]}` : 'Category set by you'}
                      {draft.duplicateOf ? (
                        <span className="text-warn"> · Looks already logged on {draft.duplicateOf.date}{draft.duplicateOf.description ? ` (${draft.duplicateOf.description})` : ''}</span>
                      ) : null}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`font-medium tabular-nums ${draft.amount > 0 ? 'text-gain' : 'text-ink'}`}>
                      {draft.amount > 0 ? '+' : '−'}{formatCurrency(Math.abs(draft.amount))}
                    </span>
                    <button onClick={() => setDrafts((prev) => prev.filter((item) => item.key !== draft.key))} className="rounded p-1 text-ink-subtle hover:bg-raised hover:text-ink" aria-label="Remove">
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="mt-3 flex justify-end">
            <button onClick={save} disabled={!selected.length || busy === 'save'} className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-ink hover:bg-accent-hover disabled:opacity-50">
              {busy === 'save' ? 'Saving…' : `Save ${selected.length} ${selected.length === 1 ? 'transaction' : 'transactions'}`}
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
