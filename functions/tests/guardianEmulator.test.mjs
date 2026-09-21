import test from 'node:test';
import assert from 'node:assert/strict';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { hashGuardianCode, redeemCredential } from '../guardianCore.js';

test('un código sirve una vez aunque se canjee simultáneamente', { skip: !process.env.FIRESTORE_EMULATOR_HOST }, async () => {
  const app = initializeApp({ projectId: 'demo-mundopalabra-rules' }, `guardian-test-${Date.now()}`);
  const db = getFirestore(app);
  const code = 'AbCdEfGhIjKlMnOpQrStUvWxYz012345';
  const now = Date.now();
  const prefix = 'organizations/guardian-prueba';
  await db.doc(prefix).set({ name: 'Escuela', status: 'active' });
  await db.doc(`${prefix}/events/acto`).set({ name: 'Acto', archived: false });
  await db.doc(`${prefix}/events/acto/students/alumno`).set({ name: 'Alumna', disabled: false });
  await db.doc(`guardianCodes/${hashGuardianCode(code)}`).set({
    organizationId: 'guardian-prueba', eventId: 'acto', studentId: 'alumno',
    expiresAt: Timestamp.fromMillis(now + 60000), usedAt: null
  });
  const attempts = await Promise.allSettled([
    redeemCredential(db, code, now, Timestamp.now),
    redeemCredential(db, code, now, Timestamp.now)
  ]);
  assert.equal(attempts.filter((item) => item.status === 'fulfilled').length, 1,
    attempts.map((item) => item.status === 'rejected' ? String(item.reason?.message || item.reason) : 'ok').join(' | '));
  assert.equal(attempts.filter((item) => item.status === 'rejected').length, 1);
  assert.equal(attempts.find((item) => item.status === 'fulfilled').value.studentId, 'alumno');
});
