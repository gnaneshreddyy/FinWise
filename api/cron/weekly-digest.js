import process from 'node:process';
import { timingSafeEqual } from 'node:crypto';
import { activeUserIds } from '../_lib/digestStore.js';
import { getOrCreateDigest } from '../_lib/digestService.js';
import { nowInTimeZone } from '../_lib/userData.js';
import { addDays } from '../../core/finance/stats.js';
import { toDateKey } from '../../core/finance/dates.js';

// Vercel cron (see vercel.json): every Monday morning, build last week's digest
// for every user active in the past 5 weeks. Computed summaries only, so a run
// never spends model tokens; the AI recap is added when the user opens it.
// Vercel sends "Authorization: Bearer $CRON_SECRET" when CRON_SECRET is set.

function authorized(req) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const given = Buffer.from(req.headers?.authorization || '');
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export default async function handler(req, res) {
  if (!authorized(req)) return res.status(401).json({ error: 'Unauthorized' });

  const startedAt = Date.now();
  const now = nowInTimeZone('Asia/Kolkata');
  const uids = await activeUserIds(addDays(toDateKey(now), -35));
  let built = 0;
  const failures = [];
  for (const uid of uids) {
    // Stay well inside the function time limit; the rest are built on first view.
    if (Date.now() - startedAt > 50_000) break;
    try {
      await getOrCreateDigest({ uid, now, withAi: false });
      built += 1;
    } catch (error) {
      failures.push(error.message);
    }
  }
  console.info(JSON.stringify({ event: 'weekly_digest_cron', active: uids.length, built, failed: failures.length, ms: Date.now() - startedAt }));
  return res.status(200).json({ active: uids.length, built, failed: failures.length });
}
