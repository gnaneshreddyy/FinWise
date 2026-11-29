import React, { forwardRef, useState } from 'react';
import { CalendarClock, ChevronDown, ChevronUp, ShieldCheck, X } from 'lucide-react';
import { formatCurrency } from '../services/financeSummary';
import { categoryLabel } from '../config/categories';
import { getDigestHistory } from '../services/digest';

const shortDate = (key) => new Date(`${key}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

function Stat({ label, value, hint, tone }) {
  const toneClass = tone === 'gain' ? 'text-gain' : tone === 'loss' ? 'text-loss' : 'text-ink';
  return (
    <div className="bg-surface p-4">
      <p className="text-xs font-medium uppercase tracking-wider text-ink-subtle">{label}</p>
      <p className={`mt-1.5 text-xl font-semibold tabular-nums ${toneClass}`}>{value}</p>
      {hint ? <p className="mt-0.5 text-xs text-ink-subtle">{hint}</p> : null}
    </div>
  );
}

// Last week at a glance. Numbers come from core/finance/digest.js; the written
// recap is either AI (grounding-checked against those numbers) or computed.
const DigestCard = forwardRef(function DigestCard({ digest, onRead, startOpen = false }, ref) {
  const [collapsed, setCollapsed] = useState(Boolean(digest.readAt) && !startOpen);
  const [history, setHistory] = useState(null);
  const [historyError, setHistoryError] = useState('');
  const { facts } = digest;

  const dismiss = () => {
    setCollapsed(true);
    if (!digest.readAt) onRead?.(digest.weekStart);
  };

  const toggleHistory = async () => {
    if (history) {
      setHistory(null);
      return;
    }
    try {
      setHistory(await getDigestHistory());
    } catch (error) {
      setHistoryError(error.message);
    }
  };

  if (collapsed) {
    return (
      <button
        ref={ref}
        onClick={() => setCollapsed(false)}
        className="mb-6 flex w-full scroll-mt-24 items-center justify-between rounded-xl border border-line bg-surface px-4 py-3 text-left text-sm hover:border-line-strong"
      >
        <span className="flex items-center gap-2 text-ink-muted">
          <CalendarClock className="h-4 w-4 text-accent" />
          Your week, {facts.week.label}: <span className="tabular-nums text-ink">{formatCurrency(facts.spent)}</span> spent
        </span>
        <ChevronDown className="h-4 w-4 text-ink-subtle" />
      </button>
    );
  }

  const diff = facts.difference_vs_typical;
  const attention = [
    ...facts.budgets_needing_attention.map((budget) => ({
      key: `b-${budget.category}`,
      text: `${categoryLabel(budget.category)} budget ${budget.status === 'over' ? 'is over' : 'is on track to go over'}: ${formatCurrency(budget.spent)} of ${formatCurrency(budget.limit)} spent.`,
    })),
    ...facts.unusual.map((item, index) => ({
      key: `u-${index}`,
      text:
        item.kind === 'category_running_high'
          ? `${categoryLabel(item.category)} is running high this month: ${formatCurrency(item.so_far_this_month)} vs ${formatCurrency(item.usual_by_now)} usual by now.`
          : `Unusually large payment: ${item.description} ${formatCurrency(item.amount)} on ${shortDate(item.date)} (usually about ${formatCurrency(item.usual)}).`,
    })),
    ...(facts.forecast.goes_negative_on
      ? [{ key: 'neg', text: `At this pace your balance would go below zero around ${shortDate(facts.forecast.goes_negative_on)}.` }]
      : []),
    ...facts.new_merchants.map((item) => ({ key: `n-${item.description}`, text: `New this week: ${item.description}, ${formatCurrency(item.amount)}.` })),
  ];

  return (
    <section ref={ref} className="mb-6 scroll-mt-24 rounded-xl border border-line bg-surface p-5" aria-label="Weekly digest">
      <header className="mb-3 flex items-start justify-between gap-3">
        <div>
          <p className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-accent">
            <CalendarClock className="h-3.5 w-3.5" /> Your week
          </p>
          <h2 className="mt-1 text-lg font-semibold">{facts.week.label}</h2>
        </div>
        <button onClick={dismiss} className="rounded-md p-1.5 text-ink-subtle hover:bg-raised hover:text-ink" aria-label="Collapse weekly digest">
          <X className="h-4 w-4" />
        </button>
      </header>

      <p className="text-sm leading-relaxed text-ink-muted">{digest.summary}</p>
      {digest.summarySource === 'ai' && digest.grounding?.status === 'verified' ? (
        <p className="mt-1.5 flex items-center gap-1 text-xs text-gain">
          <ShieldCheck className="h-3 w-3" /> Every figure in this recap was checked against your data
        </p>
      ) : null}

      {facts.has_activity ? (
        <>
          <div className="mt-4 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line md:grid-cols-4">
            <Stat
              label="Spent"
              value={formatCurrency(facts.spent)}
              hint={diff === null ? 'Not enough history to compare yet' : `${diff > 0 ? '+' : diff < 0 ? '−' : ''}${formatCurrency(Math.abs(diff))} vs your usual ${formatCurrency(facts.typical_week_spent)}`}
              tone={diff === null ? null : diff > 0 ? 'loss' : 'gain'}
            />
            <Stat label="Came in" value={formatCurrency(facts.earned)} tone={facts.earned > 0 ? 'gain' : null} />
            <Stat label="Logged" value={`${facts.transaction_count}`} hint={`on ${facts.days_logged} of 7 days`} />
            <Stat
              label="Top category"
              value={facts.top_categories[0] ? categoryLabel(facts.top_categories[0].category) : '—'}
              hint={facts.top_categories[0] ? `${formatCurrency(facts.top_categories[0].amount)}, ${Math.round(facts.top_categories[0].share * 100)}% of spending` : null}
            />
          </div>

          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div>
              <h3 className="mb-2 text-sm font-semibold">Coming up in the next 7 days</h3>
              {facts.coming_up.length ? (
                <ul className="space-y-1.5 text-sm">
                  {facts.coming_up.map((event) => (
                    <li key={`${event.date}-${event.label}`} className="flex justify-between gap-2">
                      <span className="text-ink-muted">
                        {shortDate(event.date)} · {event.label}
                      </span>
                      <span className={`tabular-nums ${event.direction === 'money_in' ? 'text-gain' : 'text-ink'}`}>
                        {event.direction === 'money_in' ? '+' : '−'}
                        {formatCurrency(event.amount)}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-ink-subtle">No recurring payments expected.</p>
              )}
            </div>
            <div>
              <h3 className="mb-2 text-sm font-semibold">Worth a look</h3>
              {attention.length ? (
                <ul className="space-y-1.5 text-sm text-ink-muted">
                  {attention.slice(0, 5).map((item) => (
                    <li key={item.key} className="flex gap-2">
                      <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-accent" />
                      {item.text}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-ink-subtle">Nothing unusual. Budgets and goals are on track.</p>
              )}
            </div>
          </div>
        </>
      ) : null}

      <div className="mt-4 border-t border-line pt-3">
        <button onClick={toggleHistory} className="flex items-center gap-1 text-xs font-medium text-ink-subtle hover:text-ink">
          {history ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />} Past weeks
        </button>
        {historyError ? <p className="mt-2 text-xs text-loss">{historyError}</p> : null}
        {history ? (
          <ul className="mt-2 space-y-1 text-xs">
            {history.map((item) => (
              <li key={item.weekStart} className="flex justify-between text-ink-muted">
                <span>{item.facts.week.label}</span>
                <span className="tabular-nums">
                  {formatCurrency(item.facts.spent)} spent
                  {item.facts.typical_week_spent !== null ? <span className="text-ink-subtle"> · usual {formatCurrency(item.facts.typical_week_spent)}</span> : null}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </section>
  );
});

export default DigestCard;
