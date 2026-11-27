import { ObjectId } from 'mongodb';
import { getDb } from './mongo.js';
import { HttpError } from './http.js';

// budgets: { uid, category, monthlyLimit, updatedAt }        (one per uid + category)
// goals:   { _id, uid, name, targetAmount, savedAmount, targetDate?, createdAt, updatedAt }

const MAX_GOALS = 10;

const toBudget = ({ category, monthlyLimit, updatedAt }) => ({ category, monthlyLimit, updatedAt });
const toGoal = ({ _id, name, targetAmount, savedAmount, targetDate, createdAt, updatedAt }) => ({
  id: _id.toHexString(),
  name,
  targetAmount,
  savedAmount,
  targetDate: targetDate || null,
  createdAt,
  updatedAt,
});

export async function listBudgets(uid) {
  const db = await getDb();
  const docs = await db.collection('budgets').find({ uid }).sort({ category: 1 }).toArray();
  return docs.map(toBudget);
}

export async function upsertBudget(uid, { category, monthlyLimit }) {
  const db = await getDb();
  await db
    .collection('budgets')
    .updateOne({ uid, category }, { $set: { monthlyLimit, updatedAt: new Date() } }, { upsert: true });
  return listBudgets(uid);
}

export async function deleteBudget(uid, category) {
  const db = await getDb();
  await db.collection('budgets').deleteOne({ uid, category });
  return listBudgets(uid);
}

export async function listGoals(uid) {
  const db = await getDb();
  const docs = await db.collection('goals').find({ uid }).sort({ createdAt: 1 }).toArray();
  return docs.map(toGoal);
}

export async function createGoal(uid, input) {
  const db = await getDb();
  if ((await db.collection('goals').countDocuments({ uid })) >= MAX_GOALS) {
    throw new HttpError(400, `You can track up to ${MAX_GOALS} goals.`);
  }
  const now = new Date();
  await db.collection('goals').insertOne({ uid, ...input, createdAt: now, updatedAt: now });
  return listGoals(uid);
}

export async function updateGoal(uid, id, fields) {
  const db = await getDb();
  const changes = Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined));
  const { matchedCount } = await db
    .collection('goals')
    .updateOne({ _id: new ObjectId(id), uid }, { $set: { ...changes, updatedAt: new Date() } });
  if (!matchedCount) throw new HttpError(404, 'Goal not found.');
  return listGoals(uid);
}

export async function deleteGoal(uid, id) {
  const db = await getDb();
  const { deletedCount } = await db.collection('goals').deleteOne({ _id: new ObjectId(id), uid });
  if (!deletedCount) throw new HttpError(404, 'Goal not found.');
  return listGoals(uid);
}
