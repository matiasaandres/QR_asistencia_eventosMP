/**
 * Administración de nómina: importación, cupos, familias, estados y QR.
 */

import React, { useState } from 'react';
import { 
  Users, 
  UserPlus, 
  Upload, 
  Printer, 
  Search, 
  QrCode, 
  Trash2, 
  Edit3, 
  FileSpreadsheet,
  AlertCircle,
  Plus,
  CheckCircle2,
  SlidersHorizontal,
  UserCheck,
  UserX,
  X
} from 'lucide-react';
import { getCapacityState, normalizeCapacityValue } from '../services/checkinPolicy';
import { createStudentCodeGenerator } from '../services/studentCodes';
import { createFamilyCodeGenerator } from '../services/familyPolicy';
import { readSpreadsheet, SPREADSHEET_LIMITS } from '../services/spreadsheet';
import { getCourseOptions, NEW_COURSE_VALUE, resolveCourseName } from '../services/coursePolicy';
import GuardianRequestsPanel from './GuardianRequestsPanel.jsx';

const BULK_IMPORT_TEMPLATE_PATH = '/Plantilla_Carga_Masiva_MundoPalabra.xlsx';
const NEW_FAMILY_VALUE = '__NEW_FAMILY__';

const ROSTER_STATUS = {
  RETIRED: { label: 'RETIRADO', className: 'bg-slate-200 text-slate-700' },
  DISABLED: { label: 'DESHABILITADO', className: 'bg-slate-700 text-white' },
  EXTRA: { label: 'CUPO EXTRA', className: 'bg-violet-100 text-violet-800' },
  FULL: { label: 'COMPLETO', className: 'bg-rose-100 text-rose-800' },
  PARTIAL: { label: 'PARCIAL', className: 'bg-amber-100 text-amber-800' },
  PENDING: { label: 'PENDIENTE', className: 'bg-slate-100 text-slate-600' }
};

/** Obtiene la etiqueta de estado para un cupo.
 * @param {object} capacity Estado de capacidad.
 * @returns {string} Etiqueta de estado.
 */
const getRosterStatus = (capacity) => {
  if (capacity.isRetired) return 'RETIRED';
  if (capacity.isDisabled) return 'DISABLED';
  if (capacity.hasExtraGuest) return 'EXTRA';
  if (capacity.isFull) return 'FULL';
  if (capacity.enteredCount > 0) return 'PARTIAL';
  return 'PENDING';
};

/** Renderiza la nómina y sus acciones de edición.
 * @param {object} props Estudiantes, familias y callbacks de persistencia.
 * @returns {JSX.Element} Gestor de estudiantes.
 */
export default function StudentsManager({
  organizationId,
  students, 
  onSaveStudents,
  onSetStudentDisabled,
  onResetStudentAttendance,
  onSaveCapacities,
  onSaveFamily,
  onDeleteStudents,
  onOpenCardPrinter, 
  onIssueGuardianCode,
  onSelectStudent 
}) {
  const [searchTerm, setSearchTerm] = useState('');
  const [showAddModal, setShowAddModal] = useState(false);
  const [newStudent, setNewStudent] = useState({
    name: '',
    course: '',
    familySelection: '',
    maxCapacity: 4
  });
  const [customCourse, setCustomCourse] = useState('');
  const [importStatus, setImportStatus] = useState(null);
  const [bulkCapacity, setBulkCapacity] = useState(4);
  const [editingStudent, setEditingStudent] = useState(null);
  const [studentCapacity, setStudentCapacity] = useState(4);
  const [studentFamilySelection, setStudentFamilySelection] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [courseToDelete, setCourseToDelete] = useState('');
  const [courseFilter, setCourseFilter] = useState('ALL');
  const [capacityFilter, setCapacityFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [guardianLink, setGuardianLink] = useState(null);
  const [guardianBusyId, setGuardianBusyId] = useState('');

  const createGuardianLink = async (student) => {
    setGuardianBusyId(student.id);
    try {
      const issued = await onIssueGuardianCode(student.id);
      setGuardianLink({ studentName: student.name, url: `${window.location.origin}/guardian#code=${encodeURIComponent(issued.code)}`, expiresAt: issued.expiresAt });
    } catch (error) {
      alert(`No fue posible generar el enlace: ${error.message}`);
    } finally {
      setGuardianBusyId('');
    }
  };

  const familyOptions = [...new Set(students.map((student) => student.familyId).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, 'es', { numeric: true }))
    .map((familyId) => ({
      id: familyId,
      members: students
        .filter((student) => student.familyId === familyId)
        .map((student) => student.name)
        .sort((a, b) => a.localeCompare(b, 'es'))
    }));

  /** Obtiene la etiqueta visible de una familia.
   * @param {string} familyId Identificador de la familia.
   * @returns {string} Etiqueta de integrantes o cupo individual.
   */
  const familyLabel = (familyId) => {
    const family = familyOptions.find((option) => option.id === familyId);
    return family ? family.members.join(' / ') : 'Cupo individual';
  };

  /** Muestra temporalmente un mensaje de estado.
   * @param {string} message Mensaje que se mostrará.
   * @returns {void}
   */
  const showStatus = (message) => {
    setImportStatus(message);
    setTimeout(() => setImportStatus(null), 4000);
  };

  /** Persiste cambios de estudiantes y comunica el resultado.
   * @param {Array<object>} updatedStudents Estudiantes actualizados.
   * @param {string} successMessage Mensaje de éxito.
   * @param {Function} save Función de persistencia.
   * @returns {Promise<boolean>} Indica si el guardado tuvo éxito.
   */
  const persistStudents = async (updatedStudents, successMessage, save = onSaveStudents) => {
    setIsSaving(true);
    try {
      await save(updatedStudents);
      showStatus(successMessage);
      return true;
    } catch (error) {
      console.error(error);
      alert(`No fue posible guardar el cambio: ${error.message}`);
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  /** Actualiza el cupo de los estudiantes editables.
   * @returns {Promise<void>}
   */
  const handleBulkCapacity = async () => {
    const nextCapacity = normalizeCapacityValue(bulkCapacity, -1);
    const editableStudents = students.filter((student) => !getCapacityState(student).isRetired);
    const aboveNewCapacity = editableStudents.filter((student) => getCapacityState(student).enteredCount > nextCapacity).length;

    if (nextCapacity < 1 || nextCapacity > 50) {
      alert('La cantidad de cupos debe estar entre 1 y 50.');
      return;
    }
    if (!window.confirm(`¿Cambiar el cupo a ${nextCapacity} para ${editableStudents.length} estudiantes? Se conservarán todos los ingresos registrados. ${aboveNewCapacity} alumnos ya superan el nuevo cupo y quedarán sin saldo para nuevos ingresos.`)) return;

    await persistStudents(
      editableStudents.map((student) => ({ id: student.id, maxCapacity: nextCapacity })),
      `Cupo actualizado a ${nextCapacity} para ${editableStudents.length} estudiantes. Se conservaron los ingresos registrados.`,
      onSaveCapacities
    );
  };

  /** Abre el editor de familia y cupo de un estudiante.
   * @param {object} student Estudiante que se editará.
   * @returns {void}
   */
  const openCapacityEditor = (student) => {
    setEditingStudent(student);
    setStudentCapacity(getCapacityState(student).maxCapacity);
    setStudentFamilySelection(student.familyId || '');
  };

  /** Guarda la familia y el cupo del estudiante editado.
   * @param {SubmitEvent} event Evento de envío del formulario.
   * @returns {Promise<void>}
   */
  const handleStudentCapacity = async (event) => {
    event.preventDefault();
    if (!editingStudent) return;
    const nextCapacity = normalizeCapacityValue(studentCapacity, -1);

    if (nextCapacity < 1 || nextCapacity > 50) {
      alert('El cupo debe estar entre 1 y 50.');
      return;
    }

    setIsSaving(true);
    try {
      await onSaveFamily(editingStudent.id, studentFamilySelection);
      await onSaveCapacities([{ id: editingStudent.id, maxCapacity: nextCapacity }]);
      showStatus(`Familia y cupo de ${editingStudent.name} actualizados.`);
      setEditingStudent(null);
    } catch (error) {
      console.error(error);
      alert(`No fue posible guardar el cambio: ${error.message}`);
    } finally {
      setIsSaving(false);
    }
  };

  const handleResetAttendance = async () => {
    const student = editingStudent;
    const scope = student.familyId
      ? 'la familia de ' + student.name + ' (todos sus integrantes comparten el cupo)'
      : student.name;
    if (!window.confirm(`¿Reiniciar los ingresos de ${scope}? Se eliminarán sus movimientos en este evento. El cupo máximo se conserva.`)) return;
    setIsSaving(true);
    try {
      await onResetStudentAttendance(student.id, student.familyId);
      setEditingStudent(null);
      showStatus('Los ingresos quedaron en cero.');
    } catch (error) {
      console.error(error);
      alert(`No fue posible reiniciar los ingresos: ${error.message}`);
    } finally {
      setIsSaving(false);
    }
  };

  /** Alterna la habilitación de un estudiante.
   * @param {object} student Estudiante que cambiará de estado.
   * @returns {Promise<void>}
   */
  const handleToggleStudent = async (student) => {
    const willDisable = student.disabled !== true;
    if (willDisable && !window.confirm(`¿Deshabilitar a ${student.name}? Su QR dejará de permitir ingresos.`)) return;

    setIsSaving(true);
    try {
      await onSetStudentDisabled(student.id, willDisable);
      showStatus(willDisable ? `${student.name} fue deshabilitado.` : `${student.name} fue reactivado.`);
    } catch (error) {
      console.error(error);
      alert(`No fue posible cambiar el estado del alumno: ${error.message}`);
    } finally {
      setIsSaving(false);
    }
  };

  /** Elimina estudiantes de la nómina y comunica el resultado.
   * @param {Array<object>} studentsToDelete Estudiantes que se eliminarán.
   * @param {string} successMessage Mensaje de éxito.
   * @returns {Promise<boolean>} Indica si la eliminación tuvo éxito.
   */
  const deleteRosterStudents = async (studentsToDelete, successMessage) => {
    setIsSaving(true);
    try {
      await onDeleteStudents(studentsToDelete.map((student) => student.id));
      showStatus(successMessage);
      return true;
    } catch (error) {
      console.error(error);
      alert(`No fue posible eliminar: ${error.message}`);
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  /** Confirma y elimina un estudiante de la nómina.
   * @param {object} student Estudiante que se eliminará.
   * @returns {Promise<void>}
   */
  const handleDeleteStudent = async (student) => {
    const entered = getCapacityState(student).enteredCount;
    const historyMessage = entered > 0
      ? ` Tiene ${entered} ingreso${entered === 1 ? '' : 's'} registrado${entered === 1 ? '' : 's'}; la bitácora histórica se conservará.`
      : '';
    if (!window.confirm(`¿Eliminar de la nómina a ${student.name} de ${student.course}? Su QR dejará de estar disponible.${historyMessage}`)) return;

    await deleteRosterStudents([student], `${student.name} fue eliminado de la nómina.`);
  };

  const courses = getCourseOptions(students);

  /** Elimina todos los estudiantes del curso seleccionado.
   * @returns {Promise<void>}
   */
  const handleDeleteCourse = async () => {
    const courseStudents = students.filter((student) => student.course === courseToDelete);
    if (!courseStudents.length) {
      alert('Selecciona un curso con estudiantes.');
      return;
    }

    const registeredEntries = courseStudents.reduce(
      (total, student) => total + getCapacityState(student).enteredCount,
      0
    );
    const historyMessage = registeredEntries > 0
      ? ` La bitácora conservará ${registeredEntries} ingreso${registeredEntries === 1 ? '' : 's'} histórico${registeredEntries === 1 ? '' : 's'}.`
      : '';
    if (!window.confirm(`¿Eliminar de la nómina el curso ${courseToDelete} y sus ${courseStudents.length} estudiante${courseStudents.length === 1 ? '' : 's'}?${historyMessage}`)) return;

    const deleted = await deleteRosterStudents(
      courseStudents,
      `El curso ${courseToDelete} y sus ${courseStudents.length} estudiantes fueron eliminados.`
    );
    if (deleted) setCourseToDelete('');
  };

  const filteredStudents = students.filter((student) => {
    const term = searchTerm.trim().toLocaleLowerCase('es');
    const matchesSearch = !term || [student.name, student.course, student.id, student.familyId]
      .some((value) => String(value || '').toLocaleLowerCase('es').includes(term));
    const matchesCourse = courseFilter === 'ALL' || student.course === courseFilter;
    const capacity = getCapacityState(student);
    const rosterStatus = getRosterStatus(capacity);
    const matchesCapacity = capacityFilter === 'ALL'
      || (capacityFilter === 'EMPTY' && capacity.enteredCount === 0)
      || (capacityFilter === 'ENTERED' && capacity.enteredCount > 0)
      || (capacityFilter === 'AVAILABLE' && !capacity.isAccessBlocked && capacity.remaining > 0)
      || (capacityFilter === 'FULL' && capacity.maxCapacity > 0 && capacity.enteredCount >= capacity.maxCapacity && !capacity.hasExtraGuest)
      || (capacityFilter === 'EXTRA' && capacity.hasExtraGuest);
    const matchesStatus = statusFilter === 'ALL' || rosterStatus === statusFilter;

    return matchesSearch && matchesCourse && matchesCapacity && matchesStatus;
  });

  const hasActiveFilters = Boolean(searchTerm.trim())
    || courseFilter !== 'ALL'
    || capacityFilter !== 'ALL'
    || statusFilter !== 'ALL';

  /** Restablece todos los filtros de la nómina.
   * @returns {void}
   */
  const clearFilters = () => {
    setSearchTerm('');
    setCourseFilter('ALL');
    setCapacityFilter('ALL');
    setStatusFilter('ALL');
  };

  /** Valida y agrega un estudiante a la nómina.
   * @param {SubmitEvent} e Evento de envío del formulario.
   * @returns {Promise<void>}
   */
  const handleAddStudent = async (e) => {
    e.preventDefault();
    const selectedCourse = newStudent.course === NEW_COURSE_VALUE
      ? resolveCourseName(customCourse, courses)
      : resolveCourseName(newStudent.course, courses);
    if (!newStudent.name.trim() || !selectedCourse) return;

    // Use a time-based suffix so a newly created student cannot reuse the
    // document ID of a soft-deleted record that is hidden from this roster.
    const nextId = `MP-${new Date().getFullYear()}-${Date.now().toString(36).toUpperCase()}`;
    const studentObj = {
      id: nextId,
      name: newStudent.name.trim(),
      course: selectedCourse,
      maxCapacity: Math.max(1, normalizeCapacityValue(newStudent.maxCapacity)),
      enteredCount: 0,
      status: 'PENDIENTE'
    };

    const nextStudents = [...students, studentObj];
    setIsSaving(true);
    try {
      await onSaveStudents(nextStudents);
      if (newStudent.familySelection) {
        await onSaveFamily(studentObj.id, newStudent.familySelection, nextStudents);
      }
      setNewStudent({ name: '', course: '', familySelection: '', maxCapacity: 4 });
      setCustomCourse('');
      setShowAddModal(false);
      showStatus(`${studentObj.name} fue incorporado a la nómina.`);
    } catch (error) {
      alert(`No fue posible agregar el estudiante: ${error.message}`);
    } finally {
      setIsSaving(false);
    }
  };

  /** Importa estudiantes desde una planilla seleccionada.
   * @param {Event} e Evento del selector de archivos.
   * @returns {Promise<void>}
   */
  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsSaving(true);
    try {
        const sheets = await readSpreadsheet(file);
        const importRows = Object.values(sheets)[0] || [];

        if (importRows.length === 0) {
          alert("El archivo no contiene estudiantes para importar. Completa al menos una fila.");
          return;
        }

        const generateStudentCode = createStudentCodeGenerator(students);
        const generateFamilyCode = createFamilyCodeGenerator(students);
        const importedFamilies = new Map();
        const knownCourses = [...courses];
        const newEntries = importRows.map((row, idx) => {
          const name = row['Nombre'] || row['Estudiante'] || row['Alumno'] || row['Nombre Estudiante'] || `Estudiante ${idx + 1}`;
          const course = resolveCourseName(row['Curso'] || row['Nivel'] || 'General', knownCourses);
          if (course && !knownCourses.includes(course)) knownCourses.push(course);
          const rawCapacity = row['Capacidad'] ?? row['Cupos'] ?? row['Maximo'];
          const familyId = row['Familia'] ?? row['Código Familia'] ?? row['Codigo Familia'] ?? '';
          const maxCap = normalizeCapacityValue(rawCapacity, 4);
          const familyGroup = String(familyId).trim().toLocaleUpperCase('es');
          if (familyGroup && !importedFamilies.has(familyGroup)) {
            importedFamilies.set(familyGroup, generateFamilyCode());
          }

          return {
            id: generateStudentCode(),
            name: String(name),
            course,
            ...(familyGroup ? { familyId: importedFamilies.get(familyGroup) } : {}),
            maxCapacity: maxCap,
            enteredCount: 0,
            status: maxCap === 0 ? 'RETIRADO' : 'PENDIENTE'
          };
        });

        // Merge keeping existing records if they have enteredCount
        const existingMap = new Map(students.map((s) => [s.id, s]));
        newEntries.forEach((entry) => {
          if (!existingMap.has(entry.id)) {
            existingMap.set(entry.id, entry);
          }
        });

        const updatedList = Array.from(existingMap.values());
        await onSaveStudents(updatedList);
        setImportStatus(`¡Se importaron con éxito ${newEntries.length} estudiantes desde el archivo!`);
        setTimeout(() => setImportStatus(null), 4000);
    } catch (err) {
      console.error(err);
      alert("Error al leer el archivo Excel/CSV: " + err.message);
    } finally {
      setIsSaving(false);
    }
    e.target.value = '';
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Top Banner and Actions */}
      <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 flex items-center gap-2">
            <Users className="w-6 h-6 text-sky-600" />
            Nómina de Estudiantes y Credenciales
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Administra los alumnos autorizados, descarga la plantilla e importa la nómina completada
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Downloadable bulk import template */}
          <a
            href={BULK_IMPORT_TEMPLATE_PATH}
            download="Plantilla_Carga_Masiva_MundoPalabra.xlsx"
            className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-bold rounded-xl transition-colors"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
            <span>Descargar plantilla Excel</span>
          </a>

          {/* File Upload (Excel/CSV) */}
          <label className="flex items-center gap-1.5 px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl cursor-pointer transition-colors">
            <Upload className="w-4 h-4 text-slate-500" />
            <span>Importar Excel / CSV</span>
            <input
              type="file"
              accept=".xlsx,.csv"
              onChange={handleFileUpload}
              className="hidden"
            />
          </label>
          <span className="text-[10px] font-semibold text-slate-500">
            Máx. {Math.round(SPREADSHEET_LIMITS.maxBytes / 1024 / 1024)} MB · {SPREADSHEET_LIMITS.maxRows.toLocaleString('es-CL')} filas
          </span>

          {/* Add Student Button */}
          <button
            onClick={() => setShowAddModal(true)}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-xl transition-colors shadow-sm"
          >
            <UserPlus className="w-4 h-4" />
            <span>Nuevo Estudiante</span>
          </button>

          {/* Print All Cards */}
          <button
            onClick={() => onOpenCardPrinter(null)}
            className="flex items-center gap-1.5 px-4 py-2 bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold rounded-xl shadow-md shadow-sky-600/30 transition-all active:scale-95"
          >
            <Printer className="w-4 h-4" />
            <span>Imprimir Tarjetas QR</span>
          </button>
        </div>
      </div>

      {/* Success Notification */}
      {importStatus && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl flex items-center gap-2 text-xs font-bold animate-in fade-in duration-200">
          <CheckCircle2 className="w-5 h-5 text-emerald-600" />
          <span>{importStatus}</span>
        </div>
      )}
      {guardianLink && <div role="status" className="rounded-2xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-950"><p className="font-extrabold">Enlace de un solo uso para {guardianLink.studentName}</p><p className="mt-1 text-xs">Vence el {new Date(guardianLink.expiresAt).toLocaleString('es-CL')}. Entrégalo directamente al apoderado por un canal seguro. Una vez abierto no podrá reutilizarse.</p><input readOnly aria-label="Enlace de recuperación" value={guardianLink.url} onFocus={(event) => event.target.select()} className="mt-3 w-full rounded-lg border border-sky-200 bg-white px-3 py-2 text-xs" /><div className="mt-2 flex gap-2"><button type="button" onClick={() => navigator.clipboard.writeText(guardianLink.url)} className="min-h-11 rounded-lg bg-sky-700 px-3 py-2 font-bold text-white">Copiar enlace</button><button type="button" onClick={() => setGuardianLink(null)} className="min-h-11 rounded-lg px-3 py-2 font-bold text-sky-900">Cerrar</button></div></div>}
      {onIssueGuardianCode && <GuardianRequestsPanel organizationId={organizationId} />}

      {/* Global capacity administration */}
      <div className="rounded-2xl border border-indigo-200 bg-indigo-50 p-4 shadow-sm">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-indigo-950">
              <SlidersHorizontal className="h-4 w-4" />
              Cambiar cupos de todos los estudiantes
            </h2>
            <p className="mt-1 text-xs text-indigo-700">
              Se aplica a estudiantes activos y deshabilitados; no modifica a quienes figuran como retirados.
            </p>
          </div>
          <div className="flex items-end gap-2">
            <div>
              <label htmlFor="bulk-capacity" className="mb-1 block text-xs font-bold text-indigo-900">Cupos por alumno</label>
              <input
                id="bulk-capacity"
                type="number"
                min="1"
                max="50"
                value={bulkCapacity}
                onChange={(event) => setBulkCapacity(event.target.value)}
                className="w-28 rounded-xl border border-indigo-200 bg-white px-3 py-2 text-sm font-bold outline-none focus:ring-2 focus:ring-indigo-300"
              />
            </div>
            <button
              type="button"
              disabled={isSaving}
              onClick={handleBulkCapacity}
              className="rounded-xl bg-indigo-700 px-4 py-2 text-xs font-extrabold text-white transition hover:bg-indigo-600 disabled:cursor-wait disabled:opacity-60"
            >
              {isSaving ? 'Guardando…' : 'Aplicar a todos'}
            </button>
          </div>
        </div>
      </div>

      {/* Course deletion */}
      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 shadow-sm">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-rose-950">
              <Trash2 className="h-4 w-4" />
              Eliminar un curso completo
            </h2>
            <p className="mt-1 text-xs text-rose-700">
              Elimina a todos sus estudiantes y credenciales QR. La bitácora de ingresos se conserva.
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <div>
              <label htmlFor="course-to-delete" className="mb-1 block text-xs font-bold text-rose-900">Curso</label>
              <select
                id="course-to-delete"
                value={courseToDelete}
                onChange={(event) => setCourseToDelete(event.target.value)}
                className="min-w-48 rounded-xl border border-rose-200 bg-white px-3 py-2 text-sm font-bold outline-none focus:ring-2 focus:ring-rose-300"
              >
                <option value="">Seleccionar curso…</option>
                {courses.map((course) => (
                  <option key={course} value={course}>
                    {course} ({students.filter((student) => student.course === course).length})
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              disabled={!courseToDelete || isSaving}
              onClick={handleDeleteCourse}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-700 px-4 py-2 text-xs font-extrabold text-white transition hover:bg-rose-600 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4" />
              Eliminar curso
            </button>
          </div>
        </div>
      </div>

      {/* Roster filters */}
      <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-200 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-50 text-sky-700">
              <SlidersHorizontal className="h-4 w-4" />
            </span>
            <div>
              <p className="text-xs font-extrabold text-slate-900">Filtros de estudiantes y credenciales</p>
              <p className="text-[11px] text-slate-500">Combina los criterios para encontrar la nómina que necesitas.</p>
            </div>
          </div>
          <p className="text-[11px] font-bold text-slate-500">
            Mostrando <span className="text-sky-700">{filteredStudents.length}</span> de {students.length}
          </p>
        </div>

        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-[minmax(240px,2fr)_minmax(150px,1fr)_minmax(180px,1fr)_minmax(150px,1fr)_auto] xl:items-end">
          <label className="block text-[11px] font-bold text-slate-600" htmlFor="student-search">
            Buscar estudiante
            <div className="relative mt-1.5">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                id="student-search"
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Nombre, curso o código..."
                className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-sky-500 focus:bg-white"
              />
            </div>
          </label>

          <label className="block text-[11px] font-bold text-slate-600" htmlFor="student-course-filter">
            Curso
            <select
              id="student-course-filter"
              value={courseFilter}
              onChange={(event) => setCourseFilter(event.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-sky-500"
            >
              <option value="ALL">Todos los cursos</option>
              {courses.map((course) => <option key={course} value={course}>{course}</option>)}
            </select>
          </label>

          <label className="block text-[11px] font-bold text-slate-600" htmlFor="student-capacity-filter">
            Ingresados / Cupo
            <select
              id="student-capacity-filter"
              value={capacityFilter}
              onChange={(event) => setCapacityFilter(event.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-sky-500"
            >
              <option value="ALL">Todos los cupos</option>
              <option value="EMPTY">Sin ingresos</option>
              <option value="ENTERED">Con ingresos</option>
              <option value="AVAILABLE">Con cupo disponible</option>
              <option value="FULL">Cupo completo</option>
              <option value="EXTRA">Cupo extraordinario</option>
            </select>
          </label>

          <label className="block text-[11px] font-bold text-slate-600" htmlFor="student-status-filter">
            Estado
            <select
              id="student-status-filter"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-sky-500"
            >
              <option value="ALL">Todos los estados</option>
              <option value="PENDING">Pendiente</option>
              <option value="PARTIAL">Parcial</option>
              <option value="FULL">Completo</option>
              <option value="EXTRA">Cupo extra</option>
              <option value="DISABLED">Deshabilitado</option>
              <option value="RETIRED">Retirado</option>
            </select>
          </label>

          <button
            type="button"
            onClick={clearFilters}
            disabled={!hasActiveFilters}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-bold text-slate-600 transition hover:border-sky-300 hover:bg-sky-50 hover:text-sky-700 disabled:cursor-not-allowed disabled:opacity-40 md:col-span-2 xl:col-span-1"
          >
            <X className="h-4 w-4" />
            Limpiar
          </button>
        </div>
      </div>

      {/* Students Table */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase tracking-wider">
              <tr>
                <th className="py-3 px-4">Código</th>
                <th className="py-3 px-4">Estudiante</th>
                <th className="py-3 px-4">Curso</th>
                <th className="py-3 px-4">Familia</th>
                <th className="py-3 px-4 text-center">Ingresados / Cupo</th>
                <th className="py-3 px-4 text-center">Estado</th>
                <th className="py-3 px-4 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredStudents.length === 0 ? (
                <tr>
                  <td colSpan="7" className="py-8 text-center text-slate-400">
                    No se encontraron estudiantes.
                  </td>
                </tr>
              ) : (
                filteredStudents.map((s) => {
                  const capacity = getCapacityState(s);
                  const maxCap = capacity.maxCapacity;
                  const entered = capacity.enteredCount;
                  const isDisabled = capacity.isDisabled;
                  const rosterStatus = ROSTER_STATUS[getRosterStatus(capacity)];

                  return (
                    <tr key={s.id} className={`transition-colors ${isDisabled ? 'bg-slate-100/80 opacity-75' : 'hover:bg-slate-50/70'}`}>
                      <td className="py-3 px-4 font-mono font-bold text-slate-700">
                        {s.id}
                      </td>
                      <td className="py-3 px-4 font-bold text-slate-900">
                        {s.name}
                      </td>
                      <td className="py-3 px-4">
                        <span className="bg-sky-50 text-sky-800 border border-sky-200 font-semibold px-2 py-0.5 rounded-md">
                          {s.course}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] font-bold text-violet-700">
                        {s.familyId ? familyLabel(s.familyId) : 'Individual'}
                      </td>
                      <td className="py-3 px-4 text-center font-semibold text-slate-700">
                        {entered} de {maxCap}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${rosterStatus.className}`}>
                          {rosterStatus.label}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                        <button
                          onClick={() => openCapacityEditor(s)}
                          disabled={capacity.isRetired || isSaving}
                          className="px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 disabled:cursor-not-allowed disabled:opacity-40 font-bold rounded-lg transition-colors inline-flex items-center gap-1"
                          title="Modificar cupos de este estudiante"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Cupos</span>
                        </button>
                        <button
                          onClick={() => handleToggleStudent(s)}
                          disabled={capacity.isRetired || isSaving}
                          className={`px-2.5 py-1 font-bold rounded-lg transition-colors inline-flex items-center gap-1 disabled:cursor-not-allowed disabled:opacity-40 ${isDisabled ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100' : 'bg-rose-50 text-rose-700 hover:bg-rose-100'}`}
                          title={isDisabled ? 'Reactivar estudiante' : 'Deshabilitar estudiante'}
                        >
                          {isDisabled ? <UserCheck className="w-3.5 h-3.5" /> : <UserX className="w-3.5 h-3.5" />}
                          <span>{isDisabled ? 'Activar' : 'Deshabilitar'}</span>
                        </button>
                        <button
                          onClick={() => onOpenCardPrinter(s)}
                          className="px-2.5 py-1 bg-slate-100 hover:bg-sky-50 hover:text-sky-700 text-slate-600 font-bold rounded-lg transition-colors inline-flex items-center gap-1"
                          title="Ver o imprimir credencial QR"
                        >
                          <QrCode className="w-3.5 h-3.5" />
                          <span>Ver QR</span>
                        </button>
                        {onIssueGuardianCode && <button type="button" disabled={capacity.isAccessBlocked || guardianBusyId === s.id} onClick={() => createGuardianLink(s)} className="min-h-10 rounded-lg bg-sky-50 px-3 py-2 font-bold text-sky-800 disabled:opacity-40">{guardianBusyId === s.id ? 'Generando…' : 'Enlace apoderado'}</button>}
                        <button
                          onClick={() => onSelectStudent(s)}
                          disabled={capacity.isAccessBlocked}
                          className="px-2.5 py-1 bg-sky-600 hover:bg-sky-500 disabled:bg-slate-300 disabled:cursor-not-allowed text-white font-bold rounded-lg transition-colors"
                        >
                          Ingreso
                        </button>
                        <button
                          onClick={() => handleDeleteStudent(s)}
                          disabled={isSaving}
                          className="px-2.5 py-1 bg-rose-700 hover:bg-rose-600 disabled:cursor-wait disabled:opacity-50 text-white font-bold rounded-lg transition-colors inline-flex items-center gap-1"
                          title="Eliminar estudiante de la nómina"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Eliminar</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal: New Student */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <h3 className="font-extrabold text-lg text-slate-900">Agregar Estudiante</h3>
            <form onSubmit={handleAddStudent} className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Nombre Completo:</label>
                <input
                  type="text"
                  required
                  value={newStudent.name}
                  onChange={(e) => setNewStudent({ ...newStudent, name: e.target.value })}
                  placeholder="Ej: Martina Pérez Morales"
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div>
                <label htmlFor="new-student-course" className="font-bold text-slate-700 block mb-1">Curso:</label>
                <select
                  id="new-student-course"
                  required
                  value={newStudent.course}
                  onChange={(e) => {
                    setNewStudent({ ...newStudent, course: e.target.value });
                    if (e.target.value !== NEW_COURSE_VALUE) setCustomCourse('');
                  }}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500"
                >
                  <option value="">Selecciona un curso</option>
                  {courses.map((course) => <option key={course} value={course}>{course}</option>)}
                  <option value={NEW_COURSE_VALUE}>＋ Crear un curso nuevo…</option>
                </select>
                {newStudent.course === NEW_COURSE_VALUE && (
                  <div className="mt-2 rounded-xl border border-sky-200 bg-sky-50 p-3">
                    <label htmlFor="new-course-name" className="font-bold text-sky-950 block mb-1">Nombre del nuevo curso</label>
                    <input
                      id="new-course-name"
                      type="text"
                      required
                      maxLength="100"
                      value={customCourse}
                      onChange={(e) => setCustomCourse(e.target.value)}
                      placeholder="Ej: Kínder A"
                      className="w-full rounded-lg border border-sky-200 bg-white p-2.5 outline-none focus:ring-2 focus:ring-sky-500"
                    />
                    <p className="mt-1 text-[11px] text-sky-800">Se crea una vez y luego quedará disponible para seleccionar en los próximos alumnos.</p>
                  </div>
                )}
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Capacidad Máxima Autorizada (personas):</label>
                <input
                  type="number"
                  min="1"
                  max="15"
                  required
                  value={newStudent.maxCapacity}
                  onChange={(e) => setNewStudent({ ...newStudent, maxCapacity: e.target.value })}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Familia:</label>
                <select
                  value={newStudent.familySelection}
                  onChange={(e) => setNewStudent({ ...newStudent, familySelection: e.target.value })}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500"
                >
                  <option value="">Cupo individual</option>
                  <option value={NEW_FAMILY_VALUE}>Crear una nueva familia automáticamente</option>
                  {familyOptions.map((family) => (
                    <option key={family.id} value={family.id}>Unir a: {family.members.join(' / ')}</option>
                  ))}
                </select>
                <p className="mt-1 text-[11px] text-slate-500">El código interno se genera automáticamente y no puede editarse.</p>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => { setShowAddModal(false); setCustomCourse(''); }}
                  className="px-4 py-2 text-slate-600 hover:bg-slate-100 font-semibold rounded-xl"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-sky-600 hover:bg-sky-500 text-white font-bold rounded-xl shadow-md shadow-sky-600/30"
                >
                  Guardar Estudiante
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: edit individual capacity */}
      {editingStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-extrabold text-slate-900">Familia y cupos</h3>
                <p className="mt-1 text-xs font-semibold text-slate-500">{editingStudent.name}</p>
              </div>
              <button type="button" onClick={() => setEditingStudent(null)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleStudentCapacity} className="mt-5 space-y-4">
              <div>
                <label htmlFor="student-family" className="mb-1.5 block text-xs font-bold text-slate-700">Familia</label>
                <select
                  id="student-family"
                  value={studentFamilySelection}
                  onChange={(event) => setStudentFamilySelection(event.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm font-bold outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100"
                >
                  <option value="">Cupo individual</option>
                  <option value={NEW_FAMILY_VALUE}>Crear una nueva familia automáticamente</option>
                  {familyOptions.map((family) => (
                    <option key={family.id} value={family.id}>Unir a: {family.members.join(' / ')}</option>
                  ))}
                </select>
                <p className="mt-1.5 text-[11px] text-slate-500">El sistema administra el código interno; el usuario solo selecciona la familia.</p>
              </div>
              <div>
                <label htmlFor="student-capacity" className="mb-1.5 block text-xs font-bold text-slate-700">Cantidad máxima de personas</label>
                <input
                  id="student-capacity"
                  type="number"
                  min="1"
                  max="50"
                  required
                  autoFocus
                  value={studentCapacity}
                  onChange={(event) => setStudentCapacity(event.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm font-bold outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100"
                />
                <p className="mt-1.5 text-[11px] text-slate-500">
                  Ya se registraron {getCapacityState(editingStudent).enteredCount} ingresos. Si reduces el cupo por debajo de esa cantidad, se conserva el historial y no queda saldo para nuevos ingresos.
                </p>
              </div>
              <div className="flex flex-wrap justify-end gap-2">
                {getCapacityState(editingStudent).enteredCount > 0 && (
                  <button type="button" onClick={handleResetAttendance} disabled={isSaving}
                    className="mr-auto rounded-xl bg-rose-50 px-3 py-2 text-xs font-bold text-rose-800 hover:bg-rose-100 disabled:opacity-50">
                    Reiniciar ingresos
                  </button>
                )}
                <button type="button" onClick={() => setEditingStudent(null)} className="rounded-xl px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100">Cancelar</button>
                <button type="submit" disabled={isSaving} className="rounded-xl bg-sky-600 px-4 py-2 text-xs font-extrabold text-white hover:bg-sky-500 disabled:cursor-wait disabled:opacity-60">
                  {isSaving ? 'Guardando…' : 'Guardar cupos'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
