import { get, put, list, del } from '@vercel/blob';
import { getServer, sendError } from '../server/firebase.js';
import { encodeBackupValue, makeBackup, verifyBackup } from '../functions/backupCore.js';

export const config = { maxDuration: 300 };

async function removeExpiredGuardianRequests(root, now) {
  const expired = await root.ref.collection('guardianRequests').where('expiresAt', '<=', now).limit(400).get();
  if (expired.empty) return;
  const batch = root.ref.firestore.batch();
  expired.docs.forEach((request) => batch.delete(request.ref));
  await batch.commit();
}

async function collectOrganization(root) {
  const records = [];
  const pending = [root];
  while (pending.length) {
    const batch = pending.splice(0, 20);
    const children = await Promise.all(batch.map(async (snapshot) => {
      records.push({ path: snapshot.ref.path, data: encodeBackupValue(snapshot.data()) });
      const collections = await snapshot.ref.listCollections();
      const pages = await Promise.all(collections.map((collection) => collection.get()));
      return pages.flatMap((page) => page.docs);
    }));
    pending.push(...children.flat());
  }
  return records;
}

async function removeOldBackups(organizationId) {
  const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
  let cursor;
  do {
    const page = await list({ prefix: `school-backups/${organizationId}/`, cursor });
    for (const blob of page.blobs) {
      if (new Date(blob.uploadedAt).getTime() < cutoff) await del(blob.url);
    }
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
}

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).end();
  if (!process.env.CRON_SECRET || req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) return res.status(401).end();
  try {
    const { db, Timestamp } = await getServer();
    console.info('Respaldo: leyendo escuelas.');
    const organizations = await db.collection('organizations').get();
    console.info(`Respaldo: ${organizations.size} escuelas.`);
    const backupDate = new Date().toISOString().slice(0, 10);
    for (const school of organizations.docs) {
      await db.doc(`organizations/${school.id}/backupStatus/latest`).set({
        status: 'queued', at: Timestamp.now(), backupDate
      });
    }
    const result = [];
    for (const school of organizations.docs) {
      const statusRef = db.doc(`organizations/${school.id}/backupStatus/latest`);
      try {
        await statusRef.set({ status: 'running', at: Timestamp.now(), backupDate });
        await removeExpiredGuardianRequests(school, Timestamp.now());
        const records = await collectOrganization(school);
        console.info(`Respaldo: ${school.id}, ${records.length} documentos preparados.`);
        const backup = makeBackup(school.id, records);
        const path = `school-backups/${school.id}/${backup.createdAt.slice(0, 10)}.json`;
        const saved = await put(path, JSON.stringify(backup), {
          access: 'private', contentType: 'application/json', addRandomSuffix: false,
          allowOverwrite: true
        });
        const downloaded = await get(saved.url, { access: 'private', useCache: false });
        if (!downloaded?.stream) throw new Error('El archivo no se pudo leer después de guardarlo.');
        const restored = JSON.parse(await new Response(downloaded.stream).text());
        if (verifyBackup(restored) !== records.length) throw new Error('El respaldo no superó la verificación.');
        await removeOldBackups(school.id);
        await statusRef.set({ status: 'success', at: Timestamp.now(), backupDate: backup.createdAt.slice(0, 10), documentCount: records.length, storagePath: path, checksum: backup.checksum });
        result.push({ organizationId: school.id, status: 'success', documents: records.length });
      } catch (error) {
        await statusRef.set({ status: 'failed', at: Timestamp.now(), backupDate, message: String(error.message || error).slice(0, 300) });
        console.error('Falló el respaldo de', school.id, error);
        result.push({ organizationId: school.id, status: 'failed' });
      }
    }
    return res.status(result.some((item) => item.status === 'failed') ? 500 : 200).json({ result });
  } catch (error) { return sendError(error, res); }
}
