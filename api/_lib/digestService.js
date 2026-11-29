import { completeChat } from './llm.js';
import { loadUserFinancialData } from './userData.js';
import { findDigest, saveDigest } from './digestStore.js';
import { buildWeeklyDigest, computedDigestSummary, lastCompleteWeek } from '../../core/finance/digest.js';
import { buildDigestMessages, parseDigestCompletion } from '../../core/ai/digest.js';

// Builds the digest for the most recent complete week.
//
// Facts are recomputed on every request (one read, no model call), so entries
// logged late for last week are never missed. The written recap is stored and
// only regenerated when the week's own numbers change, which the fingerprint
// detects. `withAi: false` (the weekly cron) stores a computed summary without
// spending model tokens; the AI recap is added when the user opens it.
const fingerprintOf = (facts) => `${facts.transaction_count}|${facts.spent}|${facts.earned}`;

export async function getOrCreateDigest({ uid, now, withAi = true }) {
  const week = lastCompleteWeek(now);
  // Four months covers the eight comparison weeks plus recurring-payment detection.
  const [existing, { transactions, budgets, goals, profile }] = await Promise.all([
    findDigest(uid, week.start),
    loadUserFinancialData(uid, { now, months: 4 }),
  ]);
  const facts = buildWeeklyDigest(transactions, { now, budgets, goals, profile, week });
  const fingerprint = fingerprintOf(facts);

  const recapIsCurrent = existing?.fingerprint === fingerprint && (existing.summarySource === 'ai' || !withAi || !facts.has_activity);
  if (recapIsCurrent) return { ...existing, facts }; // fresh "coming up" and forecast, same recap

  let summary = computedDigestSummary(facts);
  let summarySource = 'computed';
  let grounding = null;
  if (withAi && facts.has_activity) {
    try {
      const { content } = await completeChat({ messages: buildDigestMessages(facts), json: true, temperature: 0.3, maxTokens: 300 });
      const recap = parseDigestCompletion(content, facts);
      if (recap) {
        summary = recap.summary;
        summarySource = 'ai';
        grounding = recap.grounding;
      }
    } catch (error) {
      console.warn('Digest recap failed, keeping the computed summary:', error.message);
    }
  }

  return saveDigest(uid, {
    weekStart: week.start,
    weekEnd: week.end,
    fingerprint,
    facts,
    summary,
    summarySource,
    grounding,
    readAt: existing?.readAt ?? null,
  });
}
