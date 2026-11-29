import { createHandler } from './_lib/http.js';
import { requestNow } from './_lib/userData.js';
import { generateInsights } from './_lib/insightsService.js';
import { insightsRequestSchema } from '../core/schemas.js';

export default createHandler({
  schema: insightsRequestSchema,
  rateLimit: { bucket: 'insights', perMinute: 4, perDay: 40 },
  handle({ user, req }) {
    return generateInsights({ uid: user.uid, now: requestNow(req) });
  },
});
