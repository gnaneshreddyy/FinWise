import { createHandler } from './_lib/http.js';
import { completeChat } from './_lib/llm.js';
import { loadUserFinancialData, requestNow } from './_lib/userData.js';
import { appendExchange, deleteConversation, getOrCreateConversation, loadRecentTurns, searchPastMessages } from './_lib/conversationStore.js';
import { getMemory, rememberFacts } from './_lib/memoryStore.js';
import { createToolContext } from '../core/ai/tools.js';
import { runAgent } from '../core/ai/agent.js';
import { buildMemoryExtractionMessages, parseMemoryCompletion } from '../core/ai/memory.js';
import { chatRequestSchema } from '../core/schemas.js';

// Memory extraction must never break a chat reply, so failures resolve to no new facts.
async function extractFacts(existingFacts, message) {
  try {
    const { content } = await completeChat({
      messages: buildMemoryExtractionMessages({ existingFacts, message }),
      json: true,
      temperature: 0,
      maxTokens: 200,
    });
    return parseMemoryCompletion(content);
  } catch (error) {
    console.warn('Memory extraction failed:', error.message);
    return [];
  }
}

export default createHandler({
  schema: chatRequestSchema,
  rateLimit: { bucket: 'chat', perMinute: 8, perDay: 150 },
  async handle({ user, body, req }) {
    const { message } = body;
    const now = requestNow(req);
    const [{ conversation, isNew }, memory, { profile, transactions, budgets, goals }] = await Promise.all([
      getOrCreateConversation(user.uid, body.conversationId, message),
      getMemory(user.uid),
      loadUserFinancialData(user.uid, { now }),
    ]);
    const history = isNew ? [] : await loadRecentTurns(user.uid, conversation.id);
    const context = createToolContext({
      transactions,
      budgets,
      goals,
      profile,
      now,
      // Earlier chats are searchable; the current one is already in `history`.
      searchConversations: (query) => searchPastMessages(user.uid, query, { excludeConversationId: conversation.id }),
    });
    // The agent looks figures up through tools; every amount it quotes is then
    // checked against those tool results (core/ai/grounding.js).
    const complete = (options) => completeChat({ ...options, temperature: 0.2, maxTokens: 700 });

    let result;
    let newFacts;
    try {
      [result, newFacts] = await Promise.all([
        runAgent({ complete, context, message, history, memory }),
        extractFacts(memory, message),
      ]);
    } catch (error) {
      // Don't leave an empty thread behind when the very first reply fails.
      if (isNew) await deleteConversation(user.uid, conversation.id).catch(() => {});
      throw error;
    }

    const reply = result.reply || "I couldn't come up with an answer. Try rephrasing the question.";
    const { toolCalls, grounding } = result;
    console.info(
      JSON.stringify({
        event: 'agent',
        steps: result.steps,
        tools: toolCalls.map((call) => call.name),
        grounding: grounding.status,
        repaired: result.repaired,
        tokens: result.usage?.total_tokens,
      })
    );

    const [, remembered] = await Promise.all([
      appendExchange(user.uid, conversation.id, { userMessage: message, reply, model: result.model, usage: result.usage, toolCalls, grounding }),
      rememberFacts(user.uid, newFacts, { conversationId: conversation.id }),
    ]);

    return {
      reply,
      conversation: { id: conversation.id, title: conversation.title },
      remembered,
      toolCalls,
      grounding,
    };
  },
});
