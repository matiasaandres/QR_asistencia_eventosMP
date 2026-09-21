import { getAuth } from 'firebase/auth';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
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

export async function issueGuardianCode(organizationId, eventId, studentId, requestId) {
  return request('issue', { organizationId, eventId, studentId, ...(requestId ? { requestId } : {}) }, true);
}

export async function redeemGuardianCode(code) {
  return request('redeem', { code });
}

export async function getGuardianCatalog() {
  return request('catalog', {});
}

export async function submitGuardianRequest(data) {
  return request('request', data);
}

export async function rejectGuardianRequest(organizationId, requestId) {
  return request('reject', { organizationId, requestId }, true);
}

export function subscribeToGuardianRequests(organizationId, onUpdate, onError) {
  const { db } = initFirebase();
  if (!db || !organizationId) return () => {};
  return onSnapshot(query(collection(db, 'organizations', organizationId, 'guardianRequests'), where('status', '==', 'pending')),
    (snapshot) => onUpdate(snapshot.docs.map((entry) => ({ id: entry.id, ...entry.data() }))), onError);
}
