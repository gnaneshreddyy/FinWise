import { api } from './backendApi';

export async function getDigest() {
  const { digest } = await api.get('/digest');
  return digest;
}

export async function getDigestHistory() {
  const { digests } = await api.get('/digest', { history: '1' });
  return digests;
}

export function markDigestRead(weekStart) {
  return api.post('/digest', { action: 'read', weekStart });
}
