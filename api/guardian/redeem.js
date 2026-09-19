import { getServer, requirePost, sendError, setCors } from '../../server/firebase.js';
import { hashGuardianCode, redeemCredential } from '../../functions/guardianCore.js';

export default async function handler(req, res) {
  if (setCors(req, res)) return res.status(204).end();
  if (!requirePost(req, res)) return;
  if (process.env.GUARDIAN_BACKEND_ENABLED !== 'true') return res.status(503).json({ error: 'El portal aún no está disponible.' });
  const code = String(req.body?.code || '');
  if (!/^[A-Za-z0-9_-]{32}$/.test(code)) return res.status(400).json({ error: 'Código no válido.' });
  try {
    const { db, Timestamp } = await getServer();
    const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
    const hour = Math.floor(Date.now() / 3600000);
    const rateRef = db.doc(`guardianRateLimits/${hashGuardianCode(`${ip}:${hour}`)}`);
    const count = await db.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(rateRef);
      const next = (snapshot.get('count') || 0) + 1;
      transaction.set(rateRef, { count: next, expiresAt: Timestamp.fromMillis((hour + 2) * 3600000) });
      return next;
    });
    if (count > 100) return res.status(429).json({ error: 'Demasiados intentos. Intenta más tarde.' });
    try { return res.status(200).json(await redeemCredential(db, code, Date.now(), Timestamp.now)); }
    catch (error) {
      if (error.message === 'CODE_UNAVAILABLE') return res.status(404).json({ error: 'El código ya fue usado, venció o no existe. Solicita uno nuevo a la escuela.' });
      if (error.message === 'CREDENTIAL_UNAVAILABLE') return res.status(409).json({ error: 'La credencial ya no está disponible.' });
      throw error;
    }
  } catch (error) { return sendError(error, res); }
}
