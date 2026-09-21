import test from 'node:test';
import assert from 'node:assert/strict';
import { findEnrolledStudent, parseGuardianRequest } from '../guardianRequestCore.js';

test('exige identidad, parentesco y contacto del solicitante', () => {
  const input = {
    studentRut: '24.617.421-0', course: '6° Básico A', requesterName: 'María Pérez',
    requesterRut: '12.345.678-9', relationship: 'madre', email: 'madre@example.com'
  };
  assert.equal(parseGuardianRequest(input).studentRut, '24617421-0');
  assert.throws(() => parseGuardianRequest({ ...input, requesterName: '' }), /Completa/);
  assert.throws(() => parseGuardianRequest({ ...input, relationship: 'desconocido' }), /Completa/);
  assert.throws(() => parseGuardianRequest({ ...input, email: '', phone: '' }), /Completa/);
  assert.throws(() => parseGuardianRequest({ ...input, email: '', phone: '123' }), /Completa/);
});

test('solo encuentra una inscripción activa con RUT y curso coincidentes', () => {
  const profiles = [{ id: 'A', rut: '24.617.421-0', course: '6° Básico A' }];
  const enrolled = [{ id: 'A', status: 'PENDIENTE' }];
  assert.equal(findEnrolledStudent(enrolled, profiles, '24617421-0', '6 Basico A')?.id, 'A');
  assert.equal(findEnrolledStudent(enrolled, profiles, '24617421-0', '5 Basico A'), null);
  assert.equal(findEnrolledStudent([{ ...enrolled[0], disabled: true }], profiles, '24617421-0', '6 Basico A'), null);
  assert.equal(findEnrolledStudent([...enrolled, { id: 'B' }], [...profiles, { id: 'B', rut: '24.617.421-0', course: '6° Básico A' }], '24617421-0', '6 Basico A'), null);
});
