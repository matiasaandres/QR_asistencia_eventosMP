import { getServer, requirePost, sendError, setCors } from '../../server/firebase.js';
import { getCourseOptions } from '../../src/services/coursePolicy.js';

export default async function handler(req, res) {
  if (setCors(req, res)) return res.status(204).end();
  if (!requirePost(req, res)) return;
  if (process.env.GUARDIAN_BACKEND_ENABLED !== 'true') return res.status(503).json({ error: 'El portal aún no está disponible.' });
  try {
    const { db } = await getServer();
    const organizations = await db.collection('organizations').where('status', '==', 'active').limit(50).get();
    const schools = await Promise.all(organizations.docs.map(async (organization) => {
      const events = await organization.ref.collection('events').limit(50).get();
      const available = await Promise.all(events.docs.filter((event) => event.get('archived') !== true && event.get('status') !== 'closed')
        .map(async (event) => {
          const [profiles, students] = await Promise.all([
            organization.ref.collection('studentDirectory').get(),
            event.ref.collection('students').get()
          ]);
          const activeIds = new Set(students.docs.filter((student) => student.get('disabled') !== true
            && student.get('deleted') !== true && !['RETIRADO', 'DESHABILITADO'].includes(student.get('status')))
            .map((student) => student.id));
          const courses = getCourseOptions([
            ...profiles.docs.filter((student) => activeIds.has(student.id)).map((student) => student.data()),
            ...students.docs.filter((student) => activeIds.has(student.id)).map((student) => student.data())
          ]);
          return courses.length ? { id: event.id, name: event.get('name') || 'Evento', courses } : null;
        }));
      return { id: organization.id, name: organization.get('name') || 'Escuela', events: available.filter(Boolean) };
    }));
    return res.status(200).json({ schools: schools.filter((school) => school.events.length) });
  } catch (error) { return sendError(error, res); }
}
