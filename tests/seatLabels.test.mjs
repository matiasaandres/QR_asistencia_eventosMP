import test from 'node:test';
import { createSeatMapPdf } from '../src/services/seatMapPdf.js';
import assert from 'node:assert/strict';
import { assignSeats, createEmptySeatPlan, createGridVenue, getAllSeats } from '../src/services/seatingPolicy.js';
import { buildSeatLabelRecords, createSeatLabelsPdf } from '../src/services/seatLabels.js';

test('genera etiquetas para todos los asientos o solo los asignados', () => {
  const venue = createGridVenue({ name: 'Gimnasio', rows: 2, seatsPerRow: 4 });
  const plan = assignSeats(createEmptySeatPlan('evento', venue), getAllSeats(venue).slice(0, 2).map((seat) => seat.id), {
    course: '3° A', color: '#2563eb', ownerId: 'A-1', ownerType: 'student', ownerName: 'Ana'
  });
  assert.equal(buildSeatLabelRecords({ venue, seatPlan: plan }).length, 8);
  assert.equal(buildSeatLabelRecords({ venue, seatPlan: plan, assignedOnly: true }).length, 2);
});

test('crea un PDF A4 paginado de etiquetas adhesivas', async () => {
  const venue = createGridVenue({ name: 'Teatro', rows: 5, seatsPerRow: 6 });
  const bytes = await createSeatLabelsPdf({ venue, seatPlan: createEmptySeatPlan('evento', venue), event: { name: 'Gala' } });
  const text = Buffer.from(bytes).toString('latin1');
  assert.equal(text.slice(0, 5), '%PDF-');
  assert.equal((text.match(/\/Type\s*\/Page\b/g) || []).length, 2);
});

test('exporta el plano en Carta horizontal con una página por planta', async () => {
  const venue = createGridVenue({ name: 'Teatro', rows: 2, seatsPerRow: 4 });
  venue.floors.push({ ...venue.floors[0], name: 'Segundo piso' });
  const bytes = await createSeatMapPdf({ venue, seatPlan: createEmptySeatPlan('evento', venue) });
  const text = Buffer.from(bytes).toString('latin1');
  const mediaBoxes = [...text.matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)];
  assert.deepEqual(mediaBoxes.map((match) => match.slice(1).map(Number)), [[792, 612], [792, 612]]);
});
