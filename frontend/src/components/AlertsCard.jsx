import React from 'react';
import { AlertTriangle, ArrowRight } from 'lucide-react';
import { describeAlert } from '../services/alerts';

const TONE = {
  loss: 'border-loss/30 bg-loss/5',
  warn: 'border-warn/30 bg-warn/5',
};

// Dashboard "heads up" strip: the top engine alerts, worded from computed numbers.
export default function AlertsCard({ alerts = [], onOpenPlan }) {
  const items = alerts.map((alert) => describeAlert(alert)).filter(Boolean).slice(0, 3);
  if (!items.length) return null;

  return (
    <section className="mb-6 rounded-xl border border-line bg-surface p-5">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="flex items-center gap-2 font-semibold text-ink">
          <AlertTriangle className="h-4 w-4 text-warn" /> Heads up
        </h2>
        <button onClick={onOpenPlan} className="inline-flex items-center gap-1 text-sm font-medium text-accent hover:text-accent-hover">
          Open plan <ArrowRight className="h-4 w-4" />
        </button>
      </div>
      <ul className="grid gap-3 md:grid-cols-3">
        {items.map((item) => (
          <li key={item.title} className={`rounded-lg border p-3 ${TONE[item.tone] || TONE.warn}`}>
            <p className={`text-sm font-medium ${item.tone === 'loss' ? 'text-loss' : 'text-warn'}`}>{item.title}</p>
            <p className="mt-1 text-sm text-ink-muted">{item.body}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
