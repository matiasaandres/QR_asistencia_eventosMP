import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeBackupValue, encodeBackupValue, makeBackup, verifyBackup } from '../backupCore.js';

test('firma, verifica y reconstruye valores de un respaldo escolar', () => {
  const original = { count: 2, when: { toDate: () => new Date('2026-09-18T12:00:00.000Z') }, bytes: new Uint8Array([1, 2]) };
  const encoded = encodeBackupValue(original);
  const backup = makeBackup('escuela', [{ path: 'organizations/escuela/events/acto', data: encoded }]);
  assert.equal(verifyBackup(backup), 1);
  const decoded = decodeBackupValue(encoded, (date) => date);
  assert.equal(decoded.when.toISOString(), '2026-09-18T12:00:00.000Z');
  assert.deepEqual(decoded.bytes, Buffer.from([1, 2]));
  assert.throws(() => verifyBackup({ ...backup, records: [{ ...backup.records[0], path: 'organizations/otra' }] }), /rutas/);
  assert.throws(() => verifyBackup({ ...backup, createdAt: 'modificado' }), /SHA-256/);
});
