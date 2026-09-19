import { createHash } from 'node:crypto';

export function encodeBackupValue(value) {
  if (value == null || typeof value !== 'object') return value;
  if (typeof value.toDate === 'function') return { __backupType: 'timestamp', value: value.toDate().toISOString() };
  if (Array.isArray(value)) return value.map(encodeBackupValue);
  if (value instanceof Uint8Array) return { __backupType: 'bytes', value: Buffer.from(value).toString('base64') };
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, encodeBackupValue(item)]));
}

export function decodeBackupValue(value, timestampFromDate) {
  if (value == null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((item) => decodeBackupValue(item, timestampFromDate));
  if (value.__backupType === 'timestamp') return timestampFromDate(new Date(value.value));
  if (value.__backupType === 'bytes') return Buffer.from(value.value, 'base64');
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, decodeBackupValue(item, timestampFromDate)]));
}

export function makeBackup(organizationId, records, createdAt = new Date().toISOString()) {
  const content = { format: 'mundopalabra-cloud-backup', schemaVersion: 1, organizationId, createdAt, records };
  const checksum = createHash('sha256').update(JSON.stringify(content)).digest('hex');
  return { ...content, checksum };
}

export function verifyBackup(backup) {
  if (backup?.format !== 'mundopalabra-cloud-backup' || backup.schemaVersion !== 1 || !Array.isArray(backup.records)) {
    throw new Error('Formato de respaldo no válido.');
  }
  const { checksum, ...content } = backup;
  if (backup.records.some((record) => {
    const parts = String(record?.path || '').split('/');
    return parts.length < 2 || parts.length % 2 !== 0 || parts[0] !== 'organizations'
      || parts[1] !== backup.organizationId || !record.data || typeof record.data !== 'object';
  })) throw new Error('El respaldo contiene rutas de documentos no válidas.');
  const expected = createHash('sha256').update(JSON.stringify(content)).digest('hex');
  if (checksum !== expected) throw new Error('El respaldo no supera la verificación SHA-256.');
  return backup.records.length;
}
