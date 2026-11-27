import { createHandler } from './_lib/http.js';
import { completeChat } from './_lib/llm.js';
import { loadUserFinancialData, requestNow } from './_lib/userData.js';
import { aggregateExpenses } from '../core/finance/snapshot.js';
import { analyzeFinances, summarizeForModel } from '../core/finance/engine.js';
import {
  MIN_EXPENSES_FOR_INSIGHTS,
  buildFallbackInsights,
  buildInsightCharts,
  buildInsightsMessages,
  parseInsightsCompletion,
} from '../core/ai/insights.js';
import { checkGrounding } from '../core/ai/grounding.js';
import { insightsRequestSchema } from '../core/schemas.js';

export default createHandler({
  schema: insightsRequestSchema,
  rateLimit: { bucket: 'insights', perMinute: 4, perDay: 40 },
  async handle({ user, req }) {
    const now = requestNow(req);
    const { profile, transactions, budgets, goals } = await loadUserFinancialData(user.uid, { now });
    if (aggregateExpenses(transactions).count < MIN_EXPENSES_FOR_INSIGHTS) {
      return { enoughData: false, insights: [], charts: [], source: 'none' };
    }

    const analysis = analyzeFinances(transactions, { now, profile, budgets, goals });
    const snapshot = { ...analysis.snapshot, engine: summarizeForModel(analysis) };
    const charts = buildInsightCharts(transactions);

    let insights = null;
    let dropped = 0;
    try {
      const { content } = await completeChat({ messages: buildInsightsMessages(snapshot), json: true });
      const parsed = parseInsightsCompletion(content);
      if (parsed) {
        // Keep only takeaways whose every figure appears in the snapshot.
        insights = parsed.filter((insight) => checkGrounding(insight, [snapshot]).status !== 'unverified');
        dropped = parsed.length - insights.length;
        if (insights.length < 2) insights = null;
      }
    } catch (error) {
      console.warn('Insights completion failed, using computed takeaways:', error.message);
    }

    return insights
      ? { enoughData: true, insights, charts, source: 'ai', dropped }
      : { enoughData: true, insights: buildFallbackInsights(snapshot), charts, source: 'computed' };
  },
});
