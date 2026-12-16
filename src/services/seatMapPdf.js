import { buildSeatLegend, formatSeatNumber, getAllSeats } from './seatingPolicy.js';
import { safeFilePart } from './qrArchive.js';

const landmarkColors = {
  stage: ['#e2e8f0', '#64748b', '#0f172a'],
  aisle: ['#fff7db', '#ca8a04', '#713f12'],
  entrance: ['#e0f2fe', '#0284c7', '#0c4a6e']
};

function buildFloorMap(floor, stage) {
  let nextRow = 60;
  const sections = floor.sections.map((section) => {
    const layout = section.layout;
    const size = layout?.seatSize || 27;
    const columns = Math.max(1, section.columns || 1);
    const gap = layout?.gap ?? 5;
    const left = layout?.x ?? 0;
    const top = layout?.y ?? nextRow;
    const width = layout?.width ?? columns * (size + gap) - gap;
    const sectionHeight = Math.ceil(section.seats.length / columns) * (size + gap);
    nextRow += sectionHeight + 34;
    const angle = (layout?.rotation || 0) * Math.PI / 180;
    const seats = section.seats.map((seat, index) => {
      const position = layout?.seatPositions?.[index]
        || { x: (index % columns) * (size + gap), y: Math.floor(index / columns) * (size + gap) };
      const dx = position.x + size / 2 - width / 2;
      const dy = position.y + size / 2 - sectionHeight / 2;
      const side = angle ? size * 0.8 : size;
      return {
        seat, size: side,
        x: left + width / 2 + dx * Math.cos(angle) - dy * Math.sin(angle) - side / 2,
        y: top + sectionHeight / 2 + dx * Math.sin(angle) + dy * Math.cos(angle) - side / 2
      };
    });
    return { code: section.code, name: section.name, seats };
  });
  const seats = sections.flatMap((section) => section.seats);
  const landmarks = (floor.layout?.landmarks || []).filter((item) => item.type !== 'court');
  if (!floor.layout && stage?.position && stage.position !== 'none') {
    const right = Math.max(...seats.map((seat) => seat.x + seat.size));
    const bottom = Math.max(...seats.map((seat) => seat.y + seat.size));
    const side = ['left', 'right'].includes(stage.position);
    landmarks.push({
      type: 'stage', label: stage.label,
      x: stage.position === 'left' ? -58 : stage.position === 'right' ? right + 20 : 0,
      y: side ? 60 : stage.position === 'bottom' ? bottom + 20 : 0,
      width: side ? 38 : right, height: side ? bottom - 60 : 32
    });
  }
  return { sections, seats, landmarks };
}

function drawFloor(pdf, floor, venue, assignments, event) {
  const { sections, seats, landmarks } = buildFloorMap(floor, venue.stage);
  const width = pdf.internal.pageSize.getWidth();
  const height = pdf.internal.pageSize.getHeight();
  const bounds = [
    ...seats.map(({ x, y, size }) => ({ x, y, width: size, height: size })),
    ...landmarks
  ].sort((a, b) => a.y - b.y);

  const legendItems = buildSeatLegend(seats.map(({ seat }) => seat), assignments);
  const legendRows = Math.min(6, Math.ceil(legendItems.length / 4));
  const gaps = [];
  const topBound = bounds[0].y;
  let bottom = topBound;
  for (const rect of bounds) {
    if (rect.y - bottom > 58) gaps.push({ end: rect.y, excess: rect.y - bottom - 58 });
    bottom = Math.max(bottom, rect.y + rect.height);
  }
  // Compacta zonas vacías para aprovechar una hoja horizontal sin alterar las filas.
  const compactY = (y) => y - gaps.reduce((sum, gap) => sum + (y >= gap.end ? gap.excess : 0), 0);
  const leftBound = Math.min(...bounds.map((rect) => rect.x));
  const mapWidth = Math.max(...bounds.map((rect) => rect.x + rect.width)) - leftBound;
  const mapHeight = compactY(bottom) - topBound;
  const scale = Math.min((width - 26) / mapWidth, (height - 65 - legendRows * 7) / mapHeight);
  const mapLeft = (width - mapWidth * scale) / 2;
  const mapTop = 34;
  const x = (value) => mapLeft + (value - leftBound) * scale;
  const y = (value) => mapTop + (compactY(value) - topBound) * scale;
  const centerText = (text, cx, cy, size, color = '#0f172a') => {
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(size);
    pdf.setTextColor(color);
    pdf.text(String(text), cx, cy, { align: 'center' });
  };

  const eventName = String(event?.name || 'Plano de asientos').replace(/\s+/g, ' ').trim();
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(18);
  const title = pdf.splitTextToSize(eventName, width - 24);
  pdf.setTextColor('#0f172a');
  pdf.text(title.slice(0, 2), width / 2, 12, { align: 'center' });
  centerText(floor.name, width / 2, 26, 10, '#475569');
  pdf.setFillColor('#f8fafc');
  pdf.setDrawColor('#cbd5e1');
  pdf.setLineWidth(0.25);
  pdf.roundedRect(mapLeft - 3, mapTop - 3, mapWidth * scale + 6, mapHeight * scale + 6, 2, 2, 'FD');

  for (const item of landmarks) {
    const [fill, stroke, ink] = landmarkColors[item.type] || landmarkColors.stage;
    const w = item.width * scale;
    const h = item.height * scale;
    const left = x(item.x);
    const top = y(item.y);
    pdf.setFillColor(fill);
    pdf.setDrawColor(stroke);
    pdf.rect(left, top, w, h, 'FD');
    const vertical = h > w * 1.8;
    const label = item.label || '';
    const size = Math.min(item.type === 'stage' ? 13 : 8, (vertical ? h : w) * 2.6 / Math.max(1, label.length) * 1.8);
    pdf.setTextColor(ink);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(size);
    pdf.text(label, left + w / 2, top + h / 2 + (vertical ? 0 : size * 0.12), { align: 'center', angle: vertical ? 90 : 0 });
  }

  for (const section of sections) {
    for (const { seat, x: seatX, y: seatY, size } of section.seats) {
      const color = assignments[seat.id]?.color || '#e2e8f0';
      const side = size * scale;
      const suffix = seat.row + '-' + formatSeatNumber(seat.number);
      const label = sections.length > 1 ? section.code + '-' + suffix : suffix;
      pdf.setFillColor(color);
      pdf.setDrawColor(color === '#e2e8f0' ? '#94a3b8' : color);
      pdf.roundedRect(x(seatX), y(seatY), side, side, Math.min(0.7, side / 4), Math.min(0.7, side / 4), 'FD');
      const light = /^#[0-9a-f]{6}$/i.test(color) && [1, 3, 5].reduce((sum, start, index) =>
        sum + parseInt(color.slice(start, start + 2), 16) * [0.299, 0.587, 0.114][index], 0) >= 155;
      const fontSize = Math.min(9, side * 4.5 / label.length);
      centerText(label, x(seatX) + side / 2, y(seatY) + side / 2 + fontSize * 0.12, fontSize, light ? '#0f172a' : '#ffffff');
    }
  }

  const drawLegend = (items, startY) => items.forEach(({ name, color, count }, index) => {
    const lx = 13 + (index % 4) * ((width - 26) / 4);
    const ly = startY + Math.floor(index / 4) * 7;
    pdf.setFillColor(color);
    pdf.setDrawColor(color === '#e2e8f0' ? '#94a3b8' : color);
    pdf.rect(lx, ly - 3, 4.5, 4.5, 'FD');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9);
    pdf.setTextColor('#1e293b');
    const line = pdf.splitTextToSize(name + ' (' + count + ')', (width - 26) / 4 - 9);
    pdf.text(line[0], lx + 7, ly, {});
  });
  drawLegend(legendItems.slice(0, 24), height - 12 - legendRows * 7);
  const hasIndividualAssignments = seats.some(({ seat }) => assignments[seat.id]?.ownerId);
  const footer = hasIndividualAssignments
    ? 'Fila y número según la etiqueta PDF · Plano esquemático'
    : 'Fila y número según la etiqueta PDF · Esta planta no tiene sillas asignadas a alumnos o familias';
  centerText(footer, width / 2, height - 6, 8, '#475569');
  for (let start = 24; start < legendItems.length; start += 100) {
    pdf.addPage();
    centerText('Leyenda · ' + floor.name, width / 2, 16, 14);
    drawLegend(legendItems.slice(start, start + 100), 27);
  }
}

function buildOwnerRows(seats, assignments, students) {
  const profiles = new Map(students.map((student) => [student.id, student]));
  const families = new Map();
  for (const student of students) {
    if (!student.familyId || !student.name) continue;
    const members = families.get(student.familyId) || [];
    members.push(student.name);
    families.set(student.familyId, members);
  }
  const groups = new Map();
  for (const seat of seats) {
    const assignment = assignments[seat.id];
    if (!assignment?.ownerId) continue;
    const { ownerId, ownerType, course } = assignment;
    const key = JSON.stringify([ownerType, ownerId, course]);
    const owner = groups.get(key);
    if (owner) {
      owner.codes.push(seat.label || seat.id);
      continue;
    }
    const members = ownerType === 'family' ? families.get(ownerId) : [];
    const name = ownerType === 'family'
      ? members?.join(' / ') || assignment.ownerName || 'Familia ' + ownerId
      : profiles.get(ownerId)?.name || assignment.ownerName || ownerId;
    groups.set(key, { name, course, codes: [seat.label || seat.id] });
  }
  return [...groups.values()].sort((a, b) => a.course.localeCompare(b.course, 'es', { numeric: true })
    || a.name.localeCompare(b.name, 'es'));
}

function drawOwnerList(pdf, rows, eventName, pendingSeats) {
  if (!rows.length) return;
  const width = pdf.internal.pageSize.getWidth();
  const height = pdf.internal.pageSize.getHeight();
  const columns = [12, 94, 137];
  const columnWidths = [77, 38, width - 150];
  const lineHeight = 4.2;
  const firstRow = 43;
  let y = firstRow;

  const newPage = () => {
    pdf.addPage();
    pdf.setTextColor('#0f172a');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(17);
    pdf.text('Asientos por alumno o familia', 12, 15);
    pdf.setFontSize(9);
    pdf.setFont('helvetica', 'normal');
    const subtitle = pdf.splitTextToSize(eventName, width - 24);
    pdf.text(subtitle.slice(0, 2), 12, 21);
    if (pendingSeats) {
      pdf.text(pendingSeats + ' sillas reservadas por curso aún pendientes de asignar.', 12, 32);
    }
    pdf.setFillColor('#e2e8f0');
    pdf.rect(10, 35, width - 20, 7, 'F');
    pdf.setFont('helvetica', 'bold');
    ['Alumno o familia', 'Curso', 'Códigos en las etiquetas'].forEach((label, index) => pdf.text(label, columns[index], 40));
    y = firstRow;
  };

  newPage();
  for (const row of rows) {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9);
    const values = [row.name, row.course, row.codes.join(', ')];
    const cells = values.map((value, index) => {
      pdf.setFont('helvetica', index === 2 ? 'bold' : 'normal');
      return pdf.splitTextToSize(String(value || ''), columnWidths[index]);
    });
    const lines = Math.max(...cells.map((cell) => cell.length));
    const maxLines = Math.floor((height - 12 - firstRow - 4) / lineHeight);
    for (let start = 0; start < lines; start += maxLines) {
      const rowHeight = Math.min(lines - start, maxLines) * lineHeight + 4;
      if (y + rowHeight > height - 12) newPage();
      cells.forEach((cell, index) => {
        pdf.setFont('helvetica', index === 2 ? 'bold' : 'normal');
        if (start >= cell.length) return;
        pdf.text(cell.slice(start, start + maxLines), columns[index], y + 4, { lineHeightFactor: lineHeight / (9 * 25.4 / 72) });
      });
      y += rowHeight;
      pdf.setDrawColor('#cbd5e1');
      pdf.setLineWidth(0.2);
      pdf.line(10, y, width - 10, y);
    }
  }
}

/** Genera el mapa del evento, con una hoja Carta horizontal por planta. */
export async function createSeatMapPdf({ venue, seatPlan, event, students = [] } = {}) {
  const floors = (venue?.floors || []).filter((floor) => floor.sections.some((section) => section.seats.length));
  if (!floors.length) throw new Error('El recinto no contiene asientos para exportar.');
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'letter', compress: true });
  pdf.setProperties({ title: 'Plano de asientos - ' + (event?.name || venue.name) });
  const assignments = seatPlan?.assignments || {};
  floors.forEach((floor, index) => {
    if (index) pdf.addPage();
    drawFloor(pdf, floor, venue, assignments, event);
  });
  const seats = getAllSeats(venue);
  const pending = seats.filter(({ id }) => assignments[id]?.course && !assignments[id]?.ownerId).length;
  drawOwnerList(pdf, buildOwnerRows(seats, assignments, students), event?.name || venue.name, pending);
  return new Uint8Array(pdf.output('arraybuffer'));
}

export async function downloadSeatMapPdf(input) {
  const pdf = await createSeatMapPdf(input);
  const url = URL.createObjectURL(new Blob([pdf], { type: 'application/pdf' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'Plano_asientos_' + safeFilePart(input.event?.name, 'Evento', 80).replace(/\s+/g, '_') + '_Carta.pdf';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

