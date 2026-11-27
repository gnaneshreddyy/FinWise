import { buildFinancialSnapshot } from './snapshot.js';
import { detectRecurring, summarizeRecurring } from './recurring.js';
import { detectAnomalies } from './anomalies.js';
import { forecastCashflow } from './forecast.js';
import { evaluateBudgets, evaluateGoal } from './planning.js';
import { round2 } from './stats.js';

// One entry point that runs the whole engine. The browser uses it for the
// planning screens and the server uses it to brief the AI, so both always see
// identical numbers.
export function analyzeFinances(transactions = [], { now = new Date(), profile = null, budgets = [], goals = [] } = {}) {
  const snapshot = buildFinancialSnapshot(transactions, { now, profile });
  const recurring = detectRecurring(transactions, { now });
  const anomalies = detectAnomalies(transactions, { now, recurring });
  // A rolling 30 days stays useful late in the month, when month end is only days away.
  const forecast = forecastCashflow(transactions, { now, recurring, horizon: 'days', days: 30 });
  const budgetStatus = evaluateBudgets(budgets, transactions, { now, recurring });

  // Prefer recent full months for saving capacity; fall back to recurring income
  // minus committed spending and the everyday rate when history is short.
  const trailing = snapshot.trailing_average;
  const recurringSummary = summarizeRecurring(recurring);
  const monthlyCapacity = trailing.months_used.length
    ? trailing.monthly_income - trailing.monthly_expenses
    : recurringSummary.monthlyIncome - recurringSummary.monthlyCommitted - forecast.assumptions.everydaySpendPerDay * 30.44;
  const goalStatus = goals.map((goal) => evaluateGoal(goal, { now, monthlyCapacity }));

  return {
    snapshot,
    recurring,
    recurringSummary,
    anomalies,
    forecast,
    budgets: budgetStatus,
    goals: goalStatus,
    monthlyCapacity: round2(monthlyCapacity),
    alerts: buildAlerts({ anomalies, forecast, budgets: budgetStatus, goals: goalStatus }),
  };
}

// Ranked, structured alerts. Wording lives in the UI; numbers come from here.
export function buildAlerts({ anomalies, forecast, budgets, goals }) {
  const alerts = [];
  if (forecast.firstNegativeDate) {
    alerts.push({ kind: 'cash_shortfall', severity: 3, date: forecast.firstNegativeDate, lowest: forecast.lowest });
  }
  budgets
    .filter((budget) => budget.status !== 'on_track')
    .forEach((budget) => alerts.push({ kind: `budget_${budget.status}`, severity: budget.status === 'over' ? 3 : 2, budget }));
  anomalies.slice(0, 3).forEach((anomaly) => alerts.push({ kind: anomaly.type, severity: anomaly.score > 8 ? 2 : 1, anomaly }));
  goals
    .filter((goal) => goal.status === 'stretch' || goal.status === 'no_capacity')
    .forEach((goal) => alerts.push({ kind: 'goal_off_track', severity: 1, goal }));
  return alerts.sort((a, b) => b.severity - a.severity);
}

// Compact, model-friendly digest of the engine output for the AI prompts.
export function summarizeForModel(analysis) {
  const { recurring, recurringSummary, anomalies, forecast, budgets, goals, monthlyCapacity } = analysis;
  return {
    recurring_payments: recurring
      .filter((item) => item.active)
      .slice(0, 12)
      .map(({ label, category, direction, cadence, typicalAmount, nextDate }) => ({ label, category, direction, cadence, amount: typicalAmount, next_date: nextDate })),
    recurring_totals_per_month: {
      income: recurringSummary.monthlyIncome,
      committed_spending: recurringSummary.monthlyCommitted,
      subscriptions_and_bills: recurringSummary.monthlySubscriptions,
    },
    usual_monthly_surplus: monthlyCapacity,
    next_30_days_forecast: {
      end_date: forecast.endDate,
      balance_now: forecast.startingBalance,
      projected_balance: forecast.endingBalance,
      lowest_balance: forecast.lowest.balance,
      lowest_on: forecast.lowest.date,
      goes_negative_on: forecast.firstNegativeDate,
      everyday_spend_per_day: forecast.assumptions.everydaySpendPerDay,
      upcoming_committed: forecast.assumptions.upcomingCommitted,
      upcoming_income: forecast.assumptions.upcomingIncome,
    },
    unusual_spending: anomalies.slice(0, 5).map((anomaly) =>
      anomaly.type === 'category_pace'
        ? { kind: 'category_running_high', category: anomaly.category, so_far_this_month: anomaly.amount, usual_by_this_day: anomaly.usual }
        : {
            kind: 'large_payment', category: anomaly.category, description: anomaly.description, date: anomaly.date, amount: anomaly.amount,
            compared_with: anomaly.comparedWith, usual_amount: anomaly.usual, usual_high_end: anomaly.highEnd,
          }
    ),
    budgets: budgets.map(({ category, limit, spent, remaining, projected, dailyAllowance, status }) => ({
      category, limit, spent, remaining, projected_month_end: projected, daily_allowance: dailyAllowance, status,
    })),
    goals: goals.map(({ name, targetAmount, savedAmount, targetDate, requiredPerMonth, shortfallPerMonth, projectedDate, status }) => ({
      name, target: targetAmount, saved: savedAmount, target_date: targetDate, required_per_month: requiredPerMonth,
      shortfall_per_month: shortfallPerMonth, projected_completion: projectedDate, status,
    })),
  };
}
