import { api } from './backendApi';

export async function getPlans() {
  return api.get('/plans');
}

export async function saveBudget(category, monthlyLimit) {
  const { budgets } = await api.post('/plans?kind=budget', { category, monthlyLimit: Number(monthlyLimit) });
  return budgets;
}

export async function removeBudget(category) {
  const { budgets } = await api.delete('/plans', { kind: 'budget', category });
  return budgets;
}

export async function addGoal(goal) {
  const { goals } = await api.post('/plans?kind=goal', goal);
  return goals;
}

export async function editGoal(id, fields) {
  const { goals } = await api.patch('/plans?kind=goal', { id, ...fields });
  return goals;
}

export async function removeGoal(id) {
  const { goals } = await api.delete('/plans', { kind: 'goal', id });
  return goals;
}
