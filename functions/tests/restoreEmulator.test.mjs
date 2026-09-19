import test from 'node:test';
import assert from 'node:assert/strict';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { encodeBackupValue, makeBackup } from '../backupCore.js';
import { restoreAndVerify } from '../restoreCore.js';

test('restaura un respaldo escolar completo en Firestore de prueba', { skip: !process.env.FIRESTORE_EMULATOR_HOST }, async () => {
  const app = initializeApp({ projectId: 'demo-mundopalabra-rules' }, `restore-test-${Date.now()}`);
  const db = getFirestore(app);
  const backup = makeBackup('restauracion-prueba', [
    { path: 'organizations/restauracion-prueba', data: { name: 'Escuela', count: 2 } },
    { path: 'organizations/restauracion-prueba/events/acto', data: encodeBackupValue({ name: 'Acto', at: Timestamp.fromDate(new Date('2026-09-18T12:00:00Z')) }) }
  ]);
  assert.equal(await restoreAndVerify(db, backup, Timestamp.fromDate), 2);
});
