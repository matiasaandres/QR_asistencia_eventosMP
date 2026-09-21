import { randomBytes } from 'node:crypto';
import { getServer, requirePost, requireSchoolAdmin, sendError, setCors, validId } from '../../server/firebase.js';
import { hashGuardianCode } from '../../functions/guardianCore.js';

export default async function handler(req, res) {
  if (setCors(req, res)) return res.status(204).end();
  if (!requirePost(req, res)) return;
  if (process.env.GUARDIAN_BACKEND_ENABLED !== 'true') return res.status(503).json({ error: 'El portal aún no está disponible.' });
  try {
    const { organizationId, eventId, studentId, requestId } = req.body || {};
    if (![organizationId, eventId, studentId].every(validId)) return res.status(400).json({ error: 'Selecciona una escuela, evento y estudiante válidos.' });
    if (requestId !== undefined && !validId(requestId)) return res.status(400).json({ error: 'Solicitud no válida.' });
    const { db, auth, Timestamp } = await getServer();
    const user = await requireSchoolAdmin(req, organizationId, db, auth);
    const [event, student] = await Promise.all([
      db.doc(`organizations/${organizationId}/events/${eventId}`).get(),
      db.doc(`organizations/${organizationId}/events/${eventId}/students/${studentId}`).get()
    ]);
    if (!event.exists || event.get('archived') === true || !student.exists || student.get('deleted') === true || student.get('disabled') === true || ['RETIRADO', 'DESHABILITADO'].includes(student.get('status'))) {
      return res.status(409).json({ error: 'El evento o estudiante no está habilitado.' });
    }
    const code = randomBytes(24).toString('base64url');
    const expiresAt = Timestamp.fromMillis(Date.now() + 48 * 60 * 60 * 1000);
    const codeRef = db.doc(`guardianCodes/${hashGuardianCode(code)}`);
    const codeData = { organizationId, eventId, studentId, issuedBy: user.uid,
      createdAt: Timestamp.now(), expiresAt, usedAt: null };
    if (requestId) {
      const requestRef = db.doc(`organizations/${organizationId}/guardianRequests/${requestId}`);
      await db.runTransaction(async (transaction) => {
        const request = await transaction.get(requestRef);
        if (!request.exists || request.get('status') !== 'pending' || request.get('expiresAt')?.toMillis() <= Date.now()
          || request.get('eventId') !== eventId || request.get('studentId') !== studentId) {
          throw Object.assign(new Error('La solicitud ya no está pendiente.'), { status: 409 });
        }
        transaction.create(codeRef, codeData);
        transaction.update(requestRef, { status: 'issued', issuedAt: Timestamp.now(), issuedBy: user.uid });
      });
    } else {
      await codeRef.create(codeData);
    }
    return res.status(200).json({ code, expiresAt: expiresAt.toDate().toISOString() });
  } catch (error) { return sendError(error, res); }
}
