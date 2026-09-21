import { getServer, requirePost, sendError, setCors, validId } from '../../server/firebase.js';
import { hashGuardianCode } from '../../functions/guardianCore.js';
import { findEnrolledStudent, parseGuardianRequest } from '../../functions/guardianRequestCore.js';

export default async function handler(req, res) {
  if (setCors(req, res)) return res.status(204).end();
  if (!requirePost(req, res)) return;
  if (process.env.GUARDIAN_BACKEND_ENABLED !== 'true') return res.status(503).json({ error: 'El portal aún no está disponible.' });
  const { organizationId, eventId } = req.body || {};
  if (![organizationId, eventId].every(validId)) return res.status(400).json({ error: 'Selecciona una escuela y un evento válidos.' });
  try {
    const applicant = parseGuardianRequest(req.body);
    const { db, Timestamp } = await getServer();
    const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
    const hour = Math.floor(Date.now() / 3600000);
    const rateRef = db.doc(`guardianRateLimits/${hashGuardianCode(`request:${ip}:${hour}`)}`);
    const count = await db.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(rateRef);
      const next = (snapshot.get('count') || 0) + 1;
      transaction.set(rateRef, { count: next, expiresAt: Timestamp.fromMillis((hour + 2) * 3600000) });
      return next;
    });
    if (count > 10) return res.status(429).json({ error: 'Demasiadas solicitudes. Intenta más tarde.' });

    const orgRef = db.doc(`organizations/${organizationId}`);
    const eventRef = orgRef.collection('events').doc(eventId);
    const [organization, event] = await Promise.all([orgRef.get(), eventRef.get()]);
    if (organization.exists && organization.get('status') === 'active' && event.exists
      && event.get('archived') !== true && event.get('status') !== 'closed') {
      const [enrollments, profiles] = await Promise.all([
        eventRef.collection('students').get(), orgRef.collection('studentDirectory').get()
      ]);
      const student = findEnrolledStudent(
        enrollments.docs.map((entry) => ({ ...entry.data(), id: entry.id })),
        profiles.docs.map((entry) => ({ ...entry.data(), id: entry.id })),
        applicant.studentRut, applicant.course
      );
      if (student) {
        const profile = profiles.docs.find((entry) => entry.id === student.id)?.data() || {};
        await orgRef.collection('guardianRequests').add({
          organizationId, eventId, studentId: student.id,
          studentName: profile.name || student.name || student.id,
          eventName: event.get('name') || 'Evento',
          ...applicant, status: 'pending', createdAt: Timestamp.now(),
          expiresAt: Timestamp.fromMillis(Date.now() + 7 * 24 * 60 * 60 * 1000)
        });
      }
    }
    return res.status(200).json({ message: 'Si los datos corresponden a un alumno habilitado, la escuela recibirá la solicitud y se comunicará contigo.' });
  } catch (error) { return sendError(error, res); }
}
