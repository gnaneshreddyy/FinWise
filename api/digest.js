import { createHandler, routeByMethod } from './_lib/http.js';
import { requestNow } from './_lib/userData.js';
import { getOrCreateDigest } from './_lib/digestService.js';
import { listDigests, markDigestRead } from './_lib/digestStore.js';
import { digestActionSchema, digestQuerySchema } from '../core/schemas.js';

// GET  /api/digest              -> last complete week's digest (built on first request)
// GET  /api/digest?history=1    -> headline numbers for past weeks
// POST /api/digest { action: 'read', weekStart } -> mark as read (clears the bell)
export default routeByMethod({
  GET: createHandler({
    method: 'GET',
    schema: digestQuerySchema,
    // Building a digest can call the model once per user per week; the cap stops abuse.
    rateLimit: { bucket: 'digest', perMinute: 10, perDay: 100 },
    async handle({ user, body, req }) {
      if (body.history) return { digests: await listDigests(user.uid) };
      return { digest: await getOrCreateDigest({ uid: user.uid, now: requestNow(req) }) };
    },
  }),
  POST: createHandler({
    method: 'POST',
    schema: digestActionSchema,
    async handle({ user, body }) {
      await markDigestRead(user.uid, body.weekStart);
      return { ok: true };
    },
  }),
});
