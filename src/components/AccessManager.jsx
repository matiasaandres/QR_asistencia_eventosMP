import React, { useMemo, useState } from 'react';
import { DoorClosed, Pencil, Plus, Radio, Trash2 } from 'lucide-react';
import { addAccessDoor, removeAccessDoor, renameAccessDoor } from '../services/accessPolicy.js';
import { buildDoorMetrics, relevantDoorSessions } from '../services/operationsPolicy.js';
import { currentAccessName } from '../services/accessRegistry.js';

export default function AccessManager({ event, currentDoor, sessions, logs, onSaveDoors, onDoorChange }) {
  const [name, setName] = useState('');
  const [editingDoor, setEditingDoor] = useState('');
  const [editedName, setEditedName] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const mappedLogs = useMemo(() => logs.map((log) => ({ ...log, doorName: currentAccessName(event, log) })), [logs, event]);
  const metrics = useMemo(() => buildDoorMetrics(relevantDoorSessions(sessions, event.doors), mappedLogs), [sessions, mappedLogs, event.doors]);

  const save = async (doors, success, selectedDoor, renamedFrom) => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await onSaveDoors(doors, selectedDoor, renamedFrom);
      setMessage(success);
      setName('');
      setEditingDoor('');
    } catch (saveError) {
      setError(saveError.message || 'No fue posible guardar los accesos.');
    } finally {
      setBusy(false);
    }
  };

  const add = (submitEvent) => {
    submitEvent.preventDefault();
    try {
      const doors = addAccessDoor(event.doors, name);
      void save(doors, 'Acceso agregado al evento.');
    } catch (validationError) {
      setError(validationError.message);
    }
  };

  const remove = (door) => {
    if (!window.confirm(`¿Quitar “${door}” del selector de accesos? Los movimientos anteriores conservarán su puerta original.`)) return;
    try {
      const doors = removeAccessDoor(event.doors, door);
      void save(doors, 'Acceso quitado del selector.');
    } catch (validationError) {
      setError(validationError.message);
    }
  };

  const rename = (submitEvent) => {
    submitEvent.preventDefault();
    try {
      const doors = renameAccessDoor(event.doors, editingDoor, editedName);
      void save(doors, 'Nombre del acceso actualizado.', currentDoor === editingDoor ? doors[event.doors.indexOf(editingDoor)] : undefined, editingDoor);
    } catch (validationError) {
      setError(validationError.message);
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
      <header>
        <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-sky-700">Administración del evento</p>
        <h1 className="mt-1 text-2xl font-black text-slate-950">Entradas y accesos</h1>
        <p className="mt-1 text-sm text-slate-600">Organiza las puertas de “{event.name}” y elige dónde opera este dispositivo. Los movimientos anteriores permanecen en el historial.</p>
      </header>

      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm font-bold text-rose-800">{error}</p>}
      {message && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm font-bold text-emerald-800">{message}</p>}

      <section className="grid gap-4 lg:grid-cols-3">
        <form onSubmit={add} className="rounded-2xl border border-sky-200 bg-sky-50 p-5 shadow-sm lg:col-span-2">
          <h2 className="flex items-center gap-2 font-extrabold text-slate-950"><Plus className="h-5 w-5" /> Agregar acceso</h2>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <input aria-label="Nombre del nuevo acceso" value={name} onChange={(change) => setName(change.target.value)} maxLength={60} placeholder="Ej: Entrada norte" className="min-w-0 flex-1 rounded-xl border border-sky-200 bg-white px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-sky-300" />
            <button disabled={busy} className="rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">{busy ? 'Guardando…' : 'Agregar'}</button>
          </div>
          <p className="mt-2 text-xs text-slate-600">Entre 1 y 20 accesos por evento.</p>
        </form>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="font-extrabold text-slate-950">Este dispositivo</h2>
          <label className="mt-3 block text-xs font-bold text-slate-600">Acceso seleccionado
            <select value={currentDoor} onChange={(change) => onDoorChange(change.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900">
              {event.doors.map((door) => <option key={door} value={door}>{door}</option>)}
            </select>
          </label>
          <p className="mt-2 text-xs text-slate-500">Los próximos movimientos se registrarán con esta puerta.</p>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="flex items-center gap-2 font-extrabold text-slate-950"><DoorClosed className="h-5 w-5 text-sky-700" /> Accesos configurados ({event.doors.length})</h2>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {event.doors.map((door) => {
            const devices = metrics.filter((session) => session.doorName === door);
            const online = devices.filter((session) => session.connected).length;
            return <article key={door} className="rounded-xl border border-slate-200 p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-bold text-slate-950">{door}{door === currentDoor && <span className="ml-2 rounded-full bg-sky-100 px-2 py-0.5 text-[10px] text-sky-800">Este dispositivo</span>}</h3>
                  <p className="mt-1 flex items-center gap-1 text-xs text-slate-600"><Radio className="h-3.5 w-3.5" /> {online} dispositivo(s) en línea · {devices.length} registrado(s)</p>
                  <p className="mt-1 text-xs text-slate-500">{mappedLogs.filter((log) => log.doorName === door).length} movimiento(s) en el historial cargado</p>
                </div>
                <div className="flex shrink-0 gap-1">
                  <button type="button" disabled={busy} onClick={() => { setEditingDoor(door); setEditedName(door); setError(''); }} className="rounded-lg p-2 text-sky-700 hover:bg-sky-50 disabled:opacity-50" aria-label={`Editar ${door}`} title="Editar nombre"><Pencil className="h-4 w-4" /></button>
                  <button type="button" disabled={busy || event.doors.length === 1} onClick={() => remove(door)} className="rounded-lg p-2 text-rose-700 hover:bg-rose-50 disabled:opacity-50" aria-label={`Quitar ${door}`} title={event.doors.length === 1 ? 'Debe quedar al menos un acceso' : 'Quitar del selector'}><Trash2 className="h-4 w-4" /></button>
                </div>
              </div>
              {editingDoor === door && <form onSubmit={rename} className="mt-3 flex flex-wrap gap-2"><input aria-label={`Nuevo nombre de ${door}`} required minLength={2} maxLength={60} value={editedName} onChange={(change) => setEditedName(change.target.value)} className="min-w-0 flex-1 rounded-lg border border-sky-200 px-3 py-2 text-sm" /><button disabled={busy} className="rounded-lg bg-sky-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">Guardar</button><button type="button" onClick={() => setEditingDoor('')} className="rounded-lg px-3 py-2 text-xs font-bold text-slate-600">Cancelar</button></form>}
            </article>;
          })}
        </div>
      </section>
    </div>
  );
}
