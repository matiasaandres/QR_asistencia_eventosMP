import { getServer, requirePost, requireSchoolAdmin, sendError, setCors, validId } from '../../server/firebase.js';

export default async function handler(req, res) {
  if (setCors(req, res)) return res.status(204).end();
  if (!requirePost(req, res)) return;
  if (process.env.GUARDIAN_BACKEND_ENABLED !== 'true') return res.status(503).json({ error: 'El portal aún no está disponible.' });
  const { organizationId, requestId } = req.body || {};
  if (![organizationId, requestId].every(validId)) return res.status(400).json({ error: 'Solicitud no válida.' });
  try {
    const { db, auth, Timestamp } = await getServer();
    const user = await requireSchoolAdmin(req, organizationId, db, auth);
    const requestRef = db.doc(`organizations/${organizationId}/guardianRequests/${requestId}`);
    await db.runTransaction(async (transaction) => {
      const request = await transaction.get(requestRef);
      if (!request.exists || request.get('status') !== 'pending') {
        throw Object.assign(new Error('La solicitud ya no está pendiente.'), { status: 409 });
      }
      transaction.update(requestRef, { status: 'rejected', reviewedAt: Timestamp.now(), reviewedBy: user.uid });
    });
    return res.status(200).json({ status: 'rejected' });
  } catch (error) { return sendError(error, res); }
}
