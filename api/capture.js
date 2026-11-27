import { z } from 'zod';
import { createHandler } from './_lib/http.js';
import { completeChat } from './_lib/llm.js';
import { requestNow } from './_lib/userData.js';
import { listTransactions } from './_lib/transactionStore.js';
import { buildCategoryModel } from '../core/capture/categorize.js';
import { buildCaptureMessages, parseCaptureCompletion } from '../core/ai/captureExtraction.js';
import { toDateKey } from '../core/finance/dates.js';

// POST /api/capture { pieces: string[] }
// The browser parses quick-add text itself; only the pieces it could not read
// come here for LLM extraction. Nothing is saved: drafts go back for review.
const captureSchema = z.object({ pieces: z.array(z.string().trim().min(1).max(300)).min(1).max(10) });

export default createHandler({
  schema: captureSchema,
  rateLimit: { bucket: 'capture', perMinute: 6, perDay: 100 },
  async handle({ user, body, req }) {
    const now = requestNow(req);
    const [history, completion] = await Promise.all([
      listTransactions(user.uid),
      completeChat({ messages: buildCaptureMessages({ pieces: body.pieces, today: toDateKey(now) }), json: true, temperature: 0, maxTokens: 500 }),
    ]);
    const drafts = parseCaptureCompletion(completion.content, { now, model: buildCategoryModel(history) });
    return { drafts };
  },
});
