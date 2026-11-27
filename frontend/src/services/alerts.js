import { formatCurrency } from './financeSummary';
import { categoryLabel } from '../config/categories';

const DAY = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' });
export const formatDay = (dateKey) => DAY.format(new Date(`${dateKey}T00:00:00`));

// Wording for the engine's structured alerts. Every number shown comes from the engine.
export function describeAlert(alert) {
  switch (alert.kind) {
    case 'cash_shortfall':
      return {
        tone: 'loss',
        title: `You could run short around ${formatDay(alert.date)}`,
        body: `At your usual pace the balance dips to ${formatCurrency(alert.lowest.balance)} by ${formatDay(alert.lowest.date)}, before upcoming income lands.`,
      };
    case 'budget_over':
      return {
        tone: 'loss',
        title: `${categoryLabel(alert.budget.category)} budget is used up`,
        body: `${formatCurrency(alert.budget.spent)} spent of ${formatCurrency(alert.budget.limit)} this month.`,
      };
    case 'budget_at_risk':
      return {
        tone: 'warn',
        title: `${categoryLabel(alert.budget.category)} is on pace to pass its budget`,
        body: `Projected ${formatCurrency(alert.budget.projected)} against ${formatCurrency(alert.budget.limit)}. Keep to ${formatCurrency(alert.budget.dailyAllowance)} a day to stay within it.`,
      };
    case 'category_pace':
      return {
        tone: 'warn',
        title: `${categoryLabel(alert.anomaly.category)} is running high`,
        body: `${formatCurrency(alert.anomaly.amount)} so far this month, against a usual ${formatCurrency(alert.anomaly.usual)} by day ${alert.anomaly.throughDay}.`,
      };
    case 'large_transaction': {
      const { anomaly } = alert;
      // Category medians are dominated by small payments (₹40 chai), so compare
      // with the category's usual high end rather than quoting a huge multiple.
      const comparison =
        anomaly.comparedWith === 'merchant'
          ? `about ${Math.round(anomaly.ratio)}× what you usually pay there (${formatCurrency(anomaly.usual)}).`
          : `Your larger ${categoryLabel(anomaly.category).toLowerCase()} payments usually top out around ${formatCurrency(anomaly.highEnd)}.`;
      return {
        tone: 'warn',
        title: `Unusually large: ${anomaly.description || categoryLabel(anomaly.category)}`,
        body: `${formatCurrency(anomaly.amount)} on ${formatDay(anomaly.date)}${anomaly.comparedWith === 'merchant' ? ', ' : '. '}${comparison}`,
      };
    }
    case 'goal_off_track':
      return {
        tone: 'warn',
        title: `${alert.goal.name} needs more than you usually save`,
        body:
          alert.goal.status === 'no_capacity'
            ? 'Recent months show no surplus to put towards it.'
            : `It needs ${formatCurrency(alert.goal.requiredPerMonth)} a month; you usually keep ${formatCurrency(alert.goal.monthlyCapacity)}.`,
      };
    default:
      return null;
  }
}
