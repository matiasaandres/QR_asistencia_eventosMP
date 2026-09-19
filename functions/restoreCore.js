import { isDeepStrictEqual } from 'node:util';
import { decodeBackupValue, encodeBackupValue, verifyBackup } from './backupCore.js';

/** Restaura en un Firestore de prueba y compara cada documento con la copia. */
export async function restoreAndVerify(db, backup, timestampFromDate) {
  verifyBackup(backup);
  for (let index = 0; index < backup.records.length; index += 400) {
    const batch = db.batch();
    backup.records.slice(index, index + 400).forEach((record) => {
      batch.set(db.doc(record.path), decodeBackupValue(record.data, timestampFromDate));
    });
    await batch.commit();
  }
  for (const record of backup.records) {
    const restored = await db.doc(record.path).get();
    if (!restored.exists || !isDeepStrictEqual(encodeBackupValue(restored.data()), record.data)) {
      throw new Error(`La restauración no coincide en ${record.path}.`);
    }
  }
  return backup.records.length;
}
