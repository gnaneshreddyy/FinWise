// End-to-end check against the REAL MongoDB and model, without the browser.
//
//   npm run e2e
//
// Creates a throwaway user id (no Firebase account is created), loads sample
// data, and runs every server feature the app uses: transactions, budgets and
// goals, the chat agent with history, memory and finance-guide search,
// insights, quick-add extraction, the weekly digest, rate limiting and the auth
// guard. Everything it wrote is deleted at the end, even if a step fails.
// Uses roughly 40-50k model tokens.
import path from 'node:path';
import process from 'node:process';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
dotenv.config({ path: path.join(root, '.env'), quiet: true });
process.env.LLM_MAX_RETRY_WAIT_MS ||= '90000';

const { getDb, closeMongo } = await import('../api/_lib/mongo.js');
const { createTransactions, listTransactions } = await import('../api/_lib/transactionStore.js');
const { upsertBudget, createGoal } = await import('../api/_lib/planStore.js');
const { answerChat } = await import('../api/_lib/chatService.js');
const { getConversationWithMessages } = await import('../api/_lib/conversationStore.js');
const { getMemory } = await import('../api/_lib/memoryStore.js');
const { generateInsights } = await import('../api/_lib/insightsService.js');
const { getOrCreateDigest } = await import('../api/_lib/digestService.js');
const { listDigests, markDigestRead } = await import('../api/_lib/digestStore.js');
const { enforceRateLimit } = await import('../api/_lib/rateLimit.js');
const { completeChat } = await import('../api/_lib/llm.js');
const { nowInTimeZone } = await import('../api/_lib/userData.js');
const { generateSampleTransactions } = await import('../core/finance/sampleData.js');
const { transactionCreateSchema } = await import('../core/schemas.js');
const { buildCaptureMessages, parseCaptureCompletion } = await import('../core/ai/captureExtraction.js');
const { buildCategoryModel } = await import('../core/capture/categorize.js');
const { toDateKey } = await import('../core/finance/dates.js');
const { default: chatHandler } = await import('../api/chat.js');

const uid = `e2e-${randomUUID()}`;
const now = nowInTimeZone('Asia/Kolkata');
const results = [];
const check = (name, passed, detail = '') => {
  results.push({ name, passed });
  console.log(`${passed ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};
const step = async (name, fn) => {
  try {
    await fn();
  } catch (error) {
    check(name, false, error.message);
  }
};

async function cleanup() {
  const db = await getDb();
  const collections = ['transactions', 'budgets', 'goals', 'conversations', 'messages', 'digests'];
  const counts = await Promise.all(collections.map((name) => db.collection(name).deleteMany({ uid }).then((r) => r.deletedCount)));
  await db.collection('user_memory').deleteOne({ _id: uid });
  await db.collection('rate_limits').deleteMany({ _id: { $regex: `^${uid}:` } });
  return counts.reduce((sum, count) => sum + count, 0);
}

console.log(`Throwaway user: ${uid}\n`);
try {
  await step('database reachable', async () => {
    const db = await getDb();
    check('database reachable', Boolean(await db.command({ ping: 1 })));
  });

  await step('sample transactions saved and read back', async () => {
    const rows = generateSampleTransactions({ now }).map((row) => ({
      date: row.rawDate.slice(0, 10),
      time: row.rawDate.slice(11, 16),
      amount: row.amount,
      category: row.category,
      description: row.description,
      source: 'sample',
    }));
    const { transactions } = transactionCreateSchema.parse({ transactions: rows });
    await createTransactions(uid, transactions);
    const stored = await listTransactions(uid);
    check('sample transactions saved and read back', stored.length === rows.length, `${stored.length} rows`);
  });

  await step('budget and goal saved', async () => {
    await upsertBudget(uid, { category: 'food', monthlyLimit: 5000 });
    await createGoal(uid, { name: 'Goa trip', targetAmount: 30000, savedAmount: 8000, targetDate: '2027-01-31' });
    check('budget and goal saved', true);
  });

  let conversationId = null;
  await step('agent answers with tools and a verified figure', async () => {
    const turn = await answerChat({ uid, message: 'How much did I spend on food last month?', now });
    conversationId = turn.conversation.id;
    check('agent answers with tools and a verified figure', turn.grounding.status === 'verified' && turn.toolCalls.length > 0, `${turn.toolCalls.map((c) => c.name).join(', ')}; ${turn.grounding.checked} figures`);
    console.log(`      "${turn.reply.slice(0, 160).replace(/\n/g, ' ')}…"`);
  });

  await step('follow-up uses conversation history', async () => {
    const turn = await answerChat({ uid, message: 'And how does that compare with the month before?', conversationId, now });
    check('follow-up uses conversation history', turn.conversation.id === conversationId && turn.grounding.status !== 'unverified', `${turn.toolCalls.map((c) => c.name).join(', ')}; grounding ${turn.grounding.status}`);
  });

  await step('finance guide answer is grounded', async () => {
    const turn = await answerChat({ uid, message: 'What is the yearly limit for PPF deposits?', conversationId, now });
    const usedGuides = turn.toolCalls.some((call) => call.name === 'search_finance_guides');
    check('finance guide answer is grounded', usedGuides && turn.grounding.status !== 'unverified' && /1,50,000|1\.5 ?(l|lakh)/i.test(turn.reply), `grounding ${turn.grounding.status}`);
  });

  await step('memory remembers a stated goal', async () => {
    await answerChat({ uid, message: "I'm saving up for a ₹60,000 laptop by March.", conversationId, now });
    const facts = await getMemory(uid);
    check('memory remembers a stated goal', facts.some((fact) => /laptop/i.test(fact.text)), facts.map((fact) => fact.text).join(' | ') || 'no facts');
  });

  await step('conversation stored with tool trace and grounding', async () => {
    const { messages } = await getConversationWithMessages(uid, conversationId);
    const assistant = messages.filter((message) => message.role === 'assistant');
    check('conversation stored with tool trace and grounding', messages.length === 8 && assistant.every((message) => message.grounding?.status), `${messages.length} messages`);
  });

  await step('insights with grounded takeaways', async () => {
    const insights = await generateInsights({ uid, now });
    check('insights with grounded takeaways', insights.enoughData && insights.charts.length === 4 && insights.insights.length >= 2, `source ${insights.source}, dropped ${insights.dropped ?? 0}`);
  });

  await step('quick-add LLM fallback extracts a messy note', async () => {
    const pieces = ['coffee with priya, she paid half of 640'];
    const { content } = await completeChat({ messages: buildCaptureMessages({ pieces, today: toDateKey(now) }), json: true, temperature: 0, maxTokens: 500 });
    const drafts = parseCaptureCompletion(content, { now, model: buildCategoryModel(await listTransactions(uid)) });
    check('quick-add LLM fallback extracts a messy note', drafts.length === 1 && Math.abs(drafts[0].amount) === 320, JSON.stringify(drafts.map((d) => [d.amount, d.description, d.category])));
  });

  await step('weekly digest built, cached and marked read', async () => {
    const first = await getOrCreateDigest({ uid, now });
    const started = Date.now();
    const second = await getOrCreateDigest({ uid, now });
    const cachedMs = Date.now() - started;
    await markDigestRead(uid, first.weekStart);
    const history = await listDigests(uid);
    check(
      'weekly digest built, cached and marked read',
      first.facts.has_activity && second.summary === first.summary && history.length === 1 && history[0].readAt,
      `${first.facts.week.label}: spent ${first.facts.spent}, recap ${first.summarySource}${first.grounding ? ` (${first.grounding.status})` : ''}, cached call ${cachedMs}ms`
    );
    console.log(`      "${first.summary.slice(0, 200)}"`);
  });

  await step('rate limit blocks the request over the limit', async () => {
    const limits = { bucket: 'e2e', perMinute: 2, perDay: 10 };
    await enforceRateLimit(uid, limits);
    await enforceRateLimit(uid, limits);
    let status = null;
    try {
      await enforceRateLimit(uid, limits);
    } catch (error) {
      status = error.status;
    }
    check('rate limit blocks the request over the limit', status === 429);
  });

  await step('API rejects missing and forged tokens', async () => {
    const call = (headers) =>
      new Promise((resolve) => {
        const res = { setHeader() {}, status(code) { this.code = code; return this; }, json() { resolve(this.code); return this; } };
        chatHandler({ method: 'POST', url: '/api/chat', headers, body: { message: 'hi' } }, res);
      });
    const missing = await call({});
    const forged = await call({ authorization: 'Bearer forged.token.value' });
    check('API rejects missing and forged tokens', missing === 401 && forged === 401, `${missing}, ${forged}`);
  });
} finally {
  const removed = await cleanup().catch((error) => `cleanup failed: ${error.message}`);
  console.log(`\nCleaned up ${removed} documents for ${uid}.`);
  await closeMongo();
}

const failed = results.filter((result) => !result.passed);
console.log(`\n${results.length - failed.length}/${results.length} checks passed.`);
process.exit(failed.length ? 1 : 0);
