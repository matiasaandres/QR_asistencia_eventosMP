/**
 * Historial paginado de movimientos con filtros, métricas y correcciones
 * administrativas autorizadas.
 */

import React, { useEffect, useState } from 'react';
import { 
  History, 
  Search, 
  DoorClosed, 
  Clock, 
  Calendar, 
  User, 
  Users,
  FileSpreadsheet,
  Trash2,
  Loader2
} from 'lucide-react';
import { exportToExcel } from '../services/export';

/** Renderiza la bitácora paginada y sus acciones.
 * @param {object} props Movimientos y callbacks de historial.
 * @returns {JSX.Element} Historial de movimientos.
 */
export default function HistoryLog({
  logs, 
  event, 
  students,
  organization,
  onDeleteLog,
  hasMore = false,
  loadingMore = false,
  onLoadMore,
  onFetchAllLogs
}) {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedDoor, setSelectedDoor] = useState('ALL');
  const [deletingLogId, setDeletingLogId] = useState(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const [completeLogs, setCompleteLogs] = useState(null);
  const [searchingAll, setSearchingAll] = useState(false);
  const [searchError, setSearchError] = useState('');

  useEffect(() => {
    setCompleteLogs(null);
    setSearchTerm('');
    setSelectedDoor('ALL');
  }, [organization?.id, event?.id]);

  const searchEntireHistory = async () => {
    if (!onFetchAllLogs || searchingAll) return;
    setSearchingAll(true);
    setSearchError('');
    try {
      setCompleteLogs(await onFetchAllLogs());
    } catch (error) {
      setSearchError(error.message || 'No fue posible consultar todo el historial.');
    } finally {
      setSearchingAll(false);
    }
  };

  /** Exporta la bitácora completa a una planilla.
   * @returns {Promise<void>}
   */
  const handleExport = async () => {
    if (exporting) return;
    setExporting(true);
    setExportError('');
    try {
      const completeLogs = onFetchAllLogs ? await onFetchAllLogs() : logs;
      await exportToExcel({ event, students, logs: completeLogs, organization });
    } catch (error) {
      setExportError(error.message || 'No fue posible generar la planilla.');
    } finally {
      setExporting(false);
    }
  };

  /** Solicita y elimina un movimiento de la bitácora.
   * @param {object} log Movimiento que se eliminará.
   * @returns {Promise<void>}
   */
  const handleDeleteLog = async (log) => {
    if (!onDeleteLog) return;
    const description = `${log.studentName || 'este estudiante'} · ${log.formattedTime || 'sin hora'}`;
    const count = Number(log.count) || 0;
    if (!window.confirm(`¿Remover el movimiento de ${description}?\n\nLos contadores de acceso y permanencia se recalcularán en forma inversa.`)) return;

    setDeletingLogId(log.id);
    try {
      await onDeleteLog(log);
    } catch (error) {
      console.error(error);
      alert(`No fue posible remover el registro: ${error.message}`);
    } finally {
      setDeletingLogId(null);
    }
  };

  const visibleLogs = completeLogs ? [...new Map([...completeLogs, ...logs].map((log) => [log.id, log])).values()] : logs;
  const filteredLogs = visibleLogs.filter((log) => {
    const term = searchTerm.toLowerCase();
    const matchesSearch = 
      !term ||
      (log.studentName && log.studentName.toLowerCase().includes(term)) ||
      (log.course && log.course.toLowerCase().includes(term)) ||
      (log.studentId && log.studentId.toLowerCase().includes(term)) ||
      (log.formattedDate && log.formattedDate.toLowerCase().includes(term)) ||
      (log.guestName && log.guestName.toLowerCase().includes(term)) ||
      (log.relationship && log.relationship.toLowerCase().includes(term));

    const matchesDoor = selectedDoor === 'ALL' || log.doorName === selectedDoor;

    return matchesSearch && matchesDoor;
  });

  const doors = Array.from(new Set(visibleLogs.map((l) => l.doorName).filter(Boolean)));

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Header */}
      <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 flex items-center gap-2">
            <History className="w-6 h-6 text-sky-600" />
            Bitácora de Ingresos Registrados
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Registro cronológico de ingresos, salidas y reingresos
          </p>
        </div>

        <button
          onClick={handleExport}
          disabled={exporting}
          className="flex items-center justify-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow-sm transition-colors"
        >
          {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSpreadsheet className="w-4 h-4" />}
          <span>{exporting ? 'Preparando historial…' : 'Exportar historial completo'}</span>
        </button>
      </div>
      {exportError && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm font-semibold text-rose-700">{exportError}</p>}
      {searchError && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm font-semibold text-rose-700">{searchError}</p>}

      {/* Filter and Search */}
      <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-200 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar en el historial por estudiante, curso o código..."
            className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
        </div>

        {doors.length > 0 && (
          <select
            value={selectedDoor}
            onChange={(e) => setSelectedDoor(e.target.value)}
            className="text-xs font-semibold bg-slate-100 border border-slate-200 text-slate-700 rounded-xl px-3 py-2 focus:outline-none"
          >
            <option value="ALL">Todas las puertas</option>
            {doors.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600"><span>{completeLogs ? 'Búsqueda en todo el historial consultado' : `Búsqueda en ${logs.length} movimientos cargados`}</span>{!completeLogs && onFetchAllLogs && <button type="button" disabled={searchingAll} onClick={searchEntireHistory} className="rounded-lg bg-sky-100 px-3 py-2 font-bold text-sky-900 disabled:opacity-50">{searchingAll ? 'Consultando historial…' : 'Buscar en todo el historial'}</button>}</div>

      {/* Table of logs */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase tracking-wider">
              <tr>
                <th className="py-3 px-4">Fecha y hora</th>
                <th className="py-3 px-4">Estudiante</th>
                <th className="py-3 px-4">Curso</th>
                <th className="py-3 px-4 text-center">Personas</th>
                <th className="py-3 px-4 text-center">Acumulado</th>
                <th className="py-3 px-4">Punto / Puerta</th>
                <th className="py-3 px-4 text-right">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan="7" className="py-12 text-center text-slate-400">
                    No hay registros de ingreso que coincidan con la búsqueda.
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-4 font-mono text-slate-600 font-semibold whitespace-nowrap">
                      <div>{log.formattedDate || 'Sin fecha'}</div>
                      <div className="text-[11px] text-slate-500">{log.formattedTime || 'Sin hora'}</div>
                    </td>
                    <td className="py-3 px-4 font-bold text-slate-900">
                      <div>{log.studentName}</div><div className={`mt-1 text-[10px] font-black uppercase ${log.movementType === 'EXIT' ? 'text-amber-700' : log.movementType === 'REENTRY' ? 'text-sky-700' : 'text-emerald-700'}`}>{log.movementType === 'EXIT' ? 'Salida' : log.movementType === 'REENTRY' ? 'Reingreso' : 'Ingreso'}</div>
                      {log.isExtra && (
                        <div className="mt-1 text-[11px] font-semibold text-violet-700">
                          Cupo extra: {log.guestName} ({log.relationship})
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <span className="bg-sky-50 text-sky-800 border border-sky-200 font-semibold px-2 py-0.5 rounded-md">
                        {log.course}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-center font-bold">
                      <span className={`px-2 py-0.5 rounded-md ${
                        log.isExtra
                          ? 'bg-violet-100 text-violet-800'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}>
                        {log.isExtra ? 'Extra +1' : `${log.movementType === 'EXIT' ? '-' : '+'}${log.count}`}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-center font-semibold text-slate-700">
                      {log.accumulated} autorizadas · {log.insideAfter ?? log.accumulated} dentro
                    </td>
                    <td className="py-3 px-4 text-slate-600 font-medium">
                      {log.doorName}
                    </td>
                    <td className="py-3 px-4 text-right">
                      {onDeleteLog && <button
                        type="button"
                        onClick={() => handleDeleteLog(log)}
                        disabled={deletingLogId === log.id}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-rose-50 px-2.5 py-1.5 font-bold text-rose-700 transition-colors hover:bg-rose-100 disabled:cursor-wait disabled:opacity-50"
                        title="Eliminar este registro de la base de datos"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>{deletingLogId === log.id ? 'Removiendo…' : 'Remover registro'}</span>
                      </button>}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div className="flex flex-col items-center gap-2 border-t border-slate-100 p-4">
          <p className="text-xs font-semibold text-slate-500">{visibleLogs.length.toLocaleString('es-CL')} movimientos consultados</p>
          {hasMore && onLoadMore && <button
            type="button"
            onClick={onLoadMore}
            disabled={loadingMore}
            className="inline-flex items-center gap-2 rounded-xl bg-sky-50 px-4 py-2 text-xs font-extrabold text-sky-800 hover:bg-sky-100 disabled:cursor-wait disabled:opacity-60"
          >
            {loadingMore && <Loader2 className="h-4 w-4 animate-spin" />}
            {loadingMore ? 'Cargando…' : 'Cargar 50 movimientos anteriores'}
          </button>}
          {!hasMore && logs.length > 0 && <span className="text-[11px] font-semibold text-emerald-700">Historial completo cargado</span>}
        </div>
      </div>
    </div>
  );
}
