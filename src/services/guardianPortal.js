import { getAuth } from 'firebase/auth';
import { initFirebase } from './firebase.js';

const apiOrigin = import.meta.env.VITE_GUARDIAN_API_ORIGIN || 'https://mundopalabra-acceso-alpha.vercel.app';

async function request(path, data, authenticated = false) {
  const headers = { 'Content-Type': 'application/json' };
  if (authenticated) {
    const { app } = initFirebase();
    const user = app && getAuth(app).currentUser;
    if (!user) throw new Error('Inicia sesión como administrador.');
    headers.Authorization = `Bearer ${await user.getIdToken()}`;
  }
  const response = await fetch(`${apiOrigin}/api/guardian/${path}`, {
    method: 'POST', headers, body: JSON.stringify(data), cache: 'no-store'
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'No fue posible completar la operación.');
  return result;
}

export async function issueGuardianCode(organizationId, eventId, studentId) {
  return request('issue', { organizationId, eventId, studentId }, true);
}

export async function redeemGuardianCode(code) {
  return request('redeem', { code });
}
