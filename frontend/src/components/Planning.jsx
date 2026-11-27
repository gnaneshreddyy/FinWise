import React, { useState } from 'react';
import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CalendarClock, Plus, Repeat, Target, Trash2, Wallet } from 'lucide-react';
import { formatCurrency } from '../services/financeSummary';
import { formatDay } from '../services/alerts';
import { EXPENSE_CATEGORIES, categoryLabel } from '../config/categories';
import { chartAxisTick, chartGridStroke, chartTooltipStyle, colors } from '../theme';

const inputClass =
  'rounded-lg border border-line bg-raised px-3 py-2 text-sm text-ink placeholder-ink-subtle focus:border-accent focus:outline-none';

const STATUS_STYLE = {
  on_track: { label: 'On track', className: 'bg-gain/10 text-gain' },
  at_risk: { label: 'At risk', className: 'bg-warn/10 text-warn' },
  over: { label: 'Over', className: 'bg-loss/10 text-loss' },
  reached: { label: 'Reached', className: 'bg-gain/10 text-gain' },
  stretch: { label: 'Stretch', className: 'bg-warn/10 text-warn' },
  no_capacity: { label: 'No surplus yet', className: 'bg-loss/10 text-loss' },
  missed: { label: 'Date passed', className: 'bg-loss/10 text-loss' },
  open: { label: 'No deadline', className: 'bg-raised text-ink-muted' },
};

function StatusPill({ status }) {
  const style = STATUS_STYLE[status] || STATUS_STYLE.open;
  return <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${style.className}`}>{style.label}</span>;
}

function Section({ icon: Icon, title, subtitle, action, children }) {
  return (
    <section className="rounded-xl border border-line bg-surface p-5">
      <div className="mb-4 flex items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <Icon className="mt-0.5 h-5 w-5 text-accent" />
          <div>
            <h2 className="font-semibold text-ink">{title}</h2>
            {subtitle ? <p className="mt-0.5 text-sm text-ink-muted">{subtitle}</p> : null}
          </div>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function ForecastSection({ forecast }) {
  const negative = Boolean(forecast.firstNegativeDate);
  const data = forecast.series.map((point) => ({ ...point, label: formatDay(point.date) }));
  const nextEvents = forecast.upcoming.slice(0, 6);

  return (
    <Section
      icon={Wallet}
      title="Next 30 days"
      subtitle={`Known recurring payments on their dates, plus your usual everyday spend of ${formatCurrency(forecast.assumptions.everydaySpendPerDay)} a day.`}
    >
      <div className="mb-5 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line md:grid-cols-4">
        {[
          ['Balance today', forecast.startingBalance],
          [`By ${formatDay(forecast.endDate)}`, forecast.endingBalance],
          [`Lowest (${formatDay(forecast.lowest.date)})`, forecast.lowest.balance],
          ['Committed payments due', forecast.assumptions.upcomingCommitted],
        ].map(([label, value]) => (
          <div key={label} className="bg-surface p-4">
            <p className="text-xs uppercase tracking-wider text-ink-subtle">{label}</p>
            <p className={`mt-1 text-lg font-semibold tabular-nums ${value < 0 ? 'text-loss' : 'text-ink'}`}>{formatCurrency(value)}</p>
          </div>
        ))}
      </div>

      {negative ? (
        <p className="mb-4 rounded-lg border border-loss/30 bg-loss/10 px-3 py-2 text-sm text-loss">
          At this pace your balance goes below zero around {formatDay(forecast.firstNegativeDate)}.
        </p>
      ) : null}

      {data.length > 1 ? (
        <div className="h-56">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="forecastFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={colors.accent} stopOpacity={0.2} />
                  <stop offset="100%" stopColor={colors.accent} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke={chartGridStroke} vertical={false} />
              <XAxis dataKey="label" tick={chartAxisTick} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={24} />
              <YAxis tick={chartAxisTick} axisLine={false} tickLine={false} width={56} tickFormatter={(value) => `₹${Math.round(value / 1000)}k`} />
              <Tooltip {...chartTooltipStyle} formatter={(value) => [formatCurrency(value), 'Projected balance']} />
              <ReferenceLine y={0} stroke={colors.loss} strokeDasharray="4 4" />
              <Area type="stepAfter" dataKey="balance" stroke={colors.accent} fill="url(#forecastFill)" strokeWidth={2} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <p className="text-sm text-ink-muted">Nothing to project yet.</p>
      )}

      {nextEvents.length ? (
        <ul className="mt-4 divide-y divide-line text-sm">
          {nextEvents.map((event) => (
            <li key={`${event.date}-${event.label}`} className="flex justify-between py-2">
              <span className="text-ink-muted">
                {formatDay(event.date)} · {event.label}
                {event.overdue ? <span className="ml-2 text-xs text-warn">not logged yet</span> : null}
              </span>
              <span className={`tabular-nums ${event.amount > 0 ? 'text-gain' : 'text-ink'}`}>
                {event.amount > 0 ? '+' : '−'}{formatCurrency(Math.abs(event.amount))}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </Section>
  );
}

function RecurringSection({ recurring, summary }) {
  const active = recurring.filter((item) => item.active);
  return (
    <Section
      icon={Repeat}
      title="Recurring payments"
      subtitle={
        active.length
          ? `${formatCurrency(summary.monthlyCommitted)} a month is committed before everyday spending, ${formatCurrency(summary.monthlySubscriptions)} of it in bills and subscriptions.`
          : 'Found automatically from repeated payments to the same place at regular intervals.'
      }
    >
      {active.length ? (
        <ul className="divide-y divide-line">
          {active.map((item) => (
            <li key={`${item.merchant}-${item.direction}`} className="flex items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="truncate font-medium text-ink">{item.label}</p>
                <p className="text-xs text-ink-subtle">
                  {item.cadence} · {categoryLabel(item.category)} · next {formatDay(item.nextDate)} · seen {item.occurrences}×
                </p>
              </div>
              <span className={`shrink-0 font-medium tabular-nums ${item.direction === 'income' ? 'text-gain' : 'text-ink'}`}>
                {item.direction === 'income' ? '+' : '−'}{formatCurrency(item.typicalAmount)}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-ink-muted">Nothing recurring yet. Payments need to repeat a few times on a schedule to show up here.</p>
      )}
    </Section>
  );
}

function BudgetsSection({ budgets, onSave, onRemove }) {
  const [category, setCategory] = useState('');
  const [limit, setLimit] = useState('');
  const [error, setError] = useState('');
  const used = new Set(budgets.map((budget) => budget.category));
  const available = EXPENSE_CATEGORIES.filter((item) => !used.has(item.value));

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    try {
      await onSave(category || available[0]?.value, limit);
      setLimit('');
      setCategory('');
    } catch (saveError) {
      setError(saveError.message);
    }
  };

  return (
    <Section icon={Target} title="Monthly budgets" subtitle="Projections add recurring payments still due this month to your everyday pace.">
      {budgets.length ? (
        <ul className="mb-5 space-y-4">
          {budgets.map((budget) => {
            const share = Math.min(1, budget.limit > 0 ? budget.spent / budget.limit : 0);
            const projectedShare = Math.min(1, budget.limit > 0 ? budget.projected / budget.limit : 0);
            const barColor = budget.status === 'over' ? 'bg-loss' : budget.status === 'at_risk' ? 'bg-warn' : 'bg-gain';
            return (
              <li key={budget.category}>
                <div className="mb-1.5 flex items-center justify-between gap-2 text-sm">
                  <span className="flex items-center gap-2 font-medium text-ink">
                    {categoryLabel(budget.category)} <StatusPill status={budget.status} />
                  </span>
                  <span className="flex items-center gap-2 tabular-nums text-ink-muted">
                    {formatCurrency(budget.spent)} / {formatCurrency(budget.limit)}
                    <button
                      onClick={() => onRemove(budget.category)}
                      className="rounded p-1 text-ink-subtle hover:bg-raised hover:text-loss"
                      aria-label={`Remove ${categoryLabel(budget.category)} budget`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </span>
                </div>
                <div className="relative h-2 overflow-hidden rounded-full bg-raised" title={`Projected ${formatCurrency(budget.projected)}`}>
                  <div className="absolute inset-y-0 left-0 rounded-full bg-line-strong" style={{ width: `${projectedShare * 100}%` }} />
                  <div className={`absolute inset-y-0 left-0 rounded-full ${barColor}`} style={{ width: `${share * 100}%` }} />
                </div>
                <p className="mt-1 text-xs text-ink-subtle">
                  Projected {formatCurrency(budget.projected)} by month end
                  {budget.dueRecurring ? ` (incl. ${formatCurrency(budget.dueRecurring)} recurring still due)` : ''}
                  {budget.status !== 'over' ? ` · ${formatCurrency(budget.dailyAllowance)} a day left to spend` : ''}
                </p>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mb-4 text-sm text-ink-muted">No budgets yet. Set a monthly limit for a category to track it against your pace.</p>
      )}

      {available.length ? (
        <form onSubmit={submit} className="flex flex-wrap items-center gap-2">
          <select value={category || available[0].value} onChange={(event) => setCategory(event.target.value)} className={inputClass} aria-label="Budget category">
            {available.map((item) => (
              <option key={item.value} value={item.value}>{item.label}</option>
            ))}
          </select>
          <input
            type="number"
            inputMode="decimal"
            min="1"
            step="1"
            required
            value={limit}
            onChange={(event) => setLimit(event.target.value)}
            placeholder="Monthly limit (₹)"
            className={`${inputClass} w-44 tabular-nums`}
            aria-label="Monthly limit"
          />
          <button type="submit" className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-accent-ink hover:bg-accent-hover">
            <Plus className="h-4 w-4" /> Add budget
          </button>
          {error ? <span className="text-sm text-loss">{error}</span> : null}
        </form>
      ) : null}
    </Section>
  );
}

function GoalCard({ goal, onUpdate, onRemove }) {
  const [saved, setSaved] = useState(String(goal.savedAmount));
  const dirty = Number(saved) !== goal.savedAmount;

  let summary;
  if (goal.status === 'reached') summary = 'Goal reached.';
  else if (goal.status === 'missed') summary = `The target date has passed with ${formatCurrency(goal.remaining)} to go.`;
  else if (goal.requiredPerMonth === null) {
    summary = goal.projectedDate
      ? `At your usual surplus of ${formatCurrency(goal.monthlyCapacity)} a month, you would get there around ${formatDay(goal.projectedDate)}.`
      : 'Add a target date, or build a monthly surplus, to see when you can reach it.';
  } else if (goal.status === 'on_track') {
    summary = `Needs ${formatCurrency(goal.requiredPerMonth)} a month, ${Math.round(goal.capacityShare * 100)}% of what you usually keep.`;
  } else if (goal.status === 'stretch') {
    summary = `Needs ${formatCurrency(goal.requiredPerMonth)} a month but you usually keep ${formatCurrency(goal.monthlyCapacity)}: ${formatCurrency(goal.shortfallPerMonth)} short each month.`;
  } else {
    summary = `Needs ${formatCurrency(goal.requiredPerMonth)} a month, and recent months show no surplus.`;
  }

  return (
    <li className="rounded-lg border border-line p-4">
      <div className="mb-2 flex items-start justify-between gap-2">
        <div>
          <p className="flex items-center gap-2 font-medium text-ink">
            {goal.name} <StatusPill status={goal.status} />
          </p>
          <p className="text-xs text-ink-subtle">
            {formatCurrency(goal.savedAmount)} of {formatCurrency(goal.targetAmount)}
            {goal.targetDate ? ` · by ${formatDay(goal.targetDate)}` : ''}
          </p>
        </div>
        <button onClick={() => onRemove(goal.id)} className="rounded p-1 text-ink-subtle hover:bg-raised hover:text-loss" aria-label={`Remove goal ${goal.name}`}>
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
      <div className="mb-2 h-2 overflow-hidden rounded-full bg-raised">
        <div className="h-2 rounded-full bg-accent" style={{ width: `${Math.min(100, goal.progress * 100)}%` }} />
      </div>
      <p className="text-sm text-ink-muted">{summary}</p>
      <form
        className="mt-3 flex items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          onUpdate(goal.id, { savedAmount: Number(saved) || 0 });
        }}
      >
        <label className="text-xs text-ink-subtle" htmlFor={`saved-${goal.id}`}>Saved so far</label>
        <input id={`saved-${goal.id}`} type="number" min="0" value={saved} onChange={(event) => setSaved(event.target.value)} className={`${inputClass} w-32 py-1.5 tabular-nums`} />
        {dirty ? <button type="submit" className="text-sm font-medium text-accent hover:text-accent-hover">Update</button> : null}
      </form>
    </li>
  );
}

function GoalsSection({ goals, monthlyCapacity, onAdd, onUpdate, onRemove }) {
  const [form, setForm] = useState({ name: '', targetAmount: '', targetDate: '' });
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    try {
      await onAdd({
        name: form.name,
        targetAmount: Number(form.targetAmount),
        ...(form.targetDate ? { targetDate: form.targetDate } : {}),
      });
      setForm({ name: '', targetAmount: '', targetDate: '' });
      setOpen(false);
    } catch (saveError) {
      setError(saveError.message);
    }
  };

  return (
    <Section
      icon={CalendarClock}
      title="Savings goals"
      subtitle={`Checked against what you usually keep each month: ${formatCurrency(monthlyCapacity)}.`}
      action={
        !open ? (
          <button onClick={() => setOpen(true)} className="inline-flex shrink-0 items-center gap-1.5 text-sm font-medium text-accent hover:text-accent-hover">
            <Plus className="h-4 w-4" /> New goal
          </button>
        ) : null
      }
    >
      {open ? (
        <form onSubmit={submit} className="mb-4 grid gap-2 rounded-lg border border-line p-3">
          <input required maxLength={60} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="What are you saving for?" className={inputClass} aria-label="Goal name" />
          <div className="grid grid-cols-2 gap-2">
            <input required type="number" min="1" value={form.targetAmount} onChange={(event) => setForm({ ...form, targetAmount: event.target.value })} placeholder="Target (₹)" className={`${inputClass} tabular-nums`} aria-label="Target amount" />
            <input type="date" value={form.targetDate} onChange={(event) => setForm({ ...form, targetDate: event.target.value })} className={inputClass} aria-label="Target date (optional)" />
          </div>
          <div className="flex gap-2">
            <button type="submit" className="rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-accent-ink hover:bg-accent-hover">Add</button>
            <button type="button" onClick={() => setOpen(false)} className="rounded-lg border border-line-strong px-3 py-2 text-sm text-ink hover:bg-raised">Cancel</button>
          </div>
          {error ? <p className="text-sm text-loss">{error}</p> : null}
        </form>
      ) : null}

      {goals.length ? (
        <ul className="space-y-3">
          {goals.map((goal) => (
            <GoalCard key={`${goal.id}-${goal.savedAmount}`} goal={goal} onUpdate={onUpdate} onRemove={onRemove} />
          ))}
        </ul>
      ) : !open ? (
        <p className="text-sm text-ink-muted">No goals yet. Add one to see whether your usual surplus gets you there in time.</p>
      ) : null}
    </Section>
  );
}

export default function Planning({ analysis, plansError, onSaveBudget, onRemoveBudget, onAddGoal, onUpdateGoal, onRemoveGoal }) {
  if (!analysis.snapshot.has_data) {
    return (
      <div className="min-h-screen bg-canvas text-ink">
        <main className="mx-auto max-w-6xl px-4 py-8">
          <h1 className="text-3xl font-semibold tracking-tight">Plan</h1>
          <div className="mt-6 rounded-xl border border-dashed border-line-strong bg-surface p-10 text-center text-ink-muted">
            Log some transactions (or load sample data from the dashboard) to see forecasts, recurring payments and budgets.
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <main className="mx-auto max-w-6xl px-4 py-8">
        <header className="mb-6">
          <h1 className="text-3xl font-semibold tracking-tight">Plan</h1>
          <p className="mt-1 text-sm text-ink-muted">Everything here is calculated from your transactions. No AI estimates.</p>
          {plansError ? <p className="mt-3 rounded-lg border border-warn/30 bg-warn/10 px-3 py-2 text-sm text-warn">{plansError}</p> : null}
        </header>
        <div className="grid gap-6 lg:grid-cols-5">
          <div className="space-y-6 lg:col-span-3">
            <ForecastSection forecast={analysis.forecast} />
            <BudgetsSection budgets={analysis.budgets} onSave={onSaveBudget} onRemove={onRemoveBudget} />
          </div>
          <div className="space-y-6 lg:col-span-2">
            <RecurringSection recurring={analysis.recurring} summary={analysis.recurringSummary} />
            <GoalsSection goals={analysis.goals} monthlyCapacity={analysis.monthlyCapacity} onAdd={onAddGoal} onUpdate={onUpdateGoal} onRemove={onRemoveGoal} />
          </div>
        </div>
      </main>
    </div>
  );
}
