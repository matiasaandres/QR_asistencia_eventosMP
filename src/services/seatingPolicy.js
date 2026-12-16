/**
 * Modelo de establecimientos, plantas, asientos y asignaciones por evento.
 * Las funciones de este archivo son puras para permitir pruebas y previsualizar
 * cambios antes de persistirlos.
 */

import { normalizeCourseKey } from './coursePolicy.js';

export const SEAT_COLORS = [
  '#2563eb', '#dc2626', '#16a34a', '#ca8a04', '#9333ea',
  '#db2777', '#0891b2', '#65a30d', '#ea580c', '#475569'
];

/** Posiciones permitidas para el escenario del recinto. */
export const STAGE_POSITIONS = ['top', 'bottom', 'left', 'right', 'none'];

export const SCHOOL_SPACE_TYPES = [
  { id: 'multicancha', label: 'Multicancha', width: 20, length: 36, rows: 8, seatsPerRow: 12, stage: 'top' },
  { id: 'casino', label: 'Casino', width: 18, length: 24, rows: 6, seatsPerRow: 10, stage: 'none' },
  { id: 'comedor', label: 'Comedor', width: 14, length: 20, rows: 5, seatsPerRow: 8, stage: 'none' },
  { id: 'gimnasio', label: 'Gimnasio o auditorio', width: 24, length: 32, rows: 10, seatsPerRow: 14, stage: 'top' },
  { id: 'patio', label: 'Patio o espacio abierto', width: 20, length: 25, rows: 8, seatsPerRow: 10, stage: 'top' }
];
export const CHAIR_POSITIONS = ['center', 'top', 'bottom', 'left', 'right'];

/** Distribuye pasillos entre sillas o filas, sin colocar ninguno en los bordes. */
export function getEvenAisleBreaks(items, count) {
  return Array.from({ length: count }, (_, index) => Math.round((index + 1) * items / (count + 1)));
}

/**
 * Distribución espacial del Centro Cultural CCBB. Las medidas son coordenadas
 * lógicas (no píxeles de pantalla) para conservar la relación entre escenario,
 * pasillos, escaleras y bloques en cualquier nivel de zoom.
 */
const CCBB_SPATIAL_LAYOUT = {
  'planta-baja': {
    width: 1120,
    height: 690,
    landmarks: [
      { id: 'escenario', type: 'stage', label: 'ESCENARIO', x: 245, y: 18, width: 630, height: 68 },
      { id: 'pasillo-central', type: 'aisle', label: 'Pasillo central', x: 400, y: 520, width: 320, height: 125 }
    ],
    sections: {
      'planta-baja-lateral-izquierdo': { x: 28, y: 130, width: 190, rotation: 8, seatSize: 23, gap: 5 },
      'planta-baja-central': { x: 286, y: 118, width: 550, rotation: 0, seatSize: 24, gap: 5 },
      'planta-baja-lateral-derecho': { x: 910, y: 130, width: 165, rotation: -9, seatSize: 23, gap: 5 },
      // El inventario histórico conserva 12 IDs. Visualmente se muestran como
      // dos grupos de 3 × 2, respetando la separación lateral del plano base.
      'planta-baja-posterior': {
        x: 300,
        y: 530,
        width: 520,
        rotation: 0,
        seatSize: 24,
        gap: 7,
        seatPositions: [
          { x: 0, y: 0 }, { x: 31, y: 0 }, { x: 62, y: 0 },
          { x: 420, y: 0 }, { x: 451, y: 0 }, { x: 482, y: 0 },
          { x: 0, y: 35 }, { x: 31, y: 35 }, { x: 62, y: 35 },
          { x: 420, y: 35 }, { x: 451, y: 35 }, { x: 482, y: 35 }
        ]
      }
    }
  },
  'planta-alta': {
    width: 1120,
    height: 720,
    landmarks: [
      { id: 'escalera-izquierda', type: 'stairs', label: 'ESCALERAS', x: 150, y: 505, width: 165, height: 125 },
      { id: 'escalera-derecha', type: 'stairs', label: 'ESCALERAS', x: 795, y: 505, width: 165, height: 125 }
    ],
    sections: {
      'planta-alta-ala-izquierda': { x: 26, y: 95, width: 120, rotation: 0, seatSize: 23, gap: 5 },
      'planta-alta-bloque-izquierdo': { x: 180, y: 95, width: 330, rotation: 0, seatSize: 23, gap: 5 },
      'planta-alta-bloque-derecho': { x: 590, y: 95, width: 330, rotation: 0, seatSize: 23, gap: 5 },
      'planta-alta-ala-derecha': { x: 970, y: 95, width: 120, rotation: 0, seatSize: 23, gap: 5 },
      'planta-alta-posterior-izquierdo': { x: 340, y: 560, width: 205, rotation: 0, seatSize: 23, gap: 6 },
      'planta-alta-posterior-derecho': { x: 565, y: 560, width: 205, rotation: 0, seatSize: 23, gap: 6 }
    }
  }
};

/** Convierte un nombre en un identificador seguro y acotado.
 * @param {unknown} value Valor original.
 * @param {string} fallback Identificador alternativo.
 * @returns {string} Identificador normalizado.
 */
const cleanId = (value, fallback = 'item') => String(value || fallback)
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-|-$/g, '')
  .slice(0, 60) || fallback;

export function formatSeatNumber(number) {
  return String(number).padStart(2, '0');
}

/** Crea una sección de asientos a partir de filas y columnas.
 * @param {object} input Definición de piso, sección y dimensiones.
 * @returns {object} Sección con sus asientos.
 */
function createSection({ floorId, floorCode, id, code, name, rows, seatsPerRow }) {
  const sectionId = `${floorId}-${id}`;
  const seats = rows.flatMap((row) => Array.from({ length: seatsPerRow }, (_, index) => {
    const number = index + 1;
    const label = `${floorCode}-${code}-${row}-${formatSeatNumber(number)}`;
    return {
      id: cleanId(label),
      label,
      floorId,
      sectionId,
      row: String(row),
      number
    };
  }));
  return { id: sectionId, code, name, columns: seatsPerRow, rows: rows.map(String), seats };
}

/** Genera etiquetas numéricas de filas.
 * @param {number} count Cantidad de etiquetas.
 * @param {number} start Valor inicial.
 * @returns {Array<string>} Etiquetas generadas.
 */
function range(count, start = 1) {
  return Array.from({ length: count }, (_, index) => String(index + start));
}

/** Genera etiquetas alfabéticas de filas.
 * @param {number} count Cantidad de etiquetas.
 * @param {number} start Posición inicial.
 * @returns {Array<string>} Etiquetas generadas.
 */
function alphabet(count, start = 0) {
  /** Convierte una posición en una etiqueta alfabética de Excel.
   * @param {number} position Posición cero basada.
   * @returns {string} Etiqueta alfabética.
   */
  const labelFor = (position) => {
    let value = position + 1;
    let label = '';
    while (value > 0) {
      value -= 1;
      label = String.fromCharCode(65 + (value % 26)) + label;
      value = Math.floor(value / 26);
    }
    return label;
  };
  return Array.from({ length: count }, (_, index) => labelFor(start + index));
}

/** Crea un piso con sus secciones normalizadas.
 * @param {string} id Identificador del piso.
 * @param {string} code Código visible.
 * @param {string} name Nombre del piso.
 * @param {Array<object>} sectionDefinitions Definiciones de secciones.
 * @returns {object} Piso construido.
 */
function createFloor(id, code, name, sectionDefinitions, layout = null) {
  return {
    id,
    code,
    name,
    ...(layout ? {
      layout: {
        width: layout.width,
        height: layout.height,
        landmarks: layout.landmarks || []
      }
    } : {}),
    sections: sectionDefinitions.map((section) => createSection({
      floorId: id,
      floorCode: code,
      ...section
    })).map((section) => ({
      ...section,
      ...(layout?.sections?.[section.id] ? { layout: layout.sections[section.id] } : {})
    }))
  };
}

/** Construye el establecimiento estándar del Centro Cultural CCBB.
 * @returns {object} Establecimiento con pisos y asientos.
 */
export function createCcbbVenue() {
  const floors = [
    createFloor('planta-baja', 'PB', 'Planta baja', [
      { id: 'lateral-izquierdo', code: 'LI', name: 'Lateral izquierdo', rows: range(13), seatsPerRow: 6 },
      { id: 'central', code: 'CEN', name: 'Sector central', rows: range(10), seatsPerRow: 18 },
      { id: 'lateral-derecho', code: 'LD', name: 'Lateral derecho', rows: alphabet(13), seatsPerRow: 5 },
      { id: 'posterior', code: 'POS', name: 'Posterior escenario', rows: ['A', 'B'], seatsPerRow: 6 }
    ], CCBB_SPATIAL_LAYOUT['planta-baja']),
    createFloor('planta-alta', 'PA', 'Planta alta', [
      { id: 'ala-izquierda', code: 'AI', name: 'Ala izquierda', rows: range(10), seatsPerRow: 4 },
      { id: 'bloque-izquierdo', code: 'BI', name: 'Bloque central izquierdo', rows: range(8), seatsPerRow: 11 },
      { id: 'bloque-derecho', code: 'BD', name: 'Bloque central derecho', rows: range(8), seatsPerRow: 11 },
      { id: 'ala-derecha', code: 'AD', name: 'Ala derecha', rows: range(10), seatsPerRow: 4 },
      { id: 'posterior-izquierdo', code: 'PI', name: 'Posterior izquierdo', rows: ['A', 'B'], seatsPerRow: 7 },
      { id: 'posterior-derecho', code: 'PD', name: 'Posterior derecho', rows: ['A', 'B'], seatsPerRow: 7 }
    ], CCBB_SPATIAL_LAYOUT['planta-alta'])
  ];
  return normalizeVenue({
    id: 'centro-cultural-ccbb-2026',
    name: 'Centro Cultural CCBB',
    description: 'Plano 2026 · escenario, planta baja y planta alta',
    templateKey: 'ccbb-2026',
    floors
  });
}

/** Construye un establecimiento rectangular configurable.
 * @param {{name: string, rows?: number, seatsPerRow?: number}} input Dimensiones y nombre.
 * @returns {object} Establecimiento normalizado.
 */
export function createGridVenue({ name, rows = 8, seatsPerRow = 10 }) {
  return createVisualVenue({ name, rows, seatsPerRow });
}

/**
 * Construye un recinto visual configurable con escenario, filas y columnas.
 * @param {{name: string, rows?: number, seatsPerRow?: number, rowLabelStyle?: 'letters'|'numbers', sectionName?: string, stageLabel?: string, stagePosition?: string}} input Configuración visual.
 * @returns {object} Recinto normalizado listo para guardar.
 */
export function createVisualVenue({
  name,
  rows = 8,
  seatsPerRow = 10,
  rowLabelStyle = 'letters',
  sectionName = 'Sector general',
  stageLabel = 'Escenario',
  stagePosition = 'top'
}) {
  const safeRows = Math.trunc(Math.min(30, Math.max(1, Number(rows) || 8)));
  const safeSeats = Math.trunc(Math.min(30, Math.max(1, Number(seatsPerRow) || 10)));
  const id = `${cleanId(name, 'establecimiento')}-${Date.now().toString(36)}`;
  const rowsList = rowLabelStyle === 'numbers' ? range(safeRows) : alphabet(safeRows);
  const safeStagePosition = STAGE_POSITIONS.includes(stagePosition) ? stagePosition : 'top';
  return normalizeVenue({
    id,
    name: String(name || 'Nuevo establecimiento').trim(),
    description: `${safeRows} filas · ${safeSeats} columnas · ${safeStagePosition === 'none' ? 'sin escenario' : 'escenario ' + safeStagePosition}`,
    templateKey: 'visual-grid',
    stage: {
      label: String(stageLabel || 'Escenario').trim().slice(0, 60),
      position: safeStagePosition
    },
    floors: [createFloor('principal', 'P', 'Planta principal', [
      { id: 'general', code: 'GEN', name: String(sectionName || 'Sector general').trim().slice(0, 80), rows: rowsList, seatsPerRow: safeSeats }
    ])]
  });
}

/** Crea un plano escolar a escala proporcional con sillas y elementos de referencia. */
export function createSchoolVenue({ name, spaceType = 'multicancha', widthMeters, lengthMeters,
  rows = 8, seatsPerRow = 10, rowLabelStyle = 'letters', sectionName = 'Sillas',
  stageLabel = 'Escenario', stagePosition = 'none', chairPosition = 'center', showCourt, showTables,
  verticalAisles = 1, horizontalAisles = 0, aisleWidthMeters = 1.2 } = {}) {
  const type = SCHOOL_SPACE_TYPES.find((item) => item.id === spaceType) || SCHOOL_SPACE_TYPES[0];
  const width = Number(widthMeters);
  const length = Number(lengthMeters);
  if (!Number.isFinite(width) || !Number.isFinite(length) || width < 5 || width > 150 || length < 5 || length > 150) {
    throw new Error('Indica ancho y largo entre 5 y 150 metros.');
  }
  const safeRows = Math.trunc(Number(rows));
  const safeColumns = Math.trunc(Number(seatsPerRow));
  if (!Number.isFinite(safeRows) || !Number.isFinite(safeColumns) || safeRows < 1 || safeRows > 30 || safeColumns < 1 || safeColumns > 30) {
    throw new Error('Configura entre 1 y 30 filas y entre 1 y 30 sillas por fila.');
  }
  const verticalCount = Number(verticalAisles);
  const horizontalCount = Number(horizontalAisles);
  const aisleMeters = Number(aisleWidthMeters);
  if (!Number.isInteger(verticalCount) || verticalCount < 0 || verticalCount > 4 || verticalCount >= safeColumns
    || !Number.isInteger(horizontalCount) || horizontalCount < 0 || horizontalCount > 3 || horizontalCount >= safeRows) {
    throw new Error('Los pasillos deben quedar entre sillas o filas. Reduce su cantidad para esta distribución.');
  }
  if (!Number.isFinite(aisleMeters) || aisleMeters < 0.8 || aisleMeters > 4) {
    throw new Error('El ancho de cada pasillo debe estar entre 0,8 y 4 metros.');
  }
  const safeStage = STAGE_POSITIONS.includes(stagePosition) ? stagePosition : 'none';
  const court = showCourt ?? spaceType === 'multicancha';
  const tables = showTables ?? (spaceType === 'casino' || spaceType === 'comedor');
  const minimumWidth = Math.ceil((safeColumns * 0.7 + verticalCount * aisleMeters
    + (tables ? 3 : 0) + (safeStage === 'left' || safeStage === 'right' ? 3 : 0) + 2) * 10) / 10;
  const minimumLength = Math.ceil((safeRows * 1.0 + horizontalCount * aisleMeters
    + (safeStage === 'top' || safeStage === 'bottom' ? 3 : 0) + 2) * 10) / 10;
  if (width < minimumWidth || length < minimumLength) {
    throw new Error(`Para esta distribución necesitas al menos ${minimumWidth} m de ancho y ${minimumLength} m de largo. Reduce sillas o aumenta las medidas.`);
  }
  const mapWidth = 840;
  const mapHeight = Math.round(Math.min(1060, Math.max(470, mapWidth * length / width)));
  const stageTop = safeStage === 'top' ? 82 : 0;
  const stageBottom = safeStage === 'bottom' ? 82 : 0;
  const stageSide = safeStage === 'left' || safeStage === 'right' ? 94 : 0;
  const tableSide = tables ? 172 : 0;
  const seatX = 40 + (safeStage === 'left' ? stageSide : 0) + (tables ? tableSide : 0);
  const seatY = 48 + stageTop;
  const seatWidth = mapWidth - seatX - 40 - (safeStage === 'right' ? stageSide : 0);
  const seatHeight = mapHeight - seatY - 44 - stageBottom;
  const columnGap = 5;
  const rowGap = 7;
  const aisle = Math.max(18, Math.round(aisleMeters * mapWidth / width));
  const rowAisle = Math.max(18, Math.round(aisleMeters * mapHeight / length));
  const columnBreaks = getEvenAisleBreaks(safeColumns, verticalCount);
  const rowBreaks = getEvenAisleBreaks(safeRows, horizontalCount);
  const seatSize = Math.max(12, Math.min(28,
    Math.floor((seatWidth - (safeColumns - 1) * columnGap - verticalCount * aisle) / safeColumns),
    Math.floor((seatHeight - (safeRows - 1) * rowGap - horizontalCount * rowAisle) / safeRows)
  ));
  const gridWidth = safeColumns * seatSize + (safeColumns - 1) * columnGap + verticalCount * aisle;
  const gridHeight = safeRows * seatSize + (safeRows - 1) * rowGap + horizontalCount * rowAisle;
  if (gridWidth > seatWidth || gridHeight > seatHeight) {
    throw new Error('Las sillas no caben en estas medidas. Reduce filas o sillas por fila, o aumenta el recinto.');
  }
  const positions = Array.from({ length: safeRows * safeColumns }, (_, index) => {
    const row = Math.floor(index / safeColumns);
    const column = index % safeColumns;
    return { x: column * (seatSize + columnGap) + columnBreaks.filter((after) => column >= after).length * aisle,
      y: row * (seatSize + rowGap) + rowBreaks.filter((after) => row >= after).length * rowAisle };
  });
  const horizontalSpace = Math.max(0, seatWidth - gridWidth);
  const verticalSpace = Math.max(0, seatHeight - gridHeight);
  const safeChairPosition = CHAIR_POSITIONS.includes(chairPosition) ? chairPosition : 'center';
  const gridX = seatX + (safeChairPosition === 'left' ? 0 : safeChairPosition === 'right' ? horizontalSpace : Math.floor(horizontalSpace / 2));
  const gridY = seatY + (safeChairPosition === 'top' ? 0 : safeChairPosition === 'bottom' ? verticalSpace : Math.floor(verticalSpace / 2));
  const landmarks = [];
  if (court) landmarks.push({ id: 'cancha', type: 'court', label: 'MULTICANCHA', x: 18, y: 18, width: mapWidth - 36, height: mapHeight - 36 });
  if (tables) [0, 1, 2].forEach((index) => landmarks.push({ id: `mesa-${index + 1}`, type: 'tables',
    label: `MESA ${index + 1}`, x: 30, y: seatY + index * 86, width: 145, height: 64 }));
  columnBreaks.forEach((after, index) => landmarks.push({ id: `pasillo-vertical-${index + 1}`, type: 'aisle',
    label: `Pasillo ${index + 1}`, x: gridX + after * seatSize + (after - 1) * columnGap + index * aisle,
    y: gridY, width: aisle, height: gridHeight }));
  rowBreaks.forEach((after, index) => landmarks.push({ id: `pasillo-horizontal-${index + 1}`, type: 'aisle',
    label: `Pasillo ${verticalCount + index + 1}`, x: gridX,
    y: gridY + after * seatSize + (after - 1) * rowGap + index * rowAisle + 4,
    width: gridWidth, height: rowAisle }));
  if (safeStage !== 'none') {
    const horizontal = safeStage === 'top' || safeStage === 'bottom';
    landmarks.push({ id: 'escenario', type: 'stage', label: String(stageLabel || 'Escenario').trim().slice(0, 60),
      x: safeStage === 'left' ? 15 : safeStage === 'right' ? mapWidth - 87 : Math.round(mapWidth * 0.22),
      y: safeStage === 'top' ? 12 : safeStage === 'bottom' ? mapHeight - 70 : Math.round(mapHeight * 0.22),
      width: horizontal ? Math.round(mapWidth * 0.56) : 72,
      height: horizontal ? 58 : Math.round(mapHeight * 0.56) });
  }
  landmarks.push({ id: 'acceso', type: 'entrance', label: 'ACCESO', x: 22, y: mapHeight - 36, width: 90, height: 25 });
  const floor = createFloor('principal', 'P', 'Planta principal', [
    { id: 'sillas', code: 'S', name: String(sectionName || 'Sillas').trim().slice(0, 80),
      rows: rowLabelStyle === 'numbers' ? range(safeRows) : alphabet(safeRows), seatsPerRow: safeColumns }
  ], { width: mapWidth, height: mapHeight, landmarks, sections: {
    'principal-sillas': { x: gridX,
      y: gridY,
      width: gridWidth, seatSize, seatPositions: positions,
      aisles: { afterColumns: columnBreaks, afterRows: rowBreaks, widthMeters: aisleMeters,
        columnGap, rowGap, verticalWidth: aisle, horizontalWidth: rowAisle } }
  } });
  return normalizeVenue({ id: `${cleanId(name, 'recinto')}-${Date.now().toString(36)}`,
    name: String(name || type.label).trim(), description: `${type.label} · ${width} × ${length} m`,
    templateKey: 'school-space', spaceType: type.id, dimensions: { widthMeters: width, lengthMeters: length },
    stage: { label: String(stageLabel || 'Escenario').trim().slice(0, 60), position: safeStage }, floors: [floor] });
}

/** Recupera las opciones de edición a partir de un recinto guardado. */
export function getVenueEditSettings(venue) {
  const floor = venue.floors[0];
  const section = floor?.sections[0];
  const aisles = section?.layout?.aisles;
  const landmarks = floor?.layout?.landmarks || [];
  const stagePosition = venue.stage.position;
  const showTables = landmarks.some((item) => item.type === 'tables');
  const layout = section?.layout;
  let chairPosition = 'center';
  if (floor?.layout && layout?.seatPositions?.length) {
    const leftSpace = layout.x - 40 - (stagePosition === 'left' ? 94 : 0) - (showTables ? 172 : 0);
    const rightSpace = floor.layout.width - layout.x - layout.width - 40 - (stagePosition === 'right' ? 94 : 0);
    const topSpace = layout.y - 48 - (stagePosition === 'top' ? 82 : 0);
    const gridHeight = Math.max(...layout.seatPositions.map((seat) => seat.y)) + layout.seatSize;
    const bottomSpace = floor.layout.height - layout.y - gridHeight - 44 - (stagePosition === 'bottom' ? 82 : 0);
    if (leftSpace <= 1 && rightSpace > 2) chairPosition = 'left';
    else if (rightSpace <= 1 && leftSpace > 2) chairPosition = 'right';
    else if (topSpace <= 1 && bottomSpace > 2) chairPosition = 'top';
    else if (bottomSpace <= 1 && topSpace > 2) chairPosition = 'bottom';
  }
  return {
    name: venue.name,
    spaceType: venue.spaceType || 'multicancha',
    widthMeters: venue.dimensions?.widthMeters ?? 20,
    lengthMeters: venue.dimensions?.lengthMeters ?? 36,
    rows: section?.rows?.length || 8,
    seatsPerRow: section?.columns || 12,
    rowLabelStyle: section?.rows?.every((row) => /^\d+$/.test(row)) ? 'numbers' : 'letters',
    sectionName: section?.name || 'Sillas',
    stageLabel: landmarks.find((item) => item.type === 'stage')?.label || venue.stage.label,
    stagePosition,
    chairPosition,
    verticalAisles: aisles?.afterColumns.length ?? 0,
    horizontalAisles: aisles?.afterRows.length ?? 0,
    aisleWidthMeters: aisles?.widthMeters ?? 1.2,
    showCourt: landmarks.some((item) => item.type === 'court'),
    showTables
  };
}

/** Aplica la configuración a la misma ficha del recinto. */
export function editVenueSettings(venue, settings) {
  const previous = getVenueEditSettings(venue);
  const textFields = ['name', 'sectionName', 'stageLabel'];
  const changesLayout = venue.templateKey === 'school-space' && Object.keys(previous).some((key) =>
    !textFields.includes(key) && String(previous[key]) !== String(settings[key]));
  const layout = changesLayout ? createSchoolVenue(settings) : {
    ...venue,
    name: settings.name,
    stage: { ...venue.stage, label: settings.stageLabel },
    floors: venue.floors.map((floor, floorIndex) => ({
      ...floor,
      sections: floor.sections.map((section, index) => floorIndex === 0 && index === 0
        ? { ...section, name: settings.sectionName.trim().slice(0, 80) || section.name } : section),
      ...(floor.layout ? { layout: {
        ...floor.layout,
        landmarks: floor.layout.landmarks.map((landmark) =>
          landmark.type === 'stage' && settings.stageLabel !== previous.stageLabel
            ? { ...landmark, label: settings.stageLabel.trim().slice(0, 60) || landmark.label } : landmark)
      } } : {})
    }))
  };
  return normalizeVenue({
    ...layout,
    id: venue.id,
    createdAt: venue.createdAt,
    updatedAt: new Date().toISOString()
  });
}

/** Mueve un elemento del plano; los pasillos se ajustan entre asientos sin cambiar sus IDs. */
export function moveVenueElement(venue, floorId, landmarkId, x, y) {
  const floor = venue?.floors?.find((item) => item.id === floorId);
  const landmark = floor?.layout?.landmarks?.find((item) => item.id === landmarkId);
  if (!floor || !landmark || landmark.type === 'court') throw new Error('Este elemento no se puede mover.');
  if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error('Posición inválida.');
  let landmarks = floor.layout.landmarks;
  let sections = floor.sections;
  if (landmark.type === 'aisle') {
    const section = floor.sections.find((item) => item.layout?.aisles);
    if (!section) throw new Error('Este plano no permite mover pasillos.');
    const layout = section.layout;
    const config = layout.aisles;
    const vertical = landmarkId.startsWith('pasillo-vertical-');
    const current = vertical ? config.afterColumns : config.afterRows;
    const count = vertical ? section.columns : section.rows.length;
    const index = Number(landmarkId.split('-').at(-1)) - 1;
    const other = current.filter((_, position) => position !== index);
    const seatSize = layout.seatSize;
    const gap = vertical ? config.columnGap : config.rowGap;
    const aisleSize = vertical ? config.verticalWidth : config.horizontalWidth;
    const target = vertical ? x - layout.x : y - layout.y;
    const candidates = Array.from({ length: count - 1 }, (_, candidate) => candidate + 1).filter((candidate) => !other.includes(candidate));
    const next = candidates.reduce((best, candidate) => {
      const before = other.filter((item) => item < candidate).length;
      const start = candidate * seatSize + (candidate - 1) * gap + before * aisleSize;
      return Math.abs(start - target) < Math.abs(best.start - target) ? { value: candidate, start } : best;
    }, { value: current[index], start: Infinity }).value;
    const breaks = [...other, next].sort((left, right) => left - right);
    const aisles = { ...config, [vertical ? 'afterColumns' : 'afterRows']: breaks };
    const seatPositions = Array.from({ length: section.seats.length }, (_, seatIndex) => {
      const row = Math.floor(seatIndex / section.columns);
      const column = seatIndex % section.columns;
      return {
        x: column * (seatSize + config.columnGap) + aisles.afterColumns.filter((after) => column >= after).length * config.verticalWidth,
        y: row * (seatSize + config.rowGap) + aisles.afterRows.filter((after) => row >= after).length * config.horizontalWidth
      };
    });
    sections = floor.sections.map((item) => item.id === section.id
      ? { ...item, layout: { ...layout, aisles, seatPositions } } : item);
    landmarks = landmarks.map((item) => {
      if (item.id.startsWith('pasillo-vertical-')) {
        const markerIndex = Number(item.id.split('-').at(-1)) - 1;
        const after = aisles.afterColumns[markerIndex];
        return { ...item, x: layout.x + after * seatSize + (after - 1) * config.columnGap + markerIndex * config.verticalWidth,
          height: Math.max(...seatPositions.map((position) => position.y)) + seatSize + 4 };
      }
      if (item.id.startsWith('pasillo-horizontal-')) {
        const markerIndex = Number(item.id.split('-').at(-1)) - 1;
        const after = aisles.afterRows[markerIndex];
        return { ...item, y: layout.y + after * seatSize + (after - 1) * config.rowGap + markerIndex * config.horizontalWidth + 4,
          width: layout.width };
      }
      return item;
    });
  } else {
    const nextX = Math.round(Math.max(0, Math.min(floor.layout.width - landmark.width, x)));
    const nextY = Math.round(Math.max(0, Math.min(floor.layout.height - landmark.height, y)));
    const overlapsSeats = floor.sections.some((section) => {
      const layout = section.layout;
      if (!layout) return false;
      const height = Math.max(...(layout.seatPositions || []).map((position) => position.y), 0) + (layout.seatSize || 23) + 4;
      return nextX < layout.x + layout.width && nextX + landmark.width > layout.x
        && nextY < layout.y + height && nextY + landmark.height > layout.y;
    });
    if (overlapsSeats) throw new Error('Deja el escenario y las mesas fuera del bloque de sillas.');
    landmarks = landmarks.map((item) => item.id === landmarkId ? { ...item, x: nextX, y: nextY } : item);
  }
  return normalizeVenue({ ...venue, updatedAt: new Date().toISOString(), floors: venue.floors.map((item) => item.id === floorId
    ? { ...item, layout: { ...item.layout, landmarks }, sections } : item) });
}

/** Agrega un escenario o un pasillo al plano escolar en la posición indicada. */
export function addVenueElement(venue, floorId, type, x, y) {
  const floor = venue?.floors?.find((item) => item.id === floorId);
  if (!floor?.layout || venue.templateKey !== 'school-space' || !Number.isFinite(x) || !Number.isFinite(y)) {
    throw new Error('Selecciona un recinto escolar y una posición válida.');
  }
  if (type === 'stage') {
    if (floor.layout.landmarks.some((item) => item.type === 'stage')) {
      throw new Error('Ya existe un escenario. Arrástralo para cambiar su ubicación.');
    }
    const stage = { id: 'escenario', type: 'stage', label: 'ESCENARIO', x: 0, y: 0, width: 200, height: 58 };
    const next = { ...venue, floors: venue.floors.map((item) => item.id === floorId
      ? { ...item, layout: { ...item.layout, landmarks: [...item.layout.landmarks, stage] } } : item) };
    return moveVenueElement(next, floorId, stage.id, x, y);
  }
  if (type !== 'vertical-aisle' && type !== 'horizontal-aisle') throw new Error('Elemento no disponible.');
  const section = floor.sections.find((item) => item.layout?.aisles);
  if (!section) throw new Error('Este plano no permite agregar pasillos.');
  const vertical = type === 'vertical-aisle';
  const key = vertical ? 'afterColumns' : 'afterRows';
  const limit = vertical ? 4 : 3;
  const current = section.layout.aisles[key];
  const count = vertical ? section.columns : section.rows.length;
  const available = Array.from({ length: count - 1 }, (_, index) => index + 1)
    .filter((after) => !current.includes(after));
  if (current.length >= limit || !available.length) throw new Error('No queda espacio para otro pasillo entre las sillas.');
  const id = `${vertical ? 'pasillo-vertical' : 'pasillo-horizontal'}-${current.length + 1}`;
  const layout = section.layout;
  const aisleWidth = vertical ? layout.aisles.verticalWidth : layout.aisles.horizontalWidth;
  const nextSection = { ...section, layout: {
    ...layout,
    width: layout.width + (vertical ? aisleWidth : 0),
    aisles: { ...layout.aisles, [key]: [...current, available.at(-1)] }
  } };
  if (nextSection.layout.x + nextSection.layout.width > floor.layout.width - 10
    || (vertical ? false : layout.y + Math.max(...layout.seatPositions.map((position) => position.y))
      + layout.seatSize + aisleWidth > floor.layout.height - 10)) {
    throw new Error('No cabe otro pasillo en este plano. Reduce sillas o amplía las medidas en Editar recinto.');
  }
  const marker = { id, type: 'aisle', label: `Pasillo ${floor.layout.landmarks.filter((item) => item.type === 'aisle').length + 1}`,
    x: vertical ? layout.x : layout.x,
    y: layout.y,
    width: vertical ? aisleWidth : nextSection.layout.width,
    height: vertical ? Math.max(...layout.seatPositions.map((position) => position.y)) + layout.seatSize + 4 : aisleWidth };
  const next = { ...venue, floors: venue.floors.map((item) => item.id === floorId
    ? { ...item, sections: item.sections.map((existing) => existing.id === section.id ? nextSection : existing),
      layout: { ...item.layout, landmarks: [...item.layout.landmarks, marker] } } : item) };
  return moveVenueElement(next, floorId, id, x, y);
}

/** Normaliza la estructura y metadatos de un establecimiento.
 * @param {object} venue Establecimiento de origen.
 * @returns {object} Establecimiento normalizado.
 */
export function normalizeVenue(venue = {}) {
  const floors = (Array.isArray(venue.floors) ? venue.floors : []).map((floor) => {
    if (venue.templateKey === 'school-space' && floor.layout?.landmarks) {
      const section = floor.sections?.find((item) => item.layout?.aisles);
      const layout = section?.layout;
      if (layout) {
        const aisles = layout.aisles;
        const seatSize = layout.seatSize;
        const gridHeight = Math.max(...(layout.seatPositions || []).map((point) => point.y), 0) + seatSize + 4;
        return { ...floor, layout: { ...floor.layout, landmarks: floor.layout.landmarks.map((item) => {
          if (item.id.startsWith('pasillo-vertical-')) {
            const index = Number(item.id.split('-').at(-1)) - 1;
            const after = aisles.afterColumns?.[index];
            return after ? { ...item, x: layout.x + after * seatSize + (after - 1) * aisles.columnGap + index * aisles.verticalWidth,
              y: layout.y, height: gridHeight } : item;
          }
          if (item.id.startsWith('pasillo-horizontal-')) {
            const index = Number(item.id.split('-').at(-1)) - 1;
            const after = aisles.afterRows?.[index];
            return after ? { ...item, x: layout.x,
              y: layout.y + after * seatSize + (after - 1) * aisles.rowGap + index * aisles.horizontalWidth + 4,
              width: layout.width } : item;
          }
          return item;
        }) } };
      }
    }
    // Los recintos CCBB guardados antes del editor espacial reciben el layout
    // sin alterar IDs ni asignaciones de asientos existentes.
    const spatial = venue.templateKey === 'ccbb-2026' ? CCBB_SPATIAL_LAYOUT[floor.id] : null;
    if (!spatial) return floor;
    return {
      ...floor,
      layout: floor.layout || {
        width: spatial.width,
        height: spatial.height,
        landmarks: spatial.landmarks || []
      },
      sections: (floor.sections || []).map((section) => ({
        ...section,
        layout: section.layout || spatial.sections?.[section.id]
      }))
    };
  });
  const seatCount = floors.reduce((total, floor) => total + (floor.sections || [])
    .reduce((subtotal, section) => subtotal + (section.seats || []).length, 0), 0);
  return {
    id: cleanId(venue.id || venue.name, 'establecimiento'),
    name: String(venue.name || 'Establecimiento sin nombre').trim(),
    description: String(venue.description || '').trim(),
    templateKey: String(venue.templateKey || 'custom'),
    ...(venue.spaceType ? { spaceType: String(venue.spaceType) } : {}),
    ...(venue.dimensions ? { dimensions: venue.dimensions } : {}),
    stage: {
      label: String(venue.stage?.label || 'Escenario').trim(),
      position: STAGE_POSITIONS.includes(venue.stage?.position) ? venue.stage.position : 'none'
    },
    floors,
    seatCount,
    updatedAt: venue.updatedAt || new Date().toISOString(),
    createdAt: venue.createdAt || new Date().toISOString()
  };
}

/** Devuelve todos los asientos de un establecimiento.
 * @param {object} venue Establecimiento consultado.
 * @returns {Array<object>} Asientos aplanados.
 */
export function getAllSeats(venue) {
  return (venue?.floors || []).flatMap((floor) => (floor.sections || [])
    .flatMap((section) => section.seats || []));
}

/** Crea un plano de asientos vacío para un evento.
 * @param {string} eventId Identificador del evento.
 * @param {object|null} venue Establecimiento opcional.
 * @returns {object} Plano vacío.
 */
export function createEmptySeatPlan(eventId, venue = null) {
  return {
    id: 'current',
    eventId,
    venueId: venue?.id || '',
    venueName: venue?.name || '',
    assignments: {},
    updatedAt: new Date().toISOString()
  };
}

/** Normaliza un plano de asientos existente.
 * @param {object} plan Plano de origen.
 * @param {string} eventId Identificador del evento.
 * @returns {object} Plano normalizado.
 */
export function normalizeSeatPlan(plan, eventId) {
  return {
    id: 'current',
    eventId: String(plan?.eventId || eventId || ''),
    venueId: String(plan?.venueId || ''),
    venueName: String(plan?.venueName || ''),
    assignments: plan?.assignments && typeof plan.assignments === 'object' ? plan.assignments : {},
    updatedAt: plan?.updatedAt || new Date().toISOString()
  };
}

/** Asigna uno o más asientos a un curso y propietario.
 * @param {object} plan Plano actual.
 * @param {Array<string>} seatIds Identificadores de asientos.
 * @param {object} assignment Datos de la asignación.
 * @returns {object} Plano actualizado.
 * @throws {Error} Si no hay asientos o curso válido.
 */
export function assignSeats(plan, seatIds, assignment) {
  const ids = [...new Set((seatIds || []).filter(Boolean))];
  if (!ids.length) throw new Error('Selecciona al menos un asiento.');
  const course = String(assignment?.course || '').trim();
  if (!course) throw new Error('Selecciona el curso antes de asignar.');
  const color = /^#[0-9a-f]{6}$/i.test(assignment?.color || '') ? assignment.color : SEAT_COLORS[0];
  const ownerId = String(assignment?.ownerId || '').trim();
  const ownerType = ownerId ? (assignment?.ownerType === 'family' ? 'family' : 'student') : '';
  const ownerName = ownerId ? String(assignment?.ownerName || '').trim() : '';
  const assignments = { ...plan.assignments };
  ids.forEach((seatId) => {
    assignments[seatId] = { course, color, ownerId, ownerType, ownerName };
  });
  return { ...plan, assignments, updatedAt: new Date().toISOString() };
}

/** Libera asientos del plano.
 * @param {object} plan Plano actual.
 * @param {Array<string>} seatIds Asientos a liberar.
 * @returns {object} Plano actualizado.
 */
export function releaseSeats(plan, seatIds) {
  const assignments = { ...plan.assignments };
  (seatIds || []).forEach((seatId) => delete assignments[seatId]);
  return { ...plan, assignments, updatedAt: new Date().toISOString() };
}

/** Construye propietarios de asientos a partir de estudiantes activos.
 * @param {Array<object>} students Nómina del evento.
 * @returns {Array<object>} Propietarios ordenados.
 */
export function buildSeatOwners(students = []) {
  const owners = new Map();
  students.forEach((student) => {
    if (student.deleted === true || student.disabled === true) return;
    if (student.familyId) {
      const key = `family:${student.familyId}`;
      const current = owners.get(key) || {
        key,
        id: student.familyId,
        type: 'family',
        name: `Familia ${student.familyId}`,
        course: student.course,
        capacity: Number(student.familyMaxCapacity ?? student.maxCapacity) || 0,
        members: [],
        courses: []
      };
      current.members.push(student.name);
      if (student.course && !current.courses.includes(student.course)) current.courses.push(student.course);
      if (!current.course && student.course) current.course = student.course;
      owners.set(key, current);
    } else {
      owners.set(`student:${student.id}`, {
        key: `student:${student.id}`,
        id: student.id,
        type: 'student',
        name: student.name,
        course: student.course,
        capacity: Number(student.maxCapacity) || 0,
        members: [student.name],
        courses: [student.course].filter(Boolean)
      });
    }
  });
  return [...owners.values()].sort((a, b) => String(a.course || '').localeCompare(String(b.course || ''), 'es') || a.name.localeCompare(b.name, 'es'));
}

/** Devuelve alumnos y familias que pertenecen al curso seleccionado.
 * @param {Array<object>} owners Propietarios construidos desde la nómina.
 * @param {string} course Curso seleccionado.
 * @returns {Array<object>} Propietarios filtrados.
 */
export function getOwnersForCourse(owners = [], course = '') {
  const courseKey = normalizeCourseKey(course);
  if (!courseKey) return [];
  return owners.filter((owner) => (owner.courses || [owner.course]).some((name) => normalizeCourseKey(name) === courseKey));
}

/** Asigna automáticamente los cupos reservados del curso a cada alumno/familia.
 * Conserva asignaciones manuales y nunca ocupa asientos de otro curso.
 * @param {object} plan Plano actual.
 * @param {string} course Curso que se distribuirá.
 * @param {Array<object>} owners Alumnos/familias del curso.
 * @returns {{plan: object, assignedOwners: number, assignedSeats: number, pendingOwners: number, remainingSeats: number}}
 */
export function autoAssignCourseOwners(plan, course, owners = []) {
  const normalizedCourse = String(course || '').trim();
  if (!normalizedCourse) throw new Error('Selecciona un curso antes de distribuir alumnos.');
  const assignments = { ...(plan?.assignments || {}) };
  const assignedSeatCounts = Object.values(assignments).reduce((counts, assignment) => {
    if (!assignment.ownerId) return counts;
    const key = `${assignment.ownerType}:${assignment.ownerId}`;
    counts.set(key, (counts.get(key) || 0) + 1);
    return counts;
  }, new Map());
  const availableSeatIds = Object.entries(assignments)
    .filter(([, assignment]) => normalizeCourseKey(assignment.course) === normalizeCourseKey(normalizedCourse) && !assignment.ownerId)
    .map(([seatId]) => seatId);
  const pendingOwners = owners.filter((owner) => {
    const capacity = Math.max(1, Math.trunc(Number(owner.capacity) || 0));
    return (assignedSeatCounts.get(`${owner.type}:${owner.id}`) || 0) < capacity;
  });
  let assignedOwners = 0;
  let assignedSeats = 0;
  pendingOwners.forEach((owner) => {
    const capacity = Math.max(1, Math.trunc(Number(owner.capacity) || 0));
    const key = `${owner.type}:${owner.id}`;
    const missingSeats = Math.max(0, capacity - (assignedSeatCounts.get(key) || 0));
    if (availableSeatIds.length < missingSeats) return;
    availableSeatIds.splice(0, missingSeats).forEach((seatId) => {
      assignments[seatId] = {
        ...assignments[seatId],
        ownerId: owner.id,
        ownerType: owner.type,
        ownerName: owner.name
      };
    });
    assignedOwners += 1;
    assignedSeats += missingSeats;
    assignedSeatCounts.set(key, capacity);
  });
  return {
    plan: { ...plan, assignments, updatedAt: new Date().toISOString() },
    assignedOwners,
    assignedSeats,
    pendingOwners: Math.max(0, pendingOwners.length - assignedOwners),
    remainingSeats: availableSeatIds.length
  };
}

/** Obtiene los asientos asignados a un estudiante o su familia.
 * @param {object} student Estudiante consultado.
 * @param {object} seatPlan Plano de asientos.
 * @param {object} venue Establecimiento del evento.
 * @returns {Array<object>} Asientos asignados.
 */
export function getStudentSeats(student, seatPlan, venue) {
  if (!student || !seatPlan) return [];
  const ownerId = student.familyId || student.id;
  const ownerType = student.familyId ? 'family' : 'student';
  const seatsById = new Map(getAllSeats(venue).map((seat) => [seat.id, seat]));
  return Object.entries(seatPlan.assignments || {})
    .filter(([, assignment]) => assignment.ownerId === ownerId && assignment.ownerType === ownerType)
    .map(([seatId, assignment]) => ({ ...seatsById.get(seatId), ...assignment, id: seatId }))
    .sort((a, b) => String(a.label || a.id).localeCompare(String(b.label || b.id), 'es'));
}

export function buildSeatLegend(seats, assignments = {}) {
  const courses = new Map();
  let available = 0;
  for (const seat of seats) {
    const assignment = assignments[seat.id];
    if (!assignment?.course) {
      available += 1;
      continue;
    }
    const key = assignment.course + ':' + assignment.color;
    const entry = courses.get(key) || { key, name: assignment.course, color: assignment.color, count: 0 };
    entry.count += 1;
    courses.set(key, entry);
  }
  return [
    ...[...courses.values()].sort((a, b) => a.name.localeCompare(b.name, 'es')),
    { key: 'available', name: 'Disponible', color: '#e2e8f0', count: available }
  ];
}

/** Resume ocupación, disponibilidad y cursos de un plano.
 * @param {object} plan Plano de asientos.
 * @param {object} venue Establecimiento consultado.
 * @returns {{total: number, assigned: number, withOwner: number, available: number, courses: number}} Resumen.
 */
export function summarizeSeatPlan(plan, venue) {
  const total = getAllSeats(venue).length;
  const values = Object.values(plan?.assignments || {});
  const assigned = values.length;
  const withOwner = values.filter((item) => item.ownerId).length;
  const courses = new Set(values.map((item) => item.course).filter(Boolean)).size;
  return { total, assigned, withOwner, available: Math.max(0, total - assigned), courses };
}
