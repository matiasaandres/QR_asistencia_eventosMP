import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment
} from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, query, where, runTransaction, setDoc, Timestamp, writeBatch } from 'firebase/firestore';
import { createSchoolVenue } from '../src/services/seatingPolicy.js';

const projectId = 'demo-mundopalabra-rules';
const organizationId = 'escuela-prueba';
const eventId = 'evento-prueba';
const studentId = 'MP-TEST-001';
const familyStudentId = 'MP-TEST-002';
const familyId = 'FAM-001';
let environment;
const emulatorAvailable = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
const rulesTest = (name, fn) => test(name, { skip: emulatorAvailable ? false : 'Requiere el emulador de Firestore' }, fn);

const eventPath = `organizations/${organizationId}/events/${eventId}`;
const studentPath = `${eventPath}/students/${studentId}`;

before(async () => {
  if (!emulatorAvailable) return;
  environment = await initializeTestEnvironment({
    projectId,
    firestore: {
      rules: await readFile(new URL('../firestore.rules', import.meta.url), 'utf8'),
      host: process.env.FIRESTORE_EMULATOR_HOST?.split(':')[0] || '127.0.0.1',
      port: Number(process.env.FIRESTORE_EMULATOR_HOST?.split(':')[1] || 8080)
    }
  });
});

after(async () => environment?.cleanup());

beforeEach(async () => {
  if (!emulatorAvailable) return;
  await environment.clearFirestore();
  await environment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, `organizations/${organizationId}`), {
      id: organizationId,
      slug: organizationId,
      name: 'Escuela de prueba',
      ownerUid: 'admin-user',
      memberUids: ['admin-user', 'operator-user'],
      plan: 'pilot',
      status: 'active',
      logoUrl: '',
      primaryColor: '#0284c7',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    });
    await setDoc(doc(db, `organizations/${organizationId}/members/admin-user`), {
      userId: 'admin-user', email: 'admin@example.com', displayName: 'Admin', role: 'admin', status: 'active', createdAt: new Date().toISOString()
    });
    await setDoc(doc(db, `organizations/${organizationId}/members/operator-user`), {
      userId: 'operator-user', email: 'operator@example.com', displayName: 'Operador', role: 'operator', status: 'active', createdAt: new Date().toISOString()
    });
    await setDoc(doc(db, eventPath), {
      id: eventId,
      name: 'Evento de prueba',
      institution: 'Escuela de prueba',
      date: '2026-09-11',
      defaultCapacity: 4,
      doors: ['Acceso Principal'],
      status: 'open',
      startsAt: '',
      endsAt: '',
      startsAtTimestamp: null,
      endsAtTimestamp: null,
      archived: false,
      studentsInitialized: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    });
    await setDoc(doc(db, studentPath), {
      studentId,
      maxCapacity: 4,
      enteredCount: 0,
      insideCount: 0,
      status: 'PENDIENTE'
    });
    await setDoc(doc(db, `${eventPath}/students/${familyStudentId}`), {
      studentId: familyStudentId,
      familyId,
      maxCapacity: 4,
      enteredCount: 0,
      insideCount: 0,
      status: 'PENDIENTE'
    });
    await setDoc(doc(db, `${eventPath}/families/${familyId}`), {
      id: familyId,
      maxCapacity: 4,
      enteredCount: 0,
      insideCount: 0,
      status: 'PENDIENTE',
      members: [familyStudentId],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    });
    await setDoc(doc(db, `organizations/${organizationId}/studentDirectory/${studentId}`), {
      id: studentId, rut: '11.111.111-1', name: 'Estudiante de prueba', course: '1° A', updatedAt: new Date().toISOString()
    });
    await setDoc(doc(db, `organizations/${organizationId}/studentDirectory/${familyStudentId}`), {
      id: familyStudentId, rut: '22.222.222-2', name: 'Hermana de prueba', course: '1° A', updatedAt: new Date().toISOString()
    });
  });
});

function operatorDb() {
  return environment.authenticatedContext('operator-user', { email: 'operator@example.com' }).firestore();
}

function adminDb() {
  return environment.authenticatedContext('admin-user', { email: 'admin@example.com' }).firestore();
}

function logData(overrides = {}) {
  return {
    studentId,
    studentName: 'Estudiante de prueba',
    course: '1° A',
    count: 1,
    movementType: 'ENTRY',
    newAdmissions: 1,
    reentries: 0,
    accumulated: 1,
    insideAfter: 1,
    maxCapacity: 4,
    doorName: 'Acceso Principal',
    timestamp: new Date().toISOString(),
    formattedTime: '12:00:00',
    formattedDate: '11-09-2026',
    operatorUid: 'operator-user',
    operatorEmail: 'operator@example.com',
    isExtra: false,
    ...overrides
  };
}

async function writeMovement(db, logId = 'log-valid', overrides = {}) {
  const log = logData(overrides);
  return runTransaction(db, async (transaction) => {
    transaction.update(doc(db, studentPath), {
      enteredCount: log.accumulated,
      insideCount: log.insideAfter,
      status: 'PARCIAL',
      lastEntryAt: log.timestamp,
      lastMovementAt: log.timestamp,
      lastLogId: logId
    });
    transaction.set(doc(db, `${eventPath}/logs/${logId}`), log);
  });
}

async function writeFamilyMovement(db, logId = 'log-familia') {
  const log = logData({ studentId: familyStudentId, studentName: 'Hermana de prueba', familyId });
  return runTransaction(db, async (transaction) => {
    transaction.update(doc(db, `${eventPath}/families/${familyId}`), {
      enteredCount: 1,
      insideCount: 1,
      status: 'PARCIAL',
      lastEntryAt: log.timestamp,
      lastMovementAt: log.timestamp,
      lastLogId: logId
    });
    transaction.set(doc(db, `${eventPath}/logs/${logId}`), log);
  });
}

rulesTest('acepta solamente un movimiento atómico enlazado al cambio de cupo', async () => {
  const db = operatorDb();
  await assertSucceeds(writeMovement(db));
  const student = await assertSucceeds(getDoc(doc(db, studentPath)));
  assert.equal(student.data().enteredCount, 1);
  assert.equal(student.data().lastLogId, 'log-valid');
});

rulesTest('acepta un movimiento familiar solo si actualiza el cupo compartido', async () => {
  const db = operatorDb();
  await assertSucceeds(writeFamilyMovement(db));
  const family = await assertSucceeds(getDoc(doc(db, `${eventPath}/families/${familyId}`)));
  assert.equal(family.data().enteredCount, 1);
  assert.equal(family.data().lastLogId, 'log-familia');
});

rulesTest('acepta ingresos individuales y familiares en eventos antiguos sin horario', async () => {
  await environment.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), eventPath), { archived: false });
  });
  const db = operatorDb();
  await assertSucceeds(writeMovement(db, 'log-evento-antiguo'));
  await assertSucceeds(writeFamilyMovement(db, 'log-familia-evento-antiguo'));
});

rulesTest('permite archivar eventos anteriores sin abrir otras modificaciones ni dar permiso al operador', async () => {
  await environment.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), eventPath), {
      id: eventId,
      name: 'Evento antiguo',
      archived: false,
      updatedAt: new Date().toISOString()
    });
  });

  const ref = doc(adminDb(), eventPath);
  await assertSucceeds(setDoc(ref, { archived: true, updatedAt: new Date().toISOString() }, { merge: true }));
  assert.equal((await assertSucceeds(getDoc(ref))).data().archived, true);
  await assertFails(setDoc(ref, { name: 'Cambio indebido' }, { merge: true }));
  await assertFails(setDoc(doc(operatorDb(), eventPath), { archived: false, updatedAt: new Date().toISOString() }, { merge: true }));
});

rulesTest('el claim maestro permite administrar y el correo por sí solo no concede acceso', async () => {
  const master = environment.authenticatedContext('master-user', { platformAdmin: true }).firestore();
  const emailOnly = environment.authenticatedContext('other-user', { email: 'matias.andres.mh@gmail.com' }).firestore();
  await assertSucceeds(getDoc(doc(master, `organizations/${organizationId}`)));
  await assertSucceeds(setDoc(doc(master, eventPath), { archived: true, updatedAt: new Date().toISOString() }, { merge: true }));
  await assertFails(getDoc(doc(emailOnly, `organizations/${organizationId}`)));
});

rulesTest('un operador puede consultar su lista de escuelas activas', async () => {
  const db = operatorDb();
  const organizations = collection(db, 'organizations');
  const schools = await assertSucceeds(getDocs(query(organizations,
    where('memberUids', 'array-contains', 'operator-user'), where('status', '==', 'active'))));
  assert.deepEqual(schools.docs.map((school) => school.id), [organizationId]);
  await assertFails(getDocs(query(organizations, where('status', '==', 'active'))));
});

rulesTest('una membresía deshabilitada no puede leer la escuela aunque conserve su UID', async () => {
  const organizationPath = `organizations/${organizationId}`;
  await assertSucceeds(getDoc(doc(operatorDb(), organizationPath)));
  await environment.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), `${organizationPath}/members/operator-user`), { status: 'disabled' }, { merge: true });
  });
  await assertFails(getDoc(doc(operatorDb(), organizationPath)));
});

rulesTest('solo administradores pueden revisar solicitudes de apoderados', async () => {
  const requestPath = `organizations/${organizationId}/guardianRequests/solicitud-prueba`;
  await environment.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), requestPath), { status: 'pending', requesterName: 'Apoderada' });
  });
  await assertSucceeds(getDoc(doc(adminDb(), requestPath)));
  await assertFails(getDoc(doc(operatorDb(), requestPath)));
  await assertFails(setDoc(doc(adminDb(), requestPath), { status: 'issued' }, { merge: true }));
});

rulesTest('actualiza accesos de un evento antiguo y permite dejar uno solo', async () => {
  await environment.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), eventPath), { id: eventId, name: 'Evento anterior', doors: ['Puerta 1', 'Puerta 2'] });
  });
  const doors = ['Puerta 1', 'Puerta 2', 'Entrada norte'];
  await assertSucceeds(setDoc(doc(adminDb(), eventPath), { doors, updatedAt: new Date().toISOString() }, { merge: true }));
  assert.deepEqual((await getDoc(doc(adminDb(), eventPath))).data().doors, doors);
  await assertFails(setDoc(doc(operatorDb(), eventPath), { doors: ['Puerta 1', 'Puerta 2'], updatedAt: new Date().toISOString() }, { merge: true }));
  await assertSucceeds(setDoc(doc(adminDb(), eventPath), { doors: ['Entrada norte'], updatedAt: new Date().toISOString() }, { merge: true }));
  await assertFails(setDoc(doc(adminDb(), eventPath), { doors: [], updatedAt: new Date().toISOString() }, { merge: true }));
});

rulesTest('exige una entrada de auditoría inmutable para cambiar roles', async () => {
  const memberPath = `organizations/${organizationId}/members/viewer-user`;
  const auditPath = `organizations/${organizationId}/adminAudit/role-change-1`;
  await environment.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), memberPath), {
      userId: 'viewer-user', email: 'viewer@example.com', role: 'viewer', status: 'active', createdAt: new Date().toISOString()
    });
  });
  await assertFails(setDoc(doc(adminDb(), memberPath), { role: 'operator' }, { merge: true }));
  const administrator = adminDb();
  const batch = writeBatch(administrator);
  batch.set(doc(administrator, auditPath), {
    action: 'MEMBER_ROLE_CHANGED', targetUid: 'viewer-user', actorUid: 'admin-user',
    before: 'viewer', after: 'operator', at: new Date().toISOString()
  });
  batch.update(doc(administrator, memberPath), { role: 'operator', lastRoleAuditId: 'role-change-1', updatedAt: new Date().toISOString() });
  await assertSucceeds(batch.commit());
  assert.equal((await getDoc(doc(adminDb(), memberPath))).data().role, 'operator');
  await assertFails(deleteDoc(doc(adminDb(), auditPath)));
});

rulesTest('permite crear recintos escolares medidos al administrador y los bloquea al operador', async () => {
  const venue = createSchoolVenue({ name: 'Multicancha de prueba', spaceType: 'multicancha',
    widthMeters: 20, lengthMeters: 36, rows: 4, seatsPerRow: 6 });
  const path = `organizations/${organizationId}/venues/${venue.id}`;
  await assertSucceeds(setDoc(doc(adminDb(), path), venue));
  await assertFails(setDoc(doc(operatorDb(), path), venue));
});

rulesTest('solo el administrador puede eliminar un recinto', async () => {
  const venue = createSchoolVenue({ name: 'Recinto eliminable', widthMeters: 20, lengthMeters: 28,
    rows: 4, seatsPerRow: 8 });
  const path = `organizations/${organizationId}/venues/${venue.id}`;
  await assertSucceeds(setDoc(doc(adminDb(), path), venue));
  await assertFails(deleteDoc(doc(operatorDb(), path)));
  await assertSucceeds(deleteDoc(doc(adminDb(), path)));
});

rulesTest('rechaza bitácoras sueltas, saltos de contador y agregados escritos por operadores', async () => {
  const db = operatorDb();
  await assertFails(setDoc(doc(db, `${eventPath}/logs/log-suelto`), logData()));
  await assertFails(writeMovement(db, 'log-forjado', { count: 1, newAdmissions: 1, accumulated: 4, insideAfter: 4 }));
  await assertFails(setDoc(doc(db, `${eventPath}/analytics/door-forjado`), {
    kind: 'door', key: 'Acceso Principal', label: 'Acceso Principal', people: 999,
    entries: 999, exits: 0, reentries: 0, movements: 999, records: 999, updatedAt: new Date().toISOString()
  }));
});

rulesTest('aplica el horario con el tiempo del servidor', async () => {
  await environment.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), eventPath), {
      startsAt: new Date(Date.now() + 60_000).toISOString(),
      startsAtTimestamp: Timestamp.fromMillis(Date.now() + 60_000)
    }, { merge: true });
  });
  await assertFails(writeMovement(operatorDb(), 'log-fuera-horario'));
});

rulesTest('mantiene aisladas las escuelas', async () => {
  const stranger = environment.authenticatedContext('stranger', { email: 'stranger@example.com' }).firestore();
  await assertFails(getDoc(doc(stranger, studentPath)));
});

rulesTest('protege la nómina maestra y permite que los miembros la consulten', async () => {
  const path = `organizations/${organizationId}/studentDirectory/${studentId}`;
  await assertSucceeds(getDoc(doc(operatorDb(), path)));
  await assertFails(setDoc(doc(operatorDb(), path), {
    id: studentId, rut: '11.111.111-1', name: 'Nombre alterado', course: '1° A', updatedAt: new Date().toISOString()
  }));
  await assertSucceeds(setDoc(doc(adminDb(), path), {
    id: studentId, rut: '11.111.111-1', name: 'Nombre actualizado', course: '1° A', updatedAt: new Date().toISOString()
  }));
});

rulesTest('el administrador puede deshabilitar y reactivar una ficha antigua sin tocar su asistencia', async () => {
  await environment.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), studentPath), {
      studentId, maxCapacity: 2, enteredCount: 2, insideCount: 3
    });
  });
  const db = adminDb();
  const ref = doc(db, studentPath);
  await assertFails(setDoc(doc(operatorDb(), studentPath), { disabled: true }, { merge: true }));
  await assertFails(setDoc(ref, { disabled: true, enteredCount: 1 }, { merge: true }));
  await assertSucceeds(setDoc(ref, { disabled: true }, { merge: true }));
  assert.equal((await getDoc(ref)).data().disabled, true);
  await assertSucceeds(setDoc(ref, { disabled: false }, { merge: true }));
  assert.deepEqual((await getDoc(ref)).data(), {
    studentId, maxCapacity: 2, enteredCount: 2, insideCount: 3, disabled: false
  });
});

rulesTest('permite reducir cupos históricos sin alterar los ingresos', async () => {
  const paths = [studentPath, eventPath + '/families/' + familyId];
  await environment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    for (const path of paths) {
      await setDoc(doc(db, path), { maxCapacity: 8, enteredCount: 7, insideCount: 5 }, { merge: true });
    }
  });
  const admin = environment.authenticatedContext('admin-user', { email: 'admin@example.com' }).firestore();
  const operator = environment.authenticatedContext('operator-user', { email: 'operator@example.com' }).firestore();
  for (const path of paths) {
    await assertFails(setDoc(doc(operator, path), { maxCapacity: 2 }, { merge: true }));
    const ref = doc(admin, path);
    await assertSucceeds(setDoc(ref, { maxCapacity: 2 }, { merge: true }));
    const data = (await getDoc(ref)).data();
    assert.equal(data.maxCapacity, 2);
    assert.equal(data.enteredCount, 7);
    assert.equal(data.insideCount, 5);
    await assertFails(setDoc(ref, { enteredCount: 8 }, { merge: true }));
  }
});

rulesTest('permite cambiar cupos y unir estudiantes antiguos sin insideCount', async () => {
  const paths = [studentPath, eventPath + '/students/' + familyStudentId];
  await environment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, paths[0]), { studentId, maxCapacity: 4, enteredCount: 0 });
    await setDoc(doc(db, paths[1]), { studentId: familyStudentId, familyId, maxCapacity: 4, enteredCount: 0 });
  });
  const admin = environment.authenticatedContext('admin-user', { email: 'admin@example.com' }).firestore();
  await assertSucceeds(setDoc(doc(admin, studentPath), { maxCapacity: 2 }, { merge: true }));

  const targetId = 'FAM-UNION';
  const batch = writeBatch(admin);
  batch.set(doc(admin, eventPath + '/families/' + targetId), {
    id: targetId, maxCapacity: 4, enteredCount: 0, insideCount: 0,
    status: 'PENDIENTE', members: [studentId, familyStudentId]
  });
  for (const path of paths) batch.update(doc(admin, path), { familyId: targetId });
  batch.delete(doc(admin, eventPath + '/families/' + familyId));
  batch.set(doc(admin, eventPath + '/familyHistory/union'), { action: 'MERGE' });
  await assertSucceeds(batch.commit());
  for (const path of paths) assert.equal((await getDoc(doc(admin, path))).data().familyId, targetId);
});
