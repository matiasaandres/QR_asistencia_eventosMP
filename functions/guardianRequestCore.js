import { normalizeCourseKey } from '../src/services/coursePolicy.js';
import { normalizeRut } from '../src/services/guardianAccess.js';

const RELATIONSHIPS = new Set(['madre', 'padre', 'abuela', 'abuelo', 'tutor', 'otro']);

export function parseGuardianRequest(input = {}) {
  const studentRut = normalizeRut(input.studentRut);
  const requesterRut = normalizeRut(input.requesterRut);
  const course = String(input.course || '').trim();
  const requesterName = String(input.requesterName || '').trim().replace(/\s+/g, ' ');
  const relationship = String(input.relationship || '').trim().toLowerCase();
  const email = String(input.email || '').trim().toLowerCase();
  const phone = String(input.phone || '').trim();
  if (!studentRut || !requesterRut || !course || !normalizeCourseKey(course)
    || requesterName.length < 3 || requesterName.length > 100
    || !RELATIONSHIPS.has(relationship)
    || (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    || email.length > 160 || phone.length > 30
    || (phone && (phone.replace(/\D/g, '').length < 8 || phone.replace(/\D/g, '').length > 15))
    || (!email && !phone)) {
    throw Object.assign(new Error('Completa los datos del alumno y del solicitante, incluido un contacto válido.'), { status: 400 });
  }
  return { studentRut, requesterRut, course, requesterName, relationship, email, phone };
}

export function findEnrolledStudent(enrollments, profiles, studentRut, course) {
  const profileById = new Map(profiles.map((profile) => [profile.id, profile]));
  const matches = enrollments.filter((enrollment) => {
    const profile = profileById.get(enrollment.id) || {};
    return enrollment.deleted !== true && enrollment.disabled !== true
      && !['RETIRADO', 'DESHABILITADO'].includes(enrollment.status)
      && normalizeRut(profile.rut || enrollment.rut) === studentRut
      && normalizeCourseKey(profile.course || enrollment.course) === normalizeCourseKey(course);
  });
  return matches.length === 1 ? matches[0] : null;
}
