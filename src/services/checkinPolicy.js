/**
 * Reglas de negocio para calcular cupos, entradas, salidas y reingresos.
 * Este módulo no accede a Firebase ni al navegador: recibe datos y devuelve
 * resultados deterministas para que la interfaz y las pruebas compartan la
 * misma política.
 */

/** Capacidad usada cuando un estudiante no tiene un cupo válido configurado. */
export const DEFAULT_CAPACITY = 5;

/** Puertas que todo evento debe conservar además de las configuradas. */
export const REQUIRED_DOORS = ['Puerta 1', 'Puerta 2'];

/**
 * Convierte un valor de capacidad a un entero no negativo.
 * @param {unknown} value Valor recibido desde un formulario o Firestore.
 * @param {number} fallback Valor usado cuando el dato no es numérico.
 * @returns {number} Capacidad normalizada.
 */
export function normalizeCapacityValue(value, fallback = DEFAULT_CAPACITY) {
  if (value == null || value === '') return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(0, Math.trunc(parsed)) : fallback;
}

/**
 * Obtiene el estado calculado de capacidad de un estudiante o familia.
 * @param {object} student Registro del estudiante con sus contadores actuales.
 * @returns {{maxCapacity: number, enteredCount: number, insideCount: number, outsideCount: number, remaining: number, isFull: boolean, hasExtraGuest: boolean, canAddExtra: boolean, isRetired: boolean, isDisabled: boolean, isAccessBlocked: boolean}}
 * Estado listo para mostrar o usar en una decisión de acceso.
 */
export function getCapacityState(student = {}) {
  const maxCapacity = normalizeCapacityValue(student.familyMaxCapacity ?? student.maxCapacity);
  const parsedEntered = Number(student.familyEnteredCount ?? student.enteredCount);
  const enteredCount = Number.isFinite(parsedEntered) ? Math.max(0, parsedEntered) : 0;
  const parsedInside = Number(student.familyInsideCount ?? student.insideCount);
  const insideCount = Number.isFinite(parsedInside) ? Math.max(0, Math.min(enteredCount, parsedInside)) : enteredCount;
  const hasExtraGuest = Boolean(student.familyExtraGuest ?? student.extraGuest) || enteredCount > maxCapacity;
  const isRetired = student.status === 'RETIRADO'
    || String(student.course || '').trim().toLowerCase() === 'retirado';
  const isDisabled = student.disabled === true;
  const isAccessBlocked = isRetired || isDisabled;
  const remaining = isAccessBlocked ? 0 : Math.max(0, maxCapacity - enteredCount);
  const isFull = remaining === 0;

  return {
    maxCapacity,
    enteredCount,
    insideCount,
    outsideCount: Math.max(0, enteredCount - insideCount),
    remaining,
    isFull,
    hasExtraGuest,
    canAddExtra: isFull
      && maxCapacity > 0
      && enteredCount === maxCapacity
      && !hasExtraGuest
      && !isAccessBlocked,
    isRetired,
    isDisabled,
    isAccessBlocked
  };
}

/**
 * Calcula una operación de entrada, salida o reingreso sin persistirla.
 * @param {object} options Datos del estudiante, cantidad, puerta y movimiento.
 * @returns {object} Cambios de contadores y metadatos de la operación.
 * @throws {Error} Si la operación supera el cupo o viola la política de acceso.
 */
export function createMovementPlan({ student, count, movementType = 'ENTRY', doorName, timestampIso, extraPerson = null }) {
  if (movementType === 'EXIT') {
    if (!Number.isInteger(count) || count < 1) throw new Error('La cantidad debe ser un número entero mayor que cero.');
    const capacity = getCapacityState(student);
    if (count > capacity.insideCount) throw new Error(`Solo hay ${capacity.insideCount} persona(s) dentro para registrar salida.`);
    return {
      newEntered: capacity.enteredCount,
      newInside: capacity.insideCount - count,
      newStatus: capacity.enteredCount >= capacity.maxCapacity ? 'COMPLETO' : (capacity.enteredCount ? 'PARCIAL' : 'PENDIENTE'),
      remaining: capacity.remaining,
      isExtra: false,
      extraGuest: null,
      movementType: 'EXIT',
      newAdmissions: 0,
      reentries: 0
    };
  }

  const capacity = getCapacityState(student);
  const reentries = Math.min(count, capacity.outsideCount);
  const newAdmissions = count - reentries;
  if (!extraPerson && newAdmissions === 0) {
    return {
      newEntered: capacity.enteredCount,
      newInside: capacity.insideCount + count,
      newStatus: capacity.enteredCount >= capacity.maxCapacity ? 'COMPLETO' : 'PARCIAL',
      remaining: capacity.remaining,
      isExtra: false,
      extraGuest: null,
      movementType: 'REENTRY',
      newAdmissions: 0,
      reentries
    };
  }
  const plan = createCheckInPlan({ student: { ...student, familyEnteredCount: capacity.enteredCount }, count: newAdmissions, doorName, timestampIso, extraPerson });
  return { ...plan, newInside: capacity.insideCount + count, movementType: reentries ? 'REENTRY' : 'ENTRY', newAdmissions, reentries };
}

/**
 * Conserva los accesos configurados y elimina duplicados sin restaurar los eliminados.
 * @param {object} eventData Evento que se está normalizando.
 * @param {object} fallbackEvent Evento alternativo si no hay datos válidos.
 * @returns {object} Evento con la lista de puertas completa.
 */
export function ensureRequiredDoors(eventData, fallbackEvent = {}) {
  const baseEvent = eventData && typeof eventData === 'object'
    ? eventData
    : fallbackEvent;
  const currentDoors = Array.isArray(baseEvent.doors)
    ? baseEvent.doors.map((door) => String(door).trim()).filter(Boolean)
    : [];

  return {
    ...baseEvent,
    doors: Array.from(new Set(currentDoors.length ? currentDoors : (fallbackEvent.doors || REQUIRED_DOORS)))
  };
}

/**
 * Limpia los campos de una persona extraordinaria antes de validarlos.
 * @param {object|null} extraPerson Datos introducidos por el operador.
 * @returns {{name: string, relationship: string}|null} Datos normalizados.
 */
export function normalizeExtraPerson(extraPerson) {
  if (!extraPerson) return null;

  return {
    name: String(extraPerson.name || '').trim(),
    relationship: String(extraPerson.relationship || '').trim()
  };
}

/**
 * Reinicia la asistencia sin perder la identidad ni la configuración del alumno.
 * @param {object} student Registro actual del estudiante.
 * @returns {object} Registro con contadores de asistencia reiniciados.
 */
export function resetStudentAttendance(student = {}) {
  const { lastEntryAt, lastMovementAt, extraGuest, insideCount, ...studentWithoutAttendance } = student;
  const capacity = getCapacityState(student);

  return {
    ...studentWithoutAttendance,
    enteredCount: 0,
    status: capacity.maxCapacity > 0 ? 'PENDIENTE' : student.status
  };
}

/**
 * Crea el plan de una nueva admisión o de un cupo extraordinario.
 * @param {object} options Estudiante, cantidad, puerta, fecha y persona extra.
 * @returns {object} Resultado de la admisión que todavía no se ha guardado.
 * @throws {Error} Si la cantidad, el estado del estudiante o el cupo son inválidos.
 */
export function createCheckInPlan({
  student,
  count,
  doorName,
  timestampIso,
  extraPerson = null
}) {
  if (!Number.isInteger(count) || count < 1) {
    throw new Error('La cantidad de personas debe ser un número entero mayor que cero.');
  }

  const capacity = getCapacityState(student);
  const normalizedExtraPerson = normalizeExtraPerson(extraPerson);

  if (capacity.isDisabled) {
    throw new Error('Este estudiante está deshabilitado para el evento.');
  }
  if (capacity.isRetired) {
    throw new Error('Este estudiante no está habilitado para el evento.');
  }

  if (normalizedExtraPerson) {
    if (count !== 1) {
      throw new Error('El cupo extraordinario solo permite registrar a una persona.');
    }
    if (normalizedExtraPerson.name.length < 2 || normalizedExtraPerson.name.length > 80) {
      throw new Error('Ingresa el nombre completo de la persona adicional.');
    }
    if (
      normalizedExtraPerson.relationship.length < 2
      || normalizedExtraPerson.relationship.length > 40
    ) {
      throw new Error('Selecciona o escribe el parentesco con el alumno.');
    }
    if (!capacity.canAddExtra) {
      if (capacity.isAccessBlocked || capacity.maxCapacity === 0) {
        throw new Error('Este alumno no está habilitado para un cupo extraordinario.');
      }
      throw new Error('El cupo extraordinario solo puede usarse una vez, después de completar el cupo normal.');
    }

    const extraGuest = {
      ...normalizedExtraPerson,
      addedAt: timestampIso,
      doorName: doorName || 'Acceso Principal'
    };

    return {
      newEntered: capacity.maxCapacity + 1,
      newStatus: 'CUPO_EXTRA',
      remaining: 0,
      isExtra: true,
      extraGuest
    };
  }

  if (capacity.remaining <= 0) {
    throw new Error('El estudiante ya completó el cupo máximo de personas.');
  }
  if (count > capacity.remaining) {
    throw new Error(`Solo quedan ${capacity.remaining} cupo(s) disponible(s).`);
  }

  const newEntered = capacity.enteredCount + count;
  return {
    newEntered,
    newStatus: newEntered >= capacity.maxCapacity ? 'COMPLETO' : 'PARCIAL',
    remaining: capacity.maxCapacity - newEntered,
    isExtra: false,
    extraGuest: null
  };
}
