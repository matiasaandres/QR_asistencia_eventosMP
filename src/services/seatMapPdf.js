import { buildSeatLegend, formatSeatNumber } from './seatingPolicy.js';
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

function buildOwnerNames(students) {
  const names = new Map();
  const families = new Map();
  for (const student of students) {
    if (!student.name) continue;
    names.set('student:' + student.id, student.name);
    if (!student.familyId) continue;
    const members = families.get(student.familyId) || [];
    members.push(student.name);
    families.set(student.familyId, members);
  }
  for (const [id, members] of families) names.set('family:' + id, members.join(' / '));
  return names;
}

function drawPlacementGuide(pdf, floors, assignments, students, eventName) {
  const columnsPerPage = 6;
  const rowsPerPage = 6;
  const names = buildOwnerNames(students);
  const width = pdf.internal.pageSize.getWidth();
  const height = pdf.internal.pageSize.getHeight();
  const gridLeft = 26;
  const gridTop = 45;
  const gap = 2;
  const cellHeight = 23;
  const text = (value, x, y, size, color, bold = false, options = {}) => {
    pdf.setFont('helvetica', bold ? 'bold' : 'normal');
    pdf.setFontSize(size);
    pdf.setTextColor(color);
    pdf.text(value, x, y, options);
  };

  for (const floor of floors) {
    for (const section of floor.sections) {
      const rows = [...new Set(section.seats.map((seat) => seat.row))];
      const numbers = [...new Set(section.seats.map((seat) => seat.number))].sort((a, b) => a - b);
      const byPosition = new Map(section.seats.map((seat) => [seat.row + ':' + seat.number, seat]));
      const aisles = section.layout?.aisles?.afterColumns || [];
      const boundaries = [0, ...[...new Set(aisles)].filter((index) => index > 0 && index < numbers.length).sort((a, b) => a - b), numbers.length];

      for (let block = 0; block < boundaries.length - 1; block += 1) {
        for (let start = boundaries[block]; start < boundaries[block + 1]; start += columnsPerPage) {
          const columns = numbers.slice(start, Math.min(start + columnsPerPage, boundaries[block + 1]));
          const cellWidth = (width - gridLeft - 12 - (columnsPerPage - 1) * gap) / columnsPerPage;

          for (let rowStart = 0; rowStart < rows.length; rowStart += rowsPerPage) {
            const pageRows = rows.slice(rowStart, rowStart + rowsPerPage);
            if (!pageRows.some((row) => columns.some((number) => assignments[byPosition.get(row + ':' + number)?.id]?.ownerId))) continue;
            pdf.addPage();
            text('Guía para pegar las etiquetas', 12, 14, 20, '#0f172a', true);
            text(eventName, 12, 21, 10, '#475569', false, { maxWidth: width - 24 });
            const range = 'Sillas ' + formatSeatNumber(columns[0]) + '–' + formatSeatNumber(columns.at(-1));
            const rowRange = pageRows.length === 1 ? 'Fila ' + pageRows[0] : 'Filas ' + pageRows[0] + '–' + pageRows.at(-1);
            text([floor.name, section.name, rowRange, range].join('   ·   '), 12, 32, 11, '#0f172a', true, { maxWidth: width - 24 });

            columns.forEach((number, index) => {
              const center = gridLeft + index * (cellWidth + gap) + cellWidth / 2;
              text(formatSeatNumber(number), center, gridTop - 3, 10, '#334155', true, { align: 'center' });
            });

            pageRows.forEach((row, rowIndex) => {
              const top = gridTop + rowIndex * (cellHeight + gap);
              text('Fila ' + row, 12, top + 12, 9, '#334155', true);
              columns.forEach((number, columnIndex) => {
                const seat = byPosition.get(row + ':' + number);
                if (!seat) return;
                const assignment = assignments[seat.id];
                const left = gridLeft + columnIndex * (cellWidth + gap);
                const color = assignment?.color || '#e2e8f0';
                pdf.setDrawColor('#cbd5e1');
                pdf.setFillColor(assignment ? '#ffffff' : '#f1f5f9');
                pdf.roundedRect(left, top, cellWidth, cellHeight, 1, 1, 'FD');
                pdf.setFillColor(color);
                pdf.rect(left + 0.6, top + 0.8, 2, cellHeight - 1.6, 'F');

                const inset = left + 4.5;
                const availableWidth = cellWidth - 7;
                const code = seat.label || seat.id;
                text(code, inset, top + 5, 10, '#0f172a', true, { maxWidth: availableWidth });
                const owner = assignment?.ownerId
                  ? names.get(assignment.ownerType + ':' + assignment.ownerId) || assignment.ownerName || assignment.ownerId
                  : assignment ? 'Por asignar' : 'Disponible';
                let size = 10;
                pdf.setFont('helvetica', assignment?.ownerId ? 'bold' : 'normal');
                pdf.setFontSize(size);
                let lines = pdf.splitTextToSize(owner, availableWidth);
                while (lines.length > 3 && size > 7) {
                  size -= 0.5;
                  pdf.setFontSize(size);
                  lines = pdf.splitTextToSize(owner, availableWidth);
                }
                if (lines.length > 3) {
                  let lastLine = lines[2].trimEnd();
                  while (pdf.getTextWidth(lastLine + '…') > availableWidth) lastLine = lastLine.slice(0, -1).trimEnd();
                  lines = [lines[0], lines[1], lastLine + '…'];
                }
                text(lines, inset, top + 10, size, assignment?.ownerId ? '#0f172a' : '#64748b', Boolean(assignment?.ownerId), { lineHeightFactor: 1 });
                if (assignment?.course) {
                  pdf.setFont('helvetica', 'normal');
                  pdf.setFontSize(7);
                  const courseSize = Math.min(7, 7 * availableWidth / pdf.getTextWidth(assignment.course));
                  text(assignment.course, inset, top + 20.5, courseSize, '#475569');
                }
              });
            });
            text('Haz coincidir el código en negrita con el de la etiqueta adhesiva.', 12, height - 10, 9, '#475569');
          }
        }
      }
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
  drawPlacementGuide(pdf, floors, assignments, students, event?.name || venue.name);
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

