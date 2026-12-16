/**
 * Editor de establecimientos, plantas y asignaciones de asientos por evento.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Armchair, Building2, Check, Download, Eraser, Layers3, MousePointer2,
  Plus, Save, Sparkles, Tags, Trash2, UsersRound, X
} from 'lucide-react';
import {
  assignSeats,
  addVenueElement,
  autoAssignCourseOwners,
  buildSeatOwners,
  buildSeatLegend,
  createCcbbVenue,
  createEmptySeatPlan,
  createSchoolVenue,
  editVenueSettings,
  getVenueEditSettings,
  CHAIR_POSITIONS,
  formatSeatNumber,
  getAllSeats,
  getEvenAisleBreaks,
  moveVenueElement,
  getOwnersForCourse,
  releaseSeats,
  SEAT_COLORS,
  SCHOOL_SPACE_TYPES,
  STAGE_POSITIONS,
  summarizeSeatPlan
} from '../services/seatingPolicy.js';
import { getCourseOptions, normalizeCourseKey } from '../services/coursePolicy.js';
import { downloadSeatLabelsPdf } from '../services/seatLabels.js';
import { downloadSeatMapPdf } from '../services/seatMapPdf.js';

/** Renderiza un asiento seleccionable del plano.
 * @param {object} props Datos del asiento y callbacks de selección.
 * @returns {JSX.Element} Botón de asiento.
 */
function SeatButton({ seat, assignment, selected, onToggle, onDragStart, onDragEnter, size = 32 }) {
  const handledMouseDown = useRef(false);
  const background = assignment?.color || '#e2e8f0';
  const label = assignment?.ownerName
    ? `${seat.label}: ${assignment.ownerName} · ${assignment.course}`
    : assignment?.course
      ? `${seat.label}: reservado para ${assignment.course}`
      : `${seat.label}: disponible`;
  return (
    <button
      type="button"
      title={label}
      data-seat-id={seat.id}
      aria-label={label}
      aria-pressed={selected}
      disabled={!onToggle}
      onPointerDown={(event) => {
        handledMouseDown.current = Boolean(onDragStart && event.pointerType === 'mouse' && event.button === 0);
        if (handledMouseDown.current) onDragStart(seat.id);
      }}
      onPointerEnter={(event) => onDragEnter?.(seat.id, event)}
      onClick={(event) => {
        if (!handledMouseDown.current || event.detail === 0) onToggle(seat.id);
        handledMouseDown.current = false;
      }}
      className={`pointer-events-auto relative flex select-none flex-col items-center justify-center rounded-t-lg rounded-b-sm border-2 font-black tabular-nums leading-none transition-transform hover:-translate-y-0.5 ${selected ? 'z-10 border-slate-950 ring-2 ring-sky-300' : 'border-slate-400/70'}`}
      style={{ width: size, height: size + 4, fontSize: size >= 26 ? 10 : 9, touchAction: 'none', backgroundColor: background, color: assignment ? '#ffffff' : '#475569' }}
    >
      <span aria-hidden="true">{seat.row}</span>
      <span aria-hidden="true">{formatSeatNumber(seat.number)}</span>
      {assignment?.ownerId && <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full border border-white bg-slate-950" />}
    </button>
  );
}

/** Muestra todos los bloques de una planta conservando su ubicación relativa. */
function SpatialFloorMap({ floor, assignments, selectedSeats, onToggle, onDragStart, onDragEnter, onSelectSection, zoom, editing, onMoveElement, onAddElement }) {
  const layout = floor?.layout;
  const mapRef = useRef(null);
  const elementDrag = useRef(null);
  if (!layout) return null;
  const scaledWidth = Math.round(layout.width * zoom);
  const scaledHeight = Math.round(layout.height * zoom);
  return (
    <div className="overflow-auto rounded-2xl border border-slate-200 bg-slate-100 p-3">
      <div className="relative mx-auto" style={{ width: scaledWidth, height: scaledHeight }}>
        <div ref={mapRef} onDragOver={editing ? (event) => { if (event.dataTransfer.types.includes('application/x-venue-element')) event.preventDefault(); } : undefined}
          onDrop={editing ? (event) => {
            const type = event.dataTransfer.getData('application/x-venue-element');
            if (!type) return;
            event.preventDefault();
            const rect = mapRef.current.getBoundingClientRect();
            onAddElement(type, (event.clientX - rect.left) / zoom, (event.clientY - rect.top) / zoom);
          } : undefined}
          className="absolute left-0 top-0 origin-top-left overflow-hidden rounded-2xl border-2 border-slate-300 bg-white shadow-inner" style={{ width: layout.width, height: layout.height, transform: `scale(${zoom})` }}>
          {(layout.landmarks || []).map((landmark) => {
            const movable = editing && landmark.type !== 'court';
            const pointerPosition = (event) => {
              const rect = mapRef.current?.getBoundingClientRect();
              const drag = elementDrag.current;
              if (!rect || !drag || drag.id !== landmark.id) return null;
              return { x: (event.clientX - rect.left) / zoom - drag.offsetX,
                y: (event.clientY - rect.top) / zoom - drag.offsetY };
            };
            return (
            <div
              key={landmark.id}
              role={movable ? 'button' : undefined}
              tabIndex={movable ? 0 : undefined}
              aria-label={movable ? `Mover ${landmark.label}` : undefined}
              title={movable ? 'Arrastra para mover; también puedes usar las flechas del teclado' : undefined}
              onPointerDown={movable ? (event) => {
                event.preventDefault();
                const rect = mapRef.current.getBoundingClientRect();
                elementDrag.current = { id: landmark.id, offsetX: (event.clientX - rect.left) / zoom - landmark.x,
                  offsetY: (event.clientY - rect.top) / zoom - landmark.y, moved: false };
                event.currentTarget.setPointerCapture(event.pointerId);
              } : undefined}
              onPointerMove={movable ? (event) => {
                const point = pointerPosition(event);
                if (!point) return;
                elementDrag.current.moved = true;
                onMoveElement(landmark.id, point.x, point.y, false);
              } : undefined}
              onPointerUp={movable ? (event) => {
                const point = pointerPosition(event);
                const moved = elementDrag.current?.moved;
                elementDrag.current = null;
                if (point && moved) onMoveElement(landmark.id, point.x, point.y, true);
              } : undefined}
              onPointerCancel={movable ? () => { elementDrag.current = null; } : undefined}
              onKeyDown={movable ? (event) => {
                const delta = event.shiftKey ? 40 : 12;
                const x = landmark.x + (event.key === 'ArrowRight' ? delta : event.key === 'ArrowLeft' ? -delta : 0);
                const y = landmark.y + (event.key === 'ArrowDown' ? delta : event.key === 'ArrowUp' ? -delta : 0);
                if (x === landmark.x && y === landmark.y) return;
                event.preventDefault();
                onMoveElement(landmark.id, x, y, true);
              } : undefined}
              className={`absolute flex border-2 text-center font-black ${landmark.type === 'court' ? 'items-start justify-start p-2' : 'items-center justify-center'} ${movable ? 'z-20 cursor-grab touch-none ring-2 ring-sky-400/70 active:cursor-grabbing' : ''} ${landmark.type === 'stage' ? 'rounded-xl border-slate-500 bg-gradient-to-b from-slate-100 to-slate-300 text-2xl tracking-[0.18em] text-slate-800' : landmark.type === 'court' ? 'rounded-2xl border-emerald-500 bg-emerald-50 text-xs tracking-[0.35em] text-emerald-600' : landmark.type === 'tables' ? 'rounded-xl border-amber-500 bg-amber-100 text-sm text-amber-900' : landmark.type === 'entrance' ? 'rounded-lg border-sky-500 bg-sky-100 text-xs text-sky-800' : landmark.type === 'aisle' ? 'border-dashed border-amber-500 bg-amber-100/80 text-[10px] text-amber-900' : landmark.type === 'stairs' ? 'border-lime-500 bg-lime-100 text-sm text-lime-950' : 'border-slate-300 bg-slate-50 text-xs uppercase tracking-widest text-slate-400'}`}
              style={{ left: landmark.x, top: landmark.y, width: landmark.width, height: landmark.height }}
            >
              {landmark.label}
            </div>
          );})}
          {(floor.sections || []).map((mapSection) => {
            const sectionLayout = mapSection.layout;
            if (!sectionLayout) return null;
            return (
              <section
                key={mapSection.id}
                className="pointer-events-none absolute"
                style={{
                  left: sectionLayout.x,
                  top: sectionLayout.y,
                  width: sectionLayout.width,
                  transform: `rotate(${sectionLayout.rotation || 0}deg)`,
                  transformOrigin: 'center'
                }}
              >
                <button type="button" onClick={() => onSelectSection(mapSection)} className="pointer-events-auto absolute bottom-full left-0 mb-1 block w-full truncate text-center text-[10px] font-black uppercase tracking-wide text-slate-500 hover:text-sky-700">
                  {mapSection.name}
                </button>
                {sectionLayout.seatPositions ? (
                  <div className="relative mx-auto" style={{ width: sectionLayout.width, height: Math.max(...sectionLayout.seatPositions.map((position) => position.y)) + (sectionLayout.seatSize || 23) + 4 }}>
                    {(mapSection.seats || []).map((seat, index) => {
                      const position = sectionLayout.seatPositions[index];
                      if (!position) return null;
                      return <div key={seat.id} className="absolute" style={{ left: position.x, top: position.y }}><SeatButton seat={seat} assignment={assignments?.[seat.id]} selected={selectedSeats.includes(seat.id)} onToggle={onToggle} onDragStart={onDragStart} onDragEnter={onDragEnter} size={sectionLayout.seatSize || 23} /></div>;
                    })}
                  </div>
                ) : (
                  <div className="grid justify-center" style={{ gridTemplateColumns: `repeat(${mapSection.columns || 1}, ${sectionLayout.seatSize || 23}px)`, gap: sectionLayout.gap || 4 }}>
                    {(mapSection.seats || []).map((seat) => <SeatButton key={seat.id} seat={seat} assignment={assignments?.[seat.id]} selected={selectedSeats.includes(seat.id)} onToggle={onToggle} onDragStart={onDragStart} onDragEnter={onDragEnter} size={sectionLayout.seatSize || 23} />)}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** Renderiza el formulario para crear un establecimiento.
 * @param {object} props Callbacks de creación y cierre.
 * @returns {JSX.Element} Formulario de establecimiento.
 */
function VenueCreator({ onCreate, onClose, existingVenue, venues = [], onSelectVenue, saving = false }) {
  const settings = existingVenue ? getVenueEditSettings(existingVenue) : null;
  const canEditLayout = !existingVenue || existingVenue.templateKey === 'school-space';
  const [name, setName] = useState(settings?.name ?? '');
  const [spaceType, setSpaceType] = useState(settings?.spaceType ?? 'multicancha');
  const [widthMeters, setWidthMeters] = useState(settings?.widthMeters ?? 20);
  const [lengthMeters, setLengthMeters] = useState(settings?.lengthMeters ?? 36);
  const [rows, setRows] = useState(settings?.rows ?? 8);
  const [seatsPerRow, setSeatsPerRow] = useState(settings?.seatsPerRow ?? 12);
  const [rowLabelStyle, setRowLabelStyle] = useState(settings?.rowLabelStyle ?? 'letters');
  const [sectionName, setSectionName] = useState(settings?.sectionName ?? 'Sillas');
  const [stageLabel, setStageLabel] = useState(settings?.stageLabel ?? 'Escenario');
  const [stagePosition, setStagePosition] = useState(settings?.stagePosition ?? 'top');
  const [chairPosition, setChairPosition] = useState(settings?.chairPosition ?? 'center');
  const [verticalAisles, setVerticalAisles] = useState(settings?.verticalAisles ?? 1);
  const [horizontalAisles, setHorizontalAisles] = useState(settings?.horizontalAisles ?? 0);
  const [aisleWidthMeters, setAisleWidthMeters] = useState(settings?.aisleWidthMeters ?? 1.2);
  const [showCourt, setShowCourt] = useState(settings?.showCourt ?? true);
  const [showTables, setShowTables] = useState(settings?.showTables ?? false);
  const [error, setError] = useState('');
  const changeType = (id) => {
    const selected = SCHOOL_SPACE_TYPES.find((item) => item.id === id);
    if (!selected) return;
    setSpaceType(id);
    setWidthMeters(selected.width);
    setLengthMeters(selected.length);
    setRows(selected.rows);
    setSeatsPerRow(selected.seatsPerRow);
    setVerticalAisles(selected.seatsPerRow >= 6 ? 1 : 0);
    setHorizontalAisles(0);
    setStagePosition(selected.stage);
    setShowCourt(id === 'multicancha');
    setShowTables(id === 'casino' || id === 'comedor');
    setError('');
  };
  const previewRows = Math.min(8, Math.max(1, Number(rows) || 1));
  const previewColumns = Math.min(12, Math.max(1, Number(seatsPerRow) || 1));
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/70 p-4" role="dialog" aria-modal="true" aria-labelledby="venue-title">
      <form className="my-6 w-full max-w-5xl space-y-5 rounded-2xl bg-white p-6 shadow-2xl" onSubmit={async (event) => {
        event.preventDefault();
        if (saving || name.trim().length < 2) return;
        try {
          setError('');
          const values = { name, spaceType, widthMeters, lengthMeters, rows, seatsPerRow,
            rowLabelStyle, sectionName, stageLabel, stagePosition, chairPosition, showCourt, showTables,
            verticalAisles, horizontalAisles, aisleWidthMeters };
          await onCreate(existingVenue ? editVenueSettings(existingVenue, values) : createSchoolVenue(values));
        } catch (createError) {
          setError(createError.message);
        }
      }}>
        <div className="flex items-start justify-between gap-4">
          <div><h2 id="venue-title" className="text-xl font-black text-slate-900">{existingVenue ? "Editar recinto" : "Nuevo recinto escolar"}</h2><p className="text-xs text-slate-500">{existingVenue ? "Los cambios se aplican a los eventos que usan este recinto." : "Configura las medidas, las sillas y los elementos del plano."}</p></div>
          <button type="button" onClick={onClose} disabled={saving} aria-label="Cerrar"><X className="h-5 w-5 text-slate-500" /></button>
        </div>
        {existingVenue && <label className="block text-xs font-bold text-slate-700">Recinto guardado
          <select value={existingVenue.id} onChange={(event) => onSelectVenue(event.target.value)} disabled={saving} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm">
            {venues.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>}
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(300px,0.9fr)]">
        <div className="space-y-4">
        <label className="block text-xs font-bold text-slate-700">Tipo de espacio
          <select disabled={!canEditLayout} value={spaceType} onChange={(event) => changeType(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm">
            {SCHOOL_SPACE_TYPES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>
        <label className="block text-xs font-bold text-slate-700">Nombre del recinto
          <input autoFocus required minLength={2} maxLength={120} value={name} onChange={(event) => setName(event.target.value)} placeholder="Ej. Multicancha principal" className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm" />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="text-xs font-bold text-slate-700">Ancho (metros)
            <input type="number" min="5" max="150" step="0.1" required disabled={!canEditLayout} value={widthMeters} onChange={(event) => setWidthMeters(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm" />
          </label>
          <label className="text-xs font-bold text-slate-700">Largo (metros)
            <input type="number" min="5" max="150" step="0.1" required disabled={!canEditLayout} value={lengthMeters} onChange={(event) => setLengthMeters(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm" />
          </label>
        </div>
        <label className="block text-xs font-bold text-slate-700">Nombre del sector
          <input value={sectionName} onChange={(event) => setSectionName(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm" />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="text-xs font-bold text-slate-700">Filas
            <input type="number" min="1" max="30" disabled={!canEditLayout} value={rows} onChange={(event) => setRows(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm" />
          </label>
          <label className="text-xs font-bold text-slate-700">Asientos por fila
            <input type="number" min="1" max="30" disabled={!canEditLayout} value={seatsPerRow} onChange={(event) => setSeatsPerRow(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm" />
          </label>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="text-xs font-bold text-slate-700">Etiquetas de fila
            <select disabled={!canEditLayout} value={rowLabelStyle} onChange={(event) => setRowLabelStyle(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"><option value="letters">Letras: A, B, C</option><option value="numbers">Números: 1, 2, 3</option></select>
          </label>
          <label className="text-xs font-bold text-slate-700">Ubicación del escenario
            <select disabled={!canEditLayout} value={stagePosition} onChange={(event) => setStagePosition(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm">{STAGE_POSITIONS.map((position) => <option key={position} value={position}>{position === 'none' ? 'Sin escenario' : position === 'top' ? 'Arriba' : position === 'bottom' ? 'Abajo' : position === 'left' ? 'Izquierda' : 'Derecha'}</option>)}</select>
          </label>
        </div>
        <label className="block text-xs font-bold text-slate-700">Texto del escenario
          <input maxLength={60} value={stageLabel} onChange={(event) => setStageLabel(event.target.value)} disabled={stagePosition === 'none'} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm disabled:bg-slate-100" />
        </label>
        <label className="block text-xs font-bold text-slate-700">Ubicación del bloque de sillas
          <select disabled={!canEditLayout} value={chairPosition} onChange={(event) => setChairPosition(event.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm">
            {CHAIR_POSITIONS.map((position) => <option key={position} value={position}>{position === 'center' ? 'Centro' : position === 'top' ? 'Cerca de arriba' : position === 'bottom' ? 'Cerca de abajo' : position === 'left' ? 'A la izquierda' : 'A la derecha'}</option>)}
          </select>
        </label>
        <div className="flex flex-wrap gap-4 rounded-xl bg-slate-50 p-3 text-xs font-bold text-slate-700">
          <label className="flex items-center gap-2"><input type="checkbox" disabled={!canEditLayout} checked={showCourt} onChange={(event) => setShowCourt(event.target.checked)} /> Dibujar multicancha</label>
          <label className="flex items-center gap-2"><input type="checkbox" disabled={!canEditLayout} checked={showTables} onChange={(event) => setShowTables(event.target.checked)} /> Área de mesas</label>
        </div>
        <fieldset className="rounded-xl border border-sky-200 bg-sky-50 p-3">
          <legend className="px-1 text-xs font-black text-sky-950">Pasillos entre las sillas</legend>
          <p className="mb-3 text-[11px] text-sky-800">Se reparten entre columnas o filas. Después puedes moverlos en el plano.</p>
          <div className="grid grid-cols-3 gap-2">
            <label className="text-[11px] font-bold text-slate-700">Entre columnas
              <input type="number" min="0" max="4" disabled={!canEditLayout} value={verticalAisles} onChange={(event) => setVerticalAisles(event.target.value)} className="mt-1 w-full rounded-lg border border-sky-200 p-2 text-sm" />
            </label>
            <label className="text-[11px] font-bold text-slate-700">Entre filas
              <input type="number" min="0" max="3" disabled={!canEditLayout} value={horizontalAisles} onChange={(event) => setHorizontalAisles(event.target.value)} className="mt-1 w-full rounded-lg border border-sky-200 p-2 text-sm" />
            </label>
            <label className="text-[11px] font-bold text-slate-700">Ancho (m)
              <input type="number" min="0.8" max="4" step="0.1" disabled={!canEditLayout} value={aisleWidthMeters} onChange={(event) => setAisleWidthMeters(event.target.value)} className="mt-1 w-full rounded-lg border border-sky-200 p-2 text-sm" />
            </label>
          </div>
        </fieldset>
        {existingVenue && canEditLayout && <p className="text-xs text-slate-600">Cambiar las medidas, las filas o la distribución vuelve a generar el plano. Puedes ajustar la posición de los elementos desde el maquetador después de guardar.</p>}
        {error && <p role="alert" className="rounded-lg bg-rose-50 p-2 text-xs font-bold text-rose-800">{error}</p>}
        <button type="submit" disabled={saving || name.trim().length < 2} className="flex w-full items-center justify-center gap-2 rounded-xl bg-sky-600 py-2.5 text-sm font-black text-white disabled:bg-slate-300"><Save className="h-4 w-4" />{saving ? "Guardando…" : existingVenue ? "Guardar cambios" : "Crear establecimiento"}</button>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
          <p className="mb-3 text-xs font-black uppercase tracking-wider text-slate-500">Previsualización</p>
          <div className={`flex min-h-[220px] gap-3 rounded-xl border border-slate-200 ${showCourt ? 'bg-emerald-50' : 'bg-white'} p-4 ${stagePosition === 'left' || stagePosition === 'right' ? 'flex-row items-center' : 'flex-col'}`}>
            {stagePosition === 'top' && <div className="rounded-lg bg-slate-800 py-2 text-center text-[10px] font-black uppercase tracking-widest text-white">{stageLabel || 'Escenario'}</div>}
            {stagePosition === 'left' && <div className="flex w-12 items-center justify-center rounded-lg bg-slate-800 text-center text-[9px] font-black uppercase text-white [writing-mode:vertical-rl]">{stageLabel || 'Escenario'}</div>}
            {showTables && <div className="flex w-12 flex-col justify-around gap-2"><span className="rounded-lg bg-amber-200 p-2 text-center text-[8px] font-bold">Mesa</span><span className="rounded-lg bg-amber-200 p-2 text-center text-[8px] font-bold">Mesa</span></div>}
            <div className="flex flex-1 flex-col justify-center gap-1.5 overflow-hidden rounded-lg border-2 border-dashed border-emerald-200 p-2">
              {Array.from({ length: previewRows }, (_, row) => <React.Fragment key={row}>
                <div className="flex justify-center gap-1">
                  {Array.from({ length: previewColumns }, (_, column) => <React.Fragment key={column}>
                    <span className="h-3 min-w-0 flex-1 rounded-t-sm bg-sky-500" />
                    {getEvenAisleBreaks(previewColumns, Math.min(4, Math.max(0, Number(verticalAisles) || 0))).includes(column + 1) && <span className="w-3 shrink-0 rounded bg-amber-100" title="Pasillo" />}
                  </React.Fragment>)}
                </div>
                {getEvenAisleBreaks(previewRows, Math.min(3, Math.max(0, Number(horizontalAisles) || 0))).includes(row + 1) && <div className="h-3 rounded bg-amber-100" title="Pasillo entre filas" />}
              </React.Fragment>)}
            </div>
            {stagePosition === 'right' && <div className="flex w-12 items-center justify-center rounded-lg bg-slate-800 text-center text-[9px] font-black uppercase text-white [writing-mode:vertical-rl]">{stageLabel || 'Escenario'}</div>}
            {stagePosition === 'bottom' && <div className="rounded-lg bg-slate-800 py-2 text-center text-[10px] font-black uppercase tracking-widest text-white">{stageLabel || 'Escenario'}</div>}
          </div>
          <p className="mt-3 text-xs font-semibold text-slate-500">{widthMeters} × {lengthMeters} m · {rows} filas × {seatsPerRow} sillas · {Math.max(1, Number(rows) || 1) * Math.max(1, Number(seatsPerRow) || 1)} asientos · {verticalAisles} pasillo(s) verticales y {horizontalAisles} transversales</p>
          <p className="mt-1 text-[11px] text-slate-500">Vista orientativa. Las sillas se distribuyen dentro del espacio medido; puedes asignarlas por curso en el plano final.</p>
        </div>
        </div>
      </form>
    </div>
  );
}

/** Renderiza la gestión de establecimientos y asignaciones.
 * @param {object} props Datos del evento, nómina y plano.
 * @returns {JSX.Element} Gestor de asientos.
 */
export default function SeatingManager({ organization, event, students, venues, seatPlan, onSaveVenue, onSavePlan, onFindVenueUsage, onDeleteVenue }) {
  const [selectedSeats, setSelectedSeats] = useState([]);
  const [floorId, setFloorId] = useState('');
  const [sectionId, setSectionId] = useState('');
  const [course, setCourse] = useState('');
  const [color, setColor] = useState(SEAT_COLORS[0]);
  const [ownerKey, setOwnerKey] = useState('');
  const [assignmentStep, setAssignmentStep] = useState('course');
  const [zoom, setZoom] = useState(0.75);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [showCreator, setShowCreator] = useState(false);
  const [venueToEdit, setVenueToEdit] = useState(null);
  const [editingLayout, setEditingLayout] = useState(false);
  const [draftVenue, setDraftVenue] = useState(null);
  const [labelScope, setLabelScope] = useState('all');
  const [generatingLabels, setGeneratingLabels] = useState(false);
  const [generatingMap, setGeneratingMap] = useState(false);
  const dragSelection = useRef({ active: false, select: true, visited: new Set() });
  const draftVenueRef = useRef(null);
  const mapPanelRef = useRef(null);
  const autoOpenEditorRef = useRef(null);

  const storedVenue = useMemo(() => venues.find((item) => item.id === seatPlan?.venueId) || null, [venues, seatPlan?.venueId]);
  const venue = draftVenue?.id === storedVenue?.id ? draftVenue : storedVenue;
  const owners = useMemo(() => buildSeatOwners(students), [students]);
  const courses = useMemo(() => getCourseOptions(students), [students]);
  const courseKey = normalizeCourseKey(course);
  const matchesCourse = (name) => Boolean(courseKey) && normalizeCourseKey(name) === courseKey;
  const courseStudents = students.filter((student) => matchesCourse(student.course));
  const activeCourseStudents = courseStudents.filter((student) => student.deleted !== true && student.disabled !== true);
  const floor = venue?.floors.find((item) => item.id === floorId) || venue?.floors[0] || null;
  const section = floor?.sections.find((item) => item.id === sectionId) || floor?.sections[0] || null;
  const courseOwners = useMemo(() => getOwnersForCourse(owners, course), [owners, course]);
  const courseFamilyCount = courseOwners.filter((owner) => owner.type === 'family').length;
  const selectedOwner = courseOwners.find((owner) => owner.key === ownerKey) || null;
  const stats = summarizeSeatPlan(seatPlan, venue);
  const floorSeats = useMemo(() => (floor?.sections || []).flatMap((item) => item.seats || []), [floor]);
  const visibleSeats = floor?.layout ? floorSeats : section?.seats || [];
  const seatLegend = buildSeatLegend(floorSeats, seatPlan?.assignments);
  const courseAssignments = Object.values(seatPlan?.assignments || {}).filter((assignment) => matchesCourse(assignment.course));
  const ownerAssignmentCounts = Object.values(seatPlan?.assignments || {}).reduce((counts, assignment) => {
    if (!assignment.ownerId) return counts;
    const key = `${assignment.ownerType}:${assignment.ownerId}`;
    counts.set(key, (counts.get(key) || 0) + 1);
    return counts;
  }, new Map());
  const courseOwnerKeys = new Set(courseOwners
    .filter((owner) => (ownerAssignmentCounts.get(owner.key) || 0) >= Math.max(1, owner.capacity || 0))
    .map((owner) => owner.key));
  const unassignedSeats = courseAssignments.filter((assignment) => !assignment.ownerId).length;
  const seatsPendingAssignment = courseOwners.reduce((total, owner) => total + Math.max(0, Math.max(1, owner.capacity || 0) - (ownerAssignmentCounts.get(owner.key) || 0)), 0);
  const seatsPendingReservation = Math.max(0, seatsPendingAssignment - unassignedSeats);

  useEffect(() => {
    if (!venue) return;
    const nextFloor = venue.floors.find((item) => item.id === floorId) || venue.floors[0];
    setFloorId(nextFloor?.id || '');
    setSectionId((current) => nextFloor?.sections.some((item) => item.id === current) ? current : nextFloor?.sections[0]?.id || '');
    setSelectedSeats([]);
  }, [venue?.id]);

  useEffect(() => {
    draftVenueRef.current = null;
    setDraftVenue(null);
    setEditingLayout(autoOpenEditorRef.current === storedVenue?.id);
    autoOpenEditorRef.current = null;
  }, [storedVenue?.id]);

  const openLayoutEditor = () => {
    setEditingLayout(true);
    setSelectedSeats([]);
    requestAnimationFrame(() => mapPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };

  /** Previsualiza una posición y guarda el recinto al terminar el arrastre. */
  const handleMoveElement = async (landmarkId, x, y, finished) => {
    try {
      let next;
      try {
        next = moveVenueElement(draftVenueRef.current || storedVenue, floor.id, landmarkId, x, y);
      } catch (moveError) {
        if (!finished || !draftVenueRef.current) throw moveError;
        next = draftVenueRef.current;
      }
      draftVenueRef.current = next;
      setDraftVenue(next);
      if (finished) {
        await onSaveVenue(next);
        setMessage('Distribución guardada. Los asientos mantienen sus códigos y asignaciones.');
      }
    } catch (error) {
      if (finished) {
        draftVenueRef.current = null;
        setDraftVenue(null);
        setMessage(error.message || 'No fue posible mover el elemento.');
      }
    }
  };

  const handleAddElement = async (type, x, y) => {
    try {
      const next = addVenueElement(draftVenueRef.current || storedVenue, floor.id, type, x, y);
      draftVenueRef.current = next;
      setDraftVenue(next);
      await onSaveVenue(next);
      setMessage('Elemento agregado y distribución guardada.');
    } catch (error) {
      draftVenueRef.current = null;
      setDraftVenue(null);
      setMessage(error.message || 'No fue posible agregar el elemento.');
    }
  };

  useEffect(() => {
    if (!floor) return;
    if (!floor.sections.some((item) => item.id === sectionId)) setSectionId(floor.sections[0]?.id || '');
    setSelectedSeats([]);
  }, [floorId]);

  useEffect(() => {
    if (!courses.includes(course)) setCourse(courses.find(matchesCourse) || courses[0] || '');
  }, [courses, course]);

  useEffect(() => {
    const finishDrag = () => { dragSelection.current.active = false; };
    window.addEventListener('pointerup', finishDrag);
    window.addEventListener('pointercancel', finishDrag);
    return () => {
      window.removeEventListener('pointerup', finishDrag);
      window.removeEventListener('pointercancel', finishDrag);
    };
  }, []);

  /** Guarda el plano de asientos y actualiza el mensaje de resultado.
   * @param {object} nextPlan Plano que se almacenará.
   * @param {string} success Mensaje para una operación exitosa.
   * @returns {Promise<void>}
   */
  const persist = async (nextPlan, success) => {
    setSaving(true);
    setMessage('');
    try {
      await onSavePlan(nextPlan);
      setSelectedSeats([]);
      setMessage(success);
    } catch (error) {
      setMessage(error?.message || 'No fue posible guardar el plano.');
    } finally {
      setSaving(false);
    }
  };

  /** Selecciona un establecimiento y carga su plano vacío.
   * @param {string} venueId Identificador del establecimiento.
   * @returns {Promise<void>}
   */
  const handleVenueChange = async (venueId) => {
    if (!venueId) {
      if (stats.assigned > 0 && !window.confirm('Quitar el establecimiento liberará las asignaciones de asientos de este evento. ¿Continuar?')) return;
      await persist(createEmptySeatPlan(event.id), 'El evento quedó configurado sin recinto ni asignación de asientos.');
      return;
    }
    const nextVenue = venues.find((item) => item.id === venueId);
    if (!nextVenue) return;
    if (stats.assigned > 0 && !window.confirm('Cambiar el establecimiento liberará las asignaciones de asientos de este evento. ¿Continuar?')) return;
    await persist(createEmptySeatPlan(event.id, nextVenue), `Plano “${nextVenue.name}” vinculado al evento.`);
  };

  /** Crea un establecimiento y lo selecciona.
   * @param {object} newVenue Datos del establecimiento.
   * @returns {Promise<void>}
   */
  const handleCreateVenue = async (newVenue) => {
    setSaving(true);
    try {
      const stored = await onSaveVenue(newVenue);
      if (stored.templateKey === 'school-space') autoOpenEditorRef.current = stored.id;
      setShowCreator(false);
      await onSavePlan(createEmptySeatPlan(event.id, stored));
      setMessage(`Establecimiento “${stored.name}” creado y seleccionado. Ya puedes arrastrar elementos en el maquetador.`);
    } catch (error) {
      setMessage(error?.message || 'No fue posible crear el establecimiento.');
    } finally {
      setSaving(false);
    }
  };

  const handleEditVenue = async (updated) => {
    setSaving(true);
    try {
      const saved = await onSaveVenue(updated, venueToEdit);
      if (saved.id === storedVenue?.id) {
        draftVenueRef.current = null;
        setDraftVenue(null);
        setSelectedSeats([]);
      }
      setVenueToEdit(null);
      setMessage(`Recinto “${saved.name}” actualizado.`);
    } finally {
      setSaving(false);
    }
  };

  /** Elimina el recinto seleccionado si ningún evento conserva asignaciones o referencias. */
  const handleDeleteVenue = async () => {
    if (!venue || saving) return;
    setSaving(true);
    try {
      const usage = await onFindVenueUsage(venue.id);
      const otherEvents = usage.filter((item) => item.id !== event.id);
      if (otherEvents.length) {
        setMessage(`No se puede eliminar “${venue.name}”: lo usan ${otherEvents.map((item) => item.name).join(', ')}. Desvincúlalo primero de esos eventos.`);
        return;
      }
      if (seatPlan.venueId === venue.id && Object.keys(seatPlan.assignments || {}).length) {
        setMessage('Este evento tiene asientos asignados. Libera las asignaciones antes de eliminar el recinto.');
        return;
      }
      if (!window.confirm(`¿Eliminar definitivamente el recinto “${venue.name}”? Esta acción no se puede deshacer.`)) return;
      if (seatPlan.venueId === venue.id) await onSavePlan(createEmptySeatPlan(event.id));
      await onDeleteVenue(venue.id);
      setMessage(`Recinto “${venue.name}” eliminado.`);
    } catch (error) {
      setMessage(error?.message || 'No fue posible eliminar el recinto.');
    } finally {
      setSaving(false);
    }
  };

  /** Crea el establecimiento predeterminado de la actividad.
   * @returns {Promise<void>}
   */
  const addCcbb = () => handleCreateVenue(createCcbbVenue());
  /** Alterna un asiento en la selección actual.
   * @param {string} seatId Identificador del asiento.
   * @returns {void}
   */
  const toggleSeat = (seatId) => setSelectedSeats((current) => current.includes(seatId) ? current.filter((id) => id !== seatId) : [...current, seatId]);

  /** Agrega o quita un asiento durante una selección arrastrada. */
  const paintSeat = (seatId, select) => setSelectedSeats((current) => {
    const exists = current.includes(seatId);
    if (select && !exists) return [...current, seatId];
    if (!select && exists) return current.filter((id) => id !== seatId);
    return current;
  });

  /** Inicia el pincel de selección usando el estado del primer asiento. */
  const startSeatDrag = (seatId) => {
    const select = !selectedSeats.includes(seatId);
    dragSelection.current = { active: true, select, visited: new Set([seatId]) };
    paintSeat(seatId, select);
  };

  /** Aplica el pincel al entrar en otro asiento con el puntero presionado. */
  const continueSeatDrag = (seatId, pointerEvent) => {
    const drag = dragSelection.current;
    if (pointerEvent.pointerType !== 'mouse' || !drag.active || drag.visited.has(seatId)) return;
    if (pointerEvent.buttons !== 1) {
      drag.active = false;
      return;
    }
    drag.visited.add(seatId);
    paintSeat(seatId, drag.select);
  };

  /** Sugiere asientos libres según la capacidad del estudiante.
   * @returns {void}
   */
  const suggestSeats = () => {
    if (!visibleSeats.length) return;
    const desired = assignmentStep === 'course'
      ? seatsPendingReservation
      : Math.max(1, selectedOwner?.capacity || 0);
    const available = visibleSeats.filter((seat) => {
      const assignment = seatPlan.assignments?.[seat.id];
      return assignmentStep === 'course' ? !assignment : matchesCourse(assignment?.course) && !assignment.ownerId;
    }).slice(0, desired).map((seat) => seat.id);
    setEditingLayout(false);
    setSelectedSeats(available);
    setMessage(available.length < desired ? `Solo hay ${available.length} asientos libres en este sector.` : `Se seleccionaron ${available.length} asientos sugeridos.`);
  };

  /** Aplica la asignación de asientos seleccionada.
   * @returns {void}
   */
  const applyAssignment = () => {
    if (assignmentStep === 'owners' && !selectedOwner) {
      setMessage('Selecciona un alumno o familia del curso.');
      return;
    }
    if (assignmentStep === 'owners') {
      const outsideCourse = selectedSeats.filter((seatId) => !matchesCourse(seatPlan.assignments?.[seatId]?.course));
      if (outsideCourse.length) {
        setMessage(`Hay ${outsideCourse.length} asiento(s) que todavía no están reservados para ${course}. Completa primero el paso 1.`);
        return;
      }
    }
    const occupied = selectedSeats.filter((seatId) => assignmentStep === 'course'
      ? seatPlan.assignments?.[seatId]
      : seatPlan.assignments?.[seatId]?.ownerId);
    if (occupied.length > 0 && !window.confirm(`${occupied.length} asiento(s) ya tienen una asignación. ¿Deseas reemplazarla?`)) return;
    const next = assignSeats(seatPlan, selectedSeats, {
      course,
      color,
      ownerId: assignmentStep === 'owners' ? selectedOwner?.id || '' : '',
      ownerType: assignmentStep === 'owners' ? selectedOwner?.type || '' : '',
      ownerName: assignmentStep === 'owners' ? selectedOwner?.name || '' : ''
    });
    persist(next, assignmentStep === 'course'
      ? `${selectedSeats.length} asiento(s) reservados para ${course}. Ya puedes pasar a asignar alumnos.`
      : `${selectedSeats.length} asiento(s) asignados a ${selectedOwner.name}.`);
  };

  /** Distribuye un asiento reservado a cada alumno o familia pendiente del curso. */
  const handleAutoAssign = () => {
    const result = autoAssignCourseOwners(seatPlan, course, courseOwners);
    persist(result.plan, `${result.assignedOwners} alumno(s) o familia(s) asignados automáticamente. ${result.pendingOwners ? `${result.pendingOwners} quedaron pendientes por falta de asientos.` : 'El curso quedó distribuido.'}`);
  };

  /** Genera hojas A4 listas para imprimir en papel adhesivo. */
  const handleDownloadLabels = async () => {
    setGeneratingLabels(true);
    setMessage('');
    try {
      await downloadSeatLabelsPdf({
        venue,
        seatPlan,
        event,
        organization,
        assignedOnly: labelScope === 'assigned'
      });
      setMessage('PDF de etiquetas generado. Imprime en tamaño real (100 %) y sin ajustar a página.');
    } catch (error) {
      setMessage(error?.message || 'No fue posible generar las etiquetas.');
    } finally {
      setGeneratingLabels(false);
    }
  };

  const handleDownloadMap = async () => {
    setGeneratingMap(true);
    setMessage('');
    try {
      await downloadSeatMapPdf({ venue: storedVenue, seatPlan, event, students });
      setMessage('Plano PDF descargado en Carta horizontal.');
    } catch (error) {
      setMessage(error?.message || 'No fue posible generar el plano PDF.');
    } finally {
      setGeneratingMap(false);
    }
  };

  if (!venues.length) {
    return (
      <div className="mx-auto max-w-4xl space-y-6 px-4 py-8">
        <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <Building2 className="mx-auto h-12 w-12 text-sky-600" />
          <h1 className="mt-4 text-2xl font-black text-slate-900">Establecimientos y asientos</h1>
          <p className="mx-auto mt-2 max-w-xl text-sm text-slate-600">El recinto es opcional. Puedes operar este evento normalmente sin plano, o guardar varios establecimientos para reutilizarlos cuando necesites asignar asientos.</p>
          <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
            <button onClick={addCcbb} disabled={saving} className="flex items-center justify-center gap-2 rounded-xl bg-sky-600 px-5 py-3 text-sm font-black text-white"><Layers3 className="h-4 w-4" />Usar plano CCBB 2026</button>
            <button onClick={() => setShowCreator(true)} className="flex items-center justify-center gap-2 rounded-xl border border-slate-300 px-5 py-3 text-sm font-black text-slate-700"><Plus className="h-4 w-4" />Crear recinto con maquetador</button>
          </div>
          {message && <p role="status" className="mt-4 text-sm font-bold text-sky-700">{message}</p>}
        </div>
        {showCreator && <VenueCreator onCreate={handleCreateVenue} onClose={() => setShowCreator(false)} />}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-5 px-4 py-6 sm:px-6">
      <header className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:flex-row lg:items-center lg:justify-between">
        <div><h1 className="flex items-center gap-2 text-xl font-black text-slate-900"><Armchair className="h-6 w-6 text-sky-600" />Asignación de asientos</h1><p className="mt-1 text-xs text-slate-500">{organization.name} · {event.name}. Los cambios solo afectan este evento.</p></div>
        <div className="flex flex-wrap gap-2">
          <select value={venue?.id || ''} onChange={(change) => handleVenueChange(change.target.value)} className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-800">
            <option value="">Sin recinto · evento sin asientos</option>
            {venues.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.seatCount} asientos</option>)}
          </select>
          {!venues.some((item) => item.templateKey === 'ccbb-2026') && <button onClick={addCcbb} className="rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-black text-sky-800">Agregar CCBB</button>}
          <button onClick={() => setShowCreator(true)} className="flex items-center gap-1 rounded-xl border border-slate-300 px-3 py-2 text-xs font-black text-slate-700"><Plus className="h-4 w-4" />Otro recinto</button>
          <button type="button" onClick={() => setVenueToEdit(storedVenue || venues[0])} disabled={saving} className="flex items-center gap-1 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-black text-sky-800 disabled:opacity-50">
            Editar recinto
          </button>
          {venue?.templateKey === 'school-space' && <button type="button" onClick={openLayoutEditor} className="flex items-center gap-1 rounded-xl bg-amber-500 px-3 py-2 text-xs font-black text-white shadow-sm"><MousePointer2 className="h-4 w-4" />Maquetador · arrastrar y soltar</button>}
          {venue && <button type="button" onClick={handleDeleteVenue} disabled={saving} className="flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-black text-rose-800 disabled:opacity-50"><Trash2 className="h-4 w-4" />Eliminar recinto</button>}
        </div>
      </header>

      {!venue ? <div className="rounded-2xl border border-sky-200 bg-sky-50 p-5 text-sm text-sky-950"><p className="font-black">Este evento funciona sin recinto.</p><p className="mt-1 text-xs font-medium text-sky-800">La asistencia, los QR, los cupos y las puertas continúan disponibles. Selecciona un establecimiento arriba solamente si deseas administrar asientos.</p>{message && <p role="status" className="mt-3 font-bold text-sky-800">{message}</p>}</div> : <>
        {venue.templateKey !== 'school-space' && <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950"><p className="font-black">¿Buscas el maquetador con arrastrar y soltar?</p><p className="mt-1">Está disponible en los recintos escolares nuevos. Crea uno con “Otro recinto” y, al guardarlo, se abrirá el editor del plano.</p><button type="button" onClick={() => setShowCreator(true)} className="mt-2 rounded-lg bg-amber-500 px-3 py-2 font-black text-white">Crear recinto con maquetador</button></div>}
        <section className="grid grid-cols-2 gap-3 md:grid-cols-5">
          {[['Total', stats.total], ['Disponibles', stats.available], ['Con curso', stats.assigned], ['Con familia/alumno', stats.withOwner], ['Cursos', stats.courses]].map(([label, value]) => <div key={label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><p className="text-[10px] font-black uppercase tracking-wider text-slate-500">{label}</p><p className="mt-1 text-2xl font-black text-slate-900">{value}</p></div>)}
        </section>

        <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div>
            <h2 className="text-sm font-black text-slate-950">Plano del evento</h2>
            <p className="mt-1 text-xs text-slate-600">Carta horizontal con el plano general y una guía visual por bloques para pegar las etiquetas.</p>
          </div>
          <button type="button" onClick={handleDownloadMap} disabled={generatingMap || saving}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-sky-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-sky-600 disabled:opacity-50">
            <Download className="h-4 w-4" />{generatingMap ? 'Generando plano…' : 'Descargar plano PDF · Carta horizontal'}
          </button>
        </section>

        <section className="flex flex-col gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3"><Tags className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" /><div><h2 className="text-sm font-black text-amber-950">Etiquetas adhesivas para los asientos</h2><p className="mt-1 text-xs text-amber-800">PDF A4 con 24 etiquetas por hoja (63,5 × 33,9 mm), código grande, curso y apoderado cuando estén asignados.</p></div></div>
          <div className="flex shrink-0 flex-col gap-2 sm:flex-row">
            <select value={labelScope} onChange={(change) => setLabelScope(change.target.value)} className="rounded-xl border border-amber-300 bg-white px-3 py-2 text-xs font-bold text-slate-700"><option value="all">Todos los asientos</option><option value="assigned">Solo asignados</option></select>
            <button type="button" onClick={handleDownloadLabels} disabled={generatingLabels} className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-600 px-4 py-2 text-xs font-black text-white hover:bg-amber-500 disabled:opacity-50"><Download className="h-4 w-4" />{generatingLabels ? 'Generando…' : 'Descargar etiquetas PDF'}</button>
          </div>
        </section>

        <div className="grid gap-5 xl:grid-cols-[330px_minmax(0,1fr)]">
          <aside className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="grid grid-cols-2 gap-2" aria-label="Etapa de asignación">
              <button type="button" onClick={() => { setEditingLayout(false); if (assignmentStep !== 'course') { setAssignmentStep('course'); setOwnerKey(''); setSelectedSeats([]); } }} className={`rounded-xl border p-3 text-left ${assignmentStep === 'course' ? 'border-sky-500 bg-sky-50 text-sky-950 ring-2 ring-sky-100' : 'border-slate-200 text-slate-600'}`}>
                <span className="block text-[10px] font-black uppercase tracking-wider">Paso 1</span>
                <span className="mt-1 block text-xs font-black">Reservar al curso</span>
              </button>
              <button type="button" onClick={() => { setEditingLayout(false); if (assignmentStep !== 'owners') { setAssignmentStep('owners'); setSelectedSeats([]); } }} className={`rounded-xl border p-3 text-left ${assignmentStep === 'owners' ? 'border-violet-500 bg-violet-50 text-violet-950 ring-2 ring-violet-100' : 'border-slate-200 text-slate-600'}`}>
                <span className="block text-[10px] font-black uppercase tracking-wider">Paso 2</span>
                <span className="mt-1 block text-xs font-black">Asignar alumnos</span>
              </button>
            </div>
            <div><label className="text-xs font-black text-slate-700">Curso</label><select value={course} onChange={(change) => { setCourse(change.target.value); setOwnerKey(''); setSelectedSeats([]); }} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold"><option value="">Seleccionar curso</option>{courses.map((item) => <option key={item}>{item}</option>)}</select></div>
            <div className="flex flex-wrap gap-2" aria-label="Color del curso">{SEAT_COLORS.map((item) => <button key={item} type="button" onClick={() => setColor(item)} aria-label={`Usar color ${item}`} className={`h-8 w-8 rounded-full border-2 ${color === item ? 'border-slate-950 ring-2 ring-sky-300' : 'border-white'}`} style={{ backgroundColor: item }}>{color === item && <Check className="mx-auto h-4 w-4 text-white" />}</button>)}</div>
            {assignmentStep === 'course' ? (
              <div className="rounded-xl border border-sky-100 bg-sky-50 p-3 text-xs text-sky-950">
                <p className="font-black">{seatsPendingReservation ? "Reserva la zona del curso" : "Reserva del curso"}</p>
                <p className="mt-1">{activeCourseStudents.length} de {courseStudents.length} alumnos habilitados para asientos · {courseOwners.length - courseFamilyCount} individuales · {courseFamilyCount} familias con cupo compartido.</p>
                <p className="mt-1">{courseAssignments.length} asientos reservados · {seatsPendingReservation} por reservar.</p>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="rounded-xl border border-violet-100 bg-violet-50 p-3 text-xs text-violet-950">
                  <p className="font-black">Distribución del curso</p>
                  <p className="mt-1">{courseOwnerKeys.size} de {courseOwners.length} alumnos individuales o familias tienen todos sus asientos · {seatsPendingAssignment} asientos por asignar.</p>
                </div>
                <div><label className="text-xs font-black text-slate-700">Alumno o familia</label><select value={ownerKey} onChange={(change) => setOwnerKey(change.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"><option value="">Seleccionar de {course || 'este curso'}</option>{courseOwners.map((owner) => <option key={owner.key} value={owner.key}>{owner.type === 'family' ? 'Familia' : 'Alumno'} · {owner.name} · {Math.max(1, owner.capacity || 0)} puesto(s){courseOwnerKeys.has(owner.key) ? ' · asignado' : ''}</option>)}</select>{selectedOwner?.type === 'family' && <p className="mt-1 text-[11px] text-slate-500">Integrantes: {selectedOwner.members.join(', ')}</p>}</div>
                <button onClick={handleAutoAssign} disabled={saving || !course || !courseOwners.length || courseOwnerKeys.size >= courseOwners.length || !unassignedSeats} className="flex w-full items-center justify-center gap-2 rounded-xl border border-violet-200 bg-violet-50 py-2.5 text-xs font-black text-violet-800 disabled:opacity-40"><UsersRound className="h-4 w-4" />Distribuir automáticamente</button>
              </div>
            )}
            <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600"><MousePointer2 className="mb-1 h-4 w-4 text-sky-600" />Toca o haz clic en los asientos para seleccionarlos. Con el mouse también puedes arrastrar para seleccionar varios.</div>
            <button onClick={suggestSeats} disabled={!visibleSeats.length || !course || (assignmentStep === 'course' ? !seatsPendingReservation : !selectedOwner)} className="flex w-full items-center justify-center gap-2 rounded-xl border border-violet-200 bg-violet-50 py-2.5 text-xs font-black text-violet-800 disabled:opacity-40"><Sparkles className="h-4 w-4" />{assignmentStep === 'course' ? `Sugerir ${seatsPendingReservation} para el curso` : `Sugerir ${Math.max(1, selectedOwner?.capacity || 1)} reservado(s)`}</button>
            <button onClick={applyAssignment} disabled={saving || editingLayout || !selectedSeats.length || !course || (assignmentStep === 'owners' && !selectedOwner)} className="flex w-full items-center justify-center gap-2 rounded-xl bg-sky-600 py-3 text-sm font-black text-white disabled:bg-slate-300"><Save className="h-4 w-4" />{assignmentStep === 'course' ? `Reservar ${selectedSeats.length || ''} al curso` : `Asignar ${selectedSeats.length || ''} a alumno`}</button>
            <button onClick={() => persist(releaseSeats(seatPlan, selectedSeats), `${selectedSeats.length} asiento(s) liberado(s).`)} disabled={saving || !selectedSeats.length} className="flex w-full items-center justify-center gap-2 rounded-xl border border-rose-200 py-2.5 text-xs font-black text-rose-700 disabled:opacity-40"><Eraser className="h-4 w-4" />Liberar seleccionados</button>
            {selectedOwner && selectedSeats.length > 0 && selectedSeats.length !== Math.max(1, selectedOwner.capacity || 0) && <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-bold text-amber-900">La selección tiene {selectedSeats.length} asientos y el cupo registrado es {Math.max(1, selectedOwner.capacity || 0)}. Puedes guardarla, pero conviene revisar la diferencia.</p>}
            {editingLayout && <button type="button" onClick={() => setEditingLayout(false)} className="text-xs font-bold text-sky-800 underline">Terminar edición para seleccionar asientos</button>}
            {message && <p role="status" className="text-xs font-bold text-sky-700">{message}</p>}
          </aside>

          <section ref={mapPanelRef} className="min-w-0 scroll-mt-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2">{venue.floors.map((item) => <button key={item.id} onClick={() => setFloorId(item.id)} className={`rounded-xl px-4 py-2 text-xs font-black ${floor?.id === item.id ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'}`}>{item.name}</button>)}</div>
              {floor?.layout && <label className="flex items-center gap-2 text-xs font-bold text-slate-600">Zoom<select value={zoom} onChange={(change) => setZoom(Number(change.target.value))} className="rounded-lg border border-slate-300 bg-white px-2 py-1.5"><option value="0.5">50%</option><option value="0.65">65%</option><option value="0.75">75%</option><option value="0.9">90%</option><option value="1">100%</option></select></label>}
            </div>
            <div className="mb-5 flex gap-2 overflow-x-auto pb-1">{floor?.sections.map((item) => <button key={item.id} title={floor.layout ? 'Seleccionar todos los asientos del bloque' : 'Mostrar bloque'} onClick={() => { setSectionId(item.id); setSelectedSeats(floor.layout ? item.seats.map((seat) => seat.id) : []); }} className={`whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-bold ${section?.id === item.id ? 'border-sky-500 bg-sky-50 text-sky-800' : 'border-slate-200 text-slate-600'}`}>{item.name}</button>)}</div>
            {floor?.layout ? (
              <>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-4"><div><h2 className="font-black text-slate-900">{floor.name}</h2><p className="text-xs text-slate-500">Plano completo{venue.dimensions ? ` · ${venue.dimensions.widthMeters} × ${venue.dimensions.lengthMeters} m` : ''} · {floorSeats.length} asientos · seleccionados {selectedSeats.length}</p></div><div className="flex items-center gap-3">{venue.templateKey === 'school-space' && <button type="button" onClick={() => { setEditingLayout((current) => !current); setSelectedSeats([]); }} className={`rounded-lg px-3 py-2 text-xs font-black ${editingLayout ? 'bg-amber-500 text-white' : 'bg-amber-50 text-amber-900'}`}>{editingLayout ? 'Terminar edición' : 'Mover elementos'}</button>}<button onClick={() => setSelectedSeats([])} className="text-xs font-black text-sky-700">Limpiar selección</button></div></div>
                {editingLayout && <div className="mb-3 rounded-xl bg-amber-50 p-3 text-xs font-bold text-amber-900">
                  <p>Arrastra un elemento al plano para agregarlo. Luego arrástralo para moverlo; los pasillos se ajustan entre sillas o filas. También puedes usar las flechas del teclado.</p>
                  <div className="mt-2 flex flex-wrap gap-2" aria-label="Elementos para agregar al plano">
                    {[['stage', 'Escenario'], ['vertical-aisle', 'Pasillo entre sillas'], ['horizontal-aisle', 'Pasillo entre filas']].map(([type, label]) =>
                      <button key={type} type="button" draggable onDragStart={(event) => event.dataTransfer.setData('application/x-venue-element', type)}
                        onClick={() => handleAddElement(type, type === 'stage' ? Math.round(floor.layout.width * 0.3) : Math.round(floor.layout.width * 0.5), type === 'stage' ? 10 : Math.round(floor.layout.height * 0.5))}
                        className="cursor-grab rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs font-black shadow-sm active:cursor-grabbing">
                        + {label}
                      </button>)}
                  </div>
                  <p className="mt-2 font-normal">En pantallas táctiles, toca un elemento para agregarlo y después muévelo sobre el plano.</p>
                </div>}
                <SpatialFloorMap floor={floor} assignments={seatPlan.assignments} selectedSeats={selectedSeats} onToggle={editingLayout ? undefined : toggleSeat} onDragStart={editingLayout ? undefined : startSeatDrag} onDragEnter={editingLayout ? undefined : continueSeatDrag} onSelectSection={(item) => { if (!editingLayout) { setSectionId(item.id); setSelectedSeats(item.seats.map((seat) => seat.id)); } }} zoom={zoom} editing={editingLayout} onMoveElement={handleMoveElement} onAddElement={handleAddElement} />
              </>
            ) : <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <div className="mb-4 flex items-center justify-between gap-4"><div><h2 className="font-black text-slate-900">{section?.name}</h2><p className="text-xs text-slate-500">{section?.seats.length || 0} asientos · seleccionados {selectedSeats.length}</p></div><button onClick={() => setSelectedSeats(section?.seats.map((seat) => seat.id) || [])} className="text-xs font-black text-sky-700">Seleccionar sector</button></div>
              <div className={`mx-auto flex min-w-max gap-4 ${venue.stage?.position === 'left' || venue.stage?.position === 'right' ? 'flex-row items-center' : 'flex-col'}`}>
                {venue.stage?.position === 'top' && <div className="rounded-xl border-2 border-slate-400 bg-slate-100 py-3 text-center text-lg font-black tracking-[0.2em] text-slate-700">{venue.stage.label}</div>}
                {venue.stage?.position === 'left' && <div className="flex w-12 items-center justify-center rounded-xl border-2 border-slate-400 bg-slate-100 py-6 text-center text-xs font-black uppercase text-slate-700 [writing-mode:vertical-rl]">{venue.stage.label}</div>}
                <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${section?.columns || 1}, minmax(2rem, 2.25rem))` }}>
                  {section?.seats.map((seat) => <SeatButton key={seat.id} seat={seat} assignment={seatPlan.assignments?.[seat.id]} selected={selectedSeats.includes(seat.id)} onToggle={toggleSeat} onDragStart={startSeatDrag} onDragEnter={continueSeatDrag} />)}
                </div>
                {venue.stage?.position === 'right' && <div className="flex w-12 items-center justify-center rounded-xl border-2 border-slate-400 bg-slate-100 py-6 text-center text-xs font-black uppercase text-slate-700 [writing-mode:vertical-rl]">{venue.stage.label}</div>}
                {venue.stage?.position === 'bottom' && <div className="rounded-xl border-2 border-slate-400 bg-slate-100 py-3 text-center text-lg font-black tracking-[0.2em] text-slate-700">{venue.stage.label}</div>}
              </div>
            </div>}
            <div className="mt-4 border-t border-slate-200 pt-3">
              <h3 className="text-xs font-bold text-slate-700">Asientos por curso en esta planta</h3>
              <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-2 text-xs font-bold text-slate-700">
                {seatLegend.map(({ key, name, color, count }) => (
                  <li key={key} className="flex items-center gap-2">
                    <span aria-hidden="true" className="h-4 w-4 shrink-0 rounded border border-slate-400/50" style={{ backgroundColor: color }} />
                    {name} ({count})
                  </li>
                ))}
              </ul>
              <p className="mt-2 flex items-center gap-1.5 text-xs text-slate-600"><span aria-hidden="true" className="h-2 w-2 rounded-full bg-slate-950" />El punto indica una silla asignada a un alumno o familia.</p>
            </div>
            <p className="mt-2 text-xs text-slate-600">Cada silla muestra la fila arriba y el número abajo. En la etiqueta PDF, ambos aparecen al final del código.</p>
          </section>
        </div>
      </>}
      {venueToEdit && <VenueCreator key={venueToEdit.id} existingVenue={venueToEdit} venues={venues} onSelectVenue={(id) => setVenueToEdit(venues.find((item) => item.id === id) || null)}
        onCreate={handleEditVenue} onClose={() => setVenueToEdit(null)} saving={saving} />}
      {showCreator && <VenueCreator onCreate={handleCreateVenue} onClose={() => setShowCreator(false)} />}
    </div>
  );
}
