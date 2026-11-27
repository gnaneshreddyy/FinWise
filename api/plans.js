import { createHandler, HttpError, routeByMethod } from './_lib/http.js';
import { createGoal, deleteBudget, deleteGoal, listBudgets, listGoals, updateGoal, upsertBudget } from './_lib/planStore.js';
import {
  budgetDeleteSchema,
  budgetUpsertSchema,
  goalCreateSchema,
  goalDeleteSchema,
  goalUpdateSchema,
} from '../core/schemas.js';

// Budgets and goals share one function (Vercel's Hobby plan caps the function count).
//   GET    /api/plans                              -> { budgets, goals }
//   POST   /api/plans?kind=budget   { category, monthlyLimit }   (create or replace)
//   DELETE /api/plans?kind=budget&category=food
//   POST   /api/plans?kind=goal     { name, targetAmount, savedAmount?, targetDate? }
//   PATCH  /api/plans?kind=goal     { id, ...fields }
//   DELETE /api/plans?kind=goal&id=...
// Every write returns the updated list for that kind.

function kindOf(req) {
  const kind = req.query?.kind;
  if (kind !== 'budget' && kind !== 'goal') throw new HttpError(400, 'kind must be budget or goal');
  return kind;
}

const write = (method, schemas, handlers) =>
  createHandler({
    method,
    rateLimit: { bucket: 'plans', perMinute: 30, perDay: 500 },
    async handle({ user, body, req }) {
      const kind = kindOf(req);
      const parsed = schemas[kind].safeParse(body);
      if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message || 'Invalid request');
      return handlers[kind](user.uid, parsed.data);
    },
  });

export default routeByMethod({
  GET: createHandler({
    method: 'GET',
    async handle({ user }) {
      const [budgets, goals] = await Promise.all([listBudgets(user.uid), listGoals(user.uid)]);
      return { budgets, goals };
    },
  }),
  POST: write('POST', { budget: budgetUpsertSchema, goal: goalCreateSchema }, {
    budget: async (uid, data) => ({ budgets: await upsertBudget(uid, data) }),
    goal: async (uid, data) => ({ goals: await createGoal(uid, data) }),
  }),
  PATCH: write('PATCH', { budget: budgetUpsertSchema, goal: goalUpdateSchema }, {
    budget: async (uid, data) => ({ budgets: await upsertBudget(uid, data) }),
    goal: async (uid, { id, ...fields }) => ({ goals: await updateGoal(uid, id, fields) }),
  }),
  DELETE: write('DELETE', { budget: budgetDeleteSchema, goal: goalDeleteSchema }, {
    budget: async (uid, { category }) => ({ budgets: await deleteBudget(uid, category) }),
    goal: async (uid, { id }) => ({ goals: await deleteGoal(uid, id) }),
  }),
});
