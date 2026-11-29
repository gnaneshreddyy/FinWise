import { createHandler } from './_lib/http.js';
import { requestNow } from './_lib/userData.js';
import { answerChat } from './_lib/chatService.js';
import { chatRequestSchema } from '../core/schemas.js';

export default createHandler({
  schema: chatRequestSchema,
  rateLimit: { bucket: 'chat', perMinute: 8, perDay: 150 },
  handle({ user, body, req }) {
    return answerChat({ uid: user.uid, message: body.message, conversationId: body.conversationId, now: requestNow(req) });
  },
});
