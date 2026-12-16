import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addVenueElement,
  assignSeats,
  autoAssignCourseOwners,
  buildSeatOwners,
  buildSeatLegend,
  createCcbbVenue,
  createEmptySeatPlan,
  createGridVenue,
  createSchoolVenue,
  editVenueSettings,
  getVenueEditSettings,
  createVisualVenue,
  getAllSeats,
  moveVenueElement,
  getOwnersForCourse,
  getStudentSeats,
  normalizeVenue,
  releaseSeats,
  summarizeSeatPlan
} from '../src/services/seatingPolicy.js';

test('el plano CCBB separa plantas y genera asientos estables y únicos', () => {
  const venue = createCcbbVenue();
  const seats = getAllSeats(venue);
  assert.equal(venue.floors.length, 2);
  assert.equal(seats.length, 619);
  assert.equal(new Set(seats.map((seat) => seat.id)).size, seats.length);
  assert.ok(seats.every((seat) => seat.label && seat.floorId && seat.sectionId));
  assert.ok(venue.floors.every((floor) => floor.layout?.width && floor.layout?.height));
  assert.ok(venue.floors.every((floor) => floor.sections.every((section) => section.layout)));
  const posterior = venue.floors[0].sections.find((section) => section.id === 'planta-baja-posterior');
  assert.equal(posterior.layout.seatPositions.length, posterior.seats.length);
  assert.equal(new Set(posterior.layout.seatPositions.map((position) => `${position.x}:${position.y}`)).size, posterior.seats.length);
  assert.ok(posterior.layout.seatPositions.some((position) => position.x < 100));
  assert.ok(posterior.layout.seatPositions.some((position) => position.x > 400));
});

test('hidrata el plano espacial en recintos CCBB guardados anteriormente', () => {
  const current = createCcbbVenue();
  const legacy = {
    ...current,
    floors: current.floors.map(({ layout, ...floor }) => ({
      ...floor,
      sections: floor.sections.map(({ layout: sectionLayout, ...section }) => section)
    }))
  };
  const hydrated = normalizeVenue(legacy);
  assert.ok(hydrated.floors.every((floor) => floor.layout));
  assert.ok(hydrated.floors.every((floor) => floor.sections.every((section) => section.layout)));
  assert.deepEqual(getAllSeats(hydrated).map((seat) => seat.id), getAllSeats(current).map((seat) => seat.id));
});

test('cada escuela puede crear establecimientos adicionales con un plano simple', () => {
  const venue = createGridVenue({ name: 'Gimnasio Norte', rows: 4, seatsPerRow: 6 });
  assert.match(venue.id, /^gimnasio-norte-/);
  assert.equal(venue.seatCount, 24);
  assert.equal(venue.floors[0].sections[0].rows.length, 4);
});

test('crea un recinto visual con escenario, filas y columnas configurables', () => {
  const venue = createVisualVenue({
    name: 'Teatro Municipal',
    rows: 3,
    seatsPerRow: 4,
    rowLabelStyle: 'numbers',
    sectionName: 'Platea',
    stageLabel: 'Escenario principal',
    stagePosition: 'bottom'
  });
  assert.equal(venue.templateKey, 'visual-grid');
  assert.deepEqual(venue.stage, { label: 'Escenario principal', position: 'bottom' });
  assert.equal(venue.floors[0].sections[0].name, 'Platea');
  assert.deepEqual(venue.floors[0].sections[0].rows, ['1', '2', '3']);
  assert.equal(venue.seatCount, 12);
});

test('maqueta una multicancha con medidas, cancha, escenario y sillas dentro del espacio', () => {
  const venue = createSchoolVenue({ name: 'Multicancha escolar', spaceType: 'multicancha', widthMeters: 20,
    lengthMeters: 36, rows: 8, seatsPerRow: 12, stagePosition: 'top' });
  const floor = venue.floors[0];
  const section = floor.sections[0];
  assert.deepEqual(venue.dimensions, { widthMeters: 20, lengthMeters: 36 });
  assert.equal(venue.seatCount, 96);
  assert.ok(floor.layout.landmarks.some((item) => item.type === 'court'));
  assert.ok(floor.layout.landmarks.some((item) => item.type === 'stage'));
  assert.equal(section.layout.seatPositions.length, venue.seatCount);
  assert.ok(section.layout.seatPositions.every((point) => point.x >= 0 && point.y >= 0));
});

test('maqueta un comedor con mesas y conserva los asientos al normalizarlo', () => {
  const venue = createSchoolVenue({ name: 'Comedor', spaceType: 'comedor', widthMeters: 14,
    lengthMeters: 20, rows: 5, seatsPerRow: 8, stagePosition: 'none' });
  assert.ok(venue.floors[0].layout.landmarks.some((item) => item.type === 'tables'));
  assert.equal(venue.floors[0].layout.landmarks.filter((item) => item.type === 'tables').length, 3);
  assert.equal(venue.floors[0].layout.landmarks.some((item) => item.type === 'stage'), false);
  assert.deepEqual(getAllSeats(normalizeVenue(venue)).map((seat) => seat.id), getAllSeats(venue).map((seat) => seat.id));
  assert.throws(() => createSchoolVenue({ name: 'Pequeño', widthMeters: 5, lengthMeters: 5, rows: 30, seatsPerRow: 30 }), /necesitas al menos/);
});

test('puede ubicar el mismo bloque de sillas a diferentes lados sin cambiar sus identificadores', () => {
  const common = { name: 'Patio central', spaceType: 'patio', widthMeters: 20, lengthMeters: 25, rows: 4, seatsPerRow: 6 };
  const left = createSchoolVenue({ ...common, chairPosition: 'left' });
  const right = createSchoolVenue({ ...common, chairPosition: 'right' });
  assert.ok(left.floors[0].sections[0].layout.x < right.floors[0].sections[0].layout.x);
  assert.deepEqual(getAllSeats(left).map((seat) => seat.id), getAllSeats(right).map((seat) => seat.id));
});

test('agrega escenario y pasillos desde la paleta y conserva los asientos', () => {
  const venue = createSchoolVenue({ name: 'Patio editable', widthMeters: 25, lengthMeters: 32,
    rows: 6, seatsPerRow: 10, verticalAisles: 0, horizontalAisles: 0, stagePosition: 'none' });
  const floorId = venue.floors[0].id;
  const withStage = addVenueElement(venue, floorId, 'stage', 250, 10);
  const withVertical = addVenueElement(withStage, floorId, 'vertical-aisle', 450, 280);
  const withHorizontal = addVenueElement(withVertical, floorId, 'horizontal-aisle', 350, 420);
  assert.equal(withHorizontal.floors[0].layout.landmarks.filter((item) => item.type === 'stage').length, 1);
  assert.equal(withHorizontal.floors[0].layout.landmarks.filter((item) => item.type === 'aisle').length, 2);
  assert.equal(withHorizontal.floors[0].sections[0].layout.aisles.afterColumns.length, 1);
  assert.equal(withHorizontal.floors[0].sections[0].layout.aisles.afterRows.length, 1);
  assert.deepEqual(getAllSeats(withHorizontal).map((seat) => seat.id), getAllSeats(venue).map((seat) => seat.id));
  assert.throws(() => addVenueElement(withHorizontal, floorId, 'stage', 250, 10), /Ya existe/);
});

test('distribuye varios pasillos verticales y transversales sin crear asientos encima', () => {
  const venue = createSchoolVenue({ name: 'Multicancha con pasillos', widthMeters: 25, lengthMeters: 36,
    rows: 8, seatsPerRow: 12, verticalAisles: 2, horizontalAisles: 2, aisleWidthMeters: 1.5, stagePosition: 'top' });
  const layout = venue.floors[0].sections[0].layout;
  assert.deepEqual(layout.aisles.afterColumns, [4, 8]);
  assert.deepEqual(layout.aisles.afterRows, [3, 5]);
  assert.equal(venue.floors[0].layout.landmarks.filter((item) => item.type === 'aisle').length, 4);
  assert.ok(layout.seatPositions[4].x - layout.seatPositions[3].x > layout.seatSize + layout.aisles.columnGap);
  assert.ok(layout.seatPositions[3 * 12].y - layout.seatPositions[2 * 12].y > layout.seatSize + layout.aisles.rowGap);
  const obstacles = venue.floors[0].layout.landmarks.filter((item) => item.type !== 'court');
  for (const obstacle of obstacles) {
    for (const seat of layout.seatPositions) {
      const seatX = layout.x + seat.x;
      const seatY = layout.y + seat.y;
      assert.equal(obstacle.x < seatX + layout.seatSize && obstacle.x + obstacle.width > seatX
        && obstacle.y < seatY + layout.seatSize + 4 && obstacle.y + obstacle.height > seatY,
      false, `${obstacle.label} se superpone a una silla`);
    }
  }
});

test('realinea pasillos de recintos guardados con el bloque de sillas', () => {
  const current = createSchoolVenue({ name: 'Salón guardado', widthMeters: 20, lengthMeters: 28,
    rows: 6, seatsPerRow: 8, horizontalAisles: 1 });
  const legacy = structuredClone(current);
  const marker = legacy.floors[0].layout.landmarks.find((item) => item.id === 'pasillo-horizontal-1');
  marker.y -= 4;
  const restored = normalizeVenue(legacy);
  assert.equal(restored.floors[0].layout.landmarks.find((item) => item.id === marker.id).y, marker.y + 4);
  assert.deepEqual(getAllSeats(restored).map((seat) => seat.id), getAllSeats(current).map((seat) => seat.id));
});

test('arrastra un pasillo a otro hueco y mueve las sillas sin alterar sus IDs', () => {
  const original = createSchoolVenue({ name: 'Gimnasio', spaceType: 'gimnasio', widthMeters: 24,
    lengthMeters: 32, rows: 6, seatsPerRow: 8, verticalAisles: 2, horizontalAisles: 1, stagePosition: 'top' });
  const floor = original.floors[0];
  const section = floor.sections[0];
  const moved = moveVenueElement(original, floor.id, 'pasillo-vertical-1', section.layout.x + section.layout.seatSize * 6, 0);
  assert.notDeepEqual(moved.floors[0].sections[0].layout.aisles.afterColumns, section.layout.aisles.afterColumns);
  assert.deepEqual(getAllSeats(moved).map((seat) => seat.id), getAllSeats(original).map((seat) => seat.id));
  assert.deepEqual(original.floors[0].sections[0].layout.aisles.afterColumns, [3, 5]);
  const stage = floor.layout.landmarks.find((item) => item.type === 'stage');
  assert.throws(() => moveVenueElement(original, floor.id, stage.id, section.layout.x, section.layout.y), /fuera del bloque/);
});

test('asigna y libera varios asientos por curso y familia', () => {
  const venue = createGridVenue({ name: 'Auditorio', rows: 2, seatsPerRow: 4 });
  const seatIds = getAllSeats(venue).slice(0, 3).map((seat) => seat.id);
  const empty = createEmptySeatPlan('evento-1', venue);
  const assigned = assignSeats(empty, seatIds, {
    course: '2° básico', color: '#dc2626', ownerType: 'family', ownerId: 'FAM-01', ownerName: 'Familia FAM-01'
  });
  assert.equal(summarizeSeatPlan(assigned, venue).withOwner, 3);
  assert.equal(getStudentSeats({ id: 'A-1', familyId: 'FAM-01' }, assigned, venue).length, 3);
  assert.equal(summarizeSeatPlan(releaseSeats(assigned, [seatIds[0]]), venue).assigned, 2);
});

test('consolida hermanos como una sola familia y conserva alumnos individuales', () => {
  const owners = buildSeatOwners([
    { id: 'A', name: 'Ana', course: '1°', familyId: 'F1', familyMaxCapacity: 4 },
    { id: 'B', name: 'Beto', course: '1°', familyId: 'F1', familyMaxCapacity: 4 },
    { id: 'C', name: 'Carla', course: '2°', maxCapacity: 2 }
  ]);
  assert.equal(owners.length, 2);
  assert.equal(owners.find((owner) => owner.type === 'family').members.length, 2);
  assert.equal(owners.find((owner) => owner.type === 'student').capacity, 2);
});

test('filtra la nómina por curso incluyendo familias con hermanos en cursos distintos', () => {
  const owners = buildSeatOwners([
    { id: 'A', name: 'Ana', course: '1°', familyId: 'F1', familyMaxCapacity: 2 },
    { id: 'B', name: 'Beto', course: '2°', familyId: 'F1', familyMaxCapacity: 2 },
    { id: 'C', name: 'Carla', course: '2°', maxCapacity: 1 }
  ]);
  assert.equal(getOwnersForCourse(owners, '1°').length, 1);
  assert.equal(getOwnersForCourse(owners, '2°').length, 2);
});

test('distribuye automáticamente los cupos reservados sin tocar otros cursos', () => {
  const venue = createGridVenue({ name: 'Teatro', rows: 2, seatsPerRow: 5 });
  const seatIds = getAllSeats(venue).map((seat) => seat.id);
  const empty = createEmptySeatPlan('evento-auto', venue);
  const reservedForCourse = assignSeats(empty, seatIds.slice(0, 5), { course: '3°', color: '#2563eb' });
  const mixedPlan = assignSeats(reservedForCourse, [seatIds[5]], { course: '4°', color: '#dc2626' });
  const owners = [
    { id: 'A', type: 'student', name: 'Ana', capacity: 1 },
    { id: 'F1', type: 'family', name: 'Familia F1', capacity: 3 },
    { id: 'B', type: 'student', name: 'Beto', capacity: 2 }
  ];
  const result = autoAssignCourseOwners(mixedPlan, '3°', owners);
  assert.equal(result.assignedOwners, 2);
  assert.equal(result.assignedSeats, 4);
  assert.equal(result.pendingOwners, 1);
  assert.equal(result.remainingSeats, 1);
  assert.equal(result.plan.assignments[seatIds[5]].course, '4°');
  assert.equal(Object.values(result.plan.assignments).filter((assignment) => assignment.ownerId === 'F1').length, 3);
});

test('completa cupos parciales y no duplica una familia ya asignada en otro curso', () => {
  const venue = createGridVenue({ name: 'Salón', rows: 2, seatsPerRow: 4 });
  const seatIds = getAllSeats(venue).map((seat) => seat.id);
  let plan = createEmptySeatPlan('evento-familia', venue);
  plan = assignSeats(plan, [seatIds[0]], { course: '1°', color: '#2563eb', ownerType: 'family', ownerId: 'F1', ownerName: 'Familia F1' });
  plan = assignSeats(plan, seatIds.slice(1, 5), { course: '2°', color: '#dc2626' });
  const owners = [
    { id: 'F1', type: 'family', name: 'Familia F1', capacity: 2 },
    { id: 'A', type: 'student', name: 'Ana', capacity: 2 }
  ];
  const result = autoAssignCourseOwners(plan, '2°', owners);
  assert.equal(result.assignedOwners, 2);
  assert.equal(result.assignedSeats, 3);
  assert.equal(result.pendingOwners, 0);
  assert.equal(Object.values(result.plan.assignments).filter((assignment) => assignment.ownerId === 'F1').length, 2);
  assert.equal(Object.values(result.plan.assignments).filter((assignment) => assignment.ownerId === 'A').length, 2);
});

test('un evento puede funcionar sin establecimiento ni plano de asientos', () => {
  const plan = createEmptySeatPlan('evento-sin-recinto');
  assert.equal(plan.venueId, '');
  assert.equal(plan.venueName, '');
  assert.deepEqual(plan.assignments, {});
  assert.deepEqual(summarizeSeatPlan(plan, null), { total: 0, assigned: 0, withOwner: 0, available: 0, courses: 0 });
});

test('agrupa variantes del curso y cuenta una sola vez el cupo de dos hermanos', () => {
  const students = Array.from({ length: 23 }, (_, index) => ({
    id: String(index), name: 'Alumno ' + index, course: index % 2 ? '1º A' : '1° A',
    maxCapacity: 2, ...(index < 2 ? { familyId: 'FAM-1', familyMaxCapacity: 2 } : {})
  }));
  const owners = getOwnersForCourse(buildSeatOwners(students), '1° A');
  assert.equal(owners.length, 22);
  assert.equal(owners.filter((owner) => owner.type === 'family').length, 1);
  assert.equal(owners.reduce((total, owner) => total + owner.capacity, 0), 44);
});

test('distribuye asientos reservados con otra escritura del mismo curso', () => {
  const venue = createGridVenue({ name: 'Salón', rows: 2, seatsPerRow: 4 });
  const [seat] = getAllSeats(venue);
  const plan = assignSeats(createEmptySeatPlan('evento', venue), [seat.id], { course: '1º A' });
  const result = autoAssignCourseOwners(plan, '1° A', [
    { id: 'A', type: 'student', name: 'Ana', capacity: 1 }
  ]);
  assert.equal(result.plan.assignments[seat.id].ownerId, 'A');
});

test('la leyenda cuenta reservas por curso y color, y las sillas disponibles de la planta', () => {
  const seats = ['A-01', 'A-02', 'A-03', 'A-04'].map((id) => ({ id }));
  const assignments = {
    'A-01': { course: 'Kínder A', color: '#dc2626' },
    'A-02': { course: 'Kínder A', color: '#dc2626', ownerId: 'alumno' },
    'A-03': { course: 'Kínder B', color: '#2563eb' },
    'B-01': { course: 'Kínder B', color: '#2563eb' }
  };
  assert.deepEqual(buildSeatLegend(seats, assignments).map(({ name, color, count }) => [name, color, count]), [
    ['Kínder A', '#dc2626', 2],
    ['Kínder B', '#2563eb', 1],
    ['Disponible', '#e2e8f0', 1]
  ]);
});

test('editar un recinto conserva su identidad y los códigos de las sillas que permanecen', () => {
  const venue = createSchoolVenue({
    name: 'Multicancha', widthMeters: 20, lengthMeters: 36, rows: 6, seatsPerRow: 12,
    chairPosition: 'bottom', stagePosition: 'top'
  });
  const settings = getVenueEditSettings(venue);
  assert.equal(settings.chairPosition, 'bottom');
  const renamed = editVenueSettings(venue, { ...settings, name: 'Multicancha principal' });
  assert.equal(renamed.id, venue.id);
  assert.deepEqual(renamed.floors, venue.floors);
  const expanded = editVenueSettings(venue, { ...settings, widthMeters: 24, rows: 7 });
  assert.equal(expanded.id, venue.id);
  assert.equal(expanded.createdAt, venue.createdAt);
  assert.equal(getAllSeats(expanded).length, 84);
  const codes = new Set(getAllSeats(expanded).map((seat) => seat.id));
  assert.ok(getAllSeats(venue).every((seat) => codes.has(seat.id)));
});
