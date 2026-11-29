import { getDb } from './mongo.js';

// digests: { uid, weekStart, weekEnd, facts, summary, summarySource ('ai' | 'computed'),
//            grounding, createdAt, updatedAt, readAt }
// One document per user per week (unique index on uid + weekStart).

// The owner's uid and Mongo id never go back to the client.
const toDigest = (doc) => {
  const rest = { ...doc };
  delete rest._id;
  delete rest.uid;
  return rest;
};

export async function findDigest(uid, weekStart) {
  const db = await getDb();
  const doc = await db.collection('digests').findOne({ uid, weekStart });
  return doc ? toDigest(doc) : null;
}

export async function saveDigest(uid, digest) {
  const db = await getDb();
  const now = new Date();
  const { readAt, createdAt, ...fields } = digest;
  await db.collection('digests').updateOne(
    { uid, weekStart: digest.weekStart },
    { $set: { ...fields, updatedAt: now }, $setOnInsert: { uid, createdAt: createdAt || now, readAt: readAt || null } },
    { upsert: true }
  );
  return findDigest(uid, digest.weekStart);
}

// Lightweight history: the headline numbers only, newest first.
export async function listDigests(uid, limit = 12) {
  const db = await getDb();
  const docs = await db
    .collection('digests')
    .find({ uid }, { projection: { weekStart: 1, weekEnd: 1, readAt: 1, 'facts.week': 1, 'facts.spent': 1, 'facts.earned': 1, 'facts.typical_week_spent': 1, 'facts.transaction_count': 1 } })
    .sort({ weekStart: -1 })
    .limit(limit)
    .toArray();
  return docs.map(toDigest);
}

export async function markDigestRead(uid, weekStart) {
  const db = await getDb();
  await db.collection('digests').updateOne({ uid, weekStart, readAt: null }, { $set: { readAt: new Date() } });
}

// Users with any transaction since `fromDate`: the cron only builds digests for active users.
export async function activeUserIds(fromDate, limit = 500) {
  const db = await getDb();
  const rows = await db
    .collection('transactions')
    .aggregate([{ $match: { date: { $gte: fromDate } } }, { $group: { _id: '$uid' } }, { $limit: limit }])
    .toArray();
  return rows.map((row) => row._id);
}
