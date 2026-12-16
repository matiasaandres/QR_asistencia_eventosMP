/**
 * Persistencia de establecimientos y planos de asientos asociados a eventos.
 * Delega las reglas de normalización y asignación en seatingPolicy.js.
 */

import { collection, deleteDoc, doc, getDocFromServer, getDocsFromServer, onSnapshot, runTransaction, setDoc } from 'firebase/firestore';
import { initFirebase } from './firebase.js';
import { createEmptySeatPlan, normalizeSeatPlan, normalizeVenue, getAllSeats } from './seatingPolicy.js';

/** Construye la clave local de establecimientos.
 * @param {string} organizationId Organización.
 * @returns {string} Clave local.
 */
const venueKey = (organizationId) => `mp_venues_${organizationId}`;
/** Construye la clave local del plano de un evento.
 * @param {string} organizationId Organización.
 * @param {string} eventId Evento.
 * @returns {string} Clave local.
 */
const planKey = (organizationId, eventId) => `mp_seat_plan_${organizationId}_${eventId}`;

/** Lee un valor JSON desde almacenamiento local.
 * @param {string} key Clave local.
 * @param {unknown} fallback Valor alternativo.
 * @returns {unknown} Valor leído o alternativo.
 */
function readLocal(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

/** Escribe un valor JSON en almacenamiento local.
 * @param {string} key Clave local.
 * @param {unknown} value Valor a guardar.
 * @returns {void}
 */
function writeLocal(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

/** Suscribe los establecimientos de una organización.
 * @param {string} organizationId Organización.
 * @param {Function} onUpdate Callback de actualización.
 * @returns {Function} Función para cancelar la suscripción.
 */
export function subscribeToVenues(organizationId, onUpdate) {
  const { db, isConfigured } = initFirebase();
  if (isConfigured && db) {
    return onSnapshot(collection(db, 'organizations', organizationId, 'venues'), (snapshot) => {
      const venues = snapshot.docs.map((item) => normalizeVenue({ ...item.data(), id: item.id }));
      writeLocal(venueKey(organizationId), venues);
      onUpdate(venues, snapshot.metadata.fromCache ? 'offline' : 'cloud');
    }, () => onUpdate(readLocal(venueKey(organizationId), []), 'error'));
  }
  onUpdate(readLocal(venueKey(organizationId), []), 'local');
  return () => {};
}

/** Guarda un establecimiento normalizado.
 * @param {string} organizationId Organización.
 * @param {object} venue Establecimiento.
 * @returns {Promise<object>} Establecimiento guardado.
 */
export async function saveVenue(organizationId, venue, { previousVenue, localEventIds = [] } = {}) {
  const normalized = normalizeVenue(venue);
  const { db, isConfigured } = initFirebase();
  const seatIds = new Set(getAllSeats(normalized).map((seat) => seat.id));
  const removesSeats = previousVenue && getAllSeats(previousVenue).some((seat) => !seatIds.has(seat.id));
  const assertCompatible = (plan) => {
    if (plan?.venueId === normalized.id && Object.keys(plan.assignments || {}).some((id) => !seatIds.has(id))) {
      throw new Error('Un evento usa sillas que desaparecerían con este cambio. Libera esas reservas antes de guardar.');
    }
  };

  if (isConfigured && db) {
    const ref = doc(db, 'organizations', organizationId, 'venues', normalized.id);
    if (previousVenue) {
      const events = removesSeats ? await getDocsFromServer(collection(db, 'organizations', organizationId, 'events')) : null;
      await runTransaction(db, async (transaction) => {
        const current = await transaction.get(ref);
        if (!current.exists() || (current.data().updatedAt && current.data().updatedAt !== previousVenue.updatedAt)) {
          throw new Error('El recinto cambió mientras lo editabas. Abre el formulario nuevamente.');
        }
        if (events) {
          const plans = await Promise.all(events.docs.map((event) =>
            transaction.get(doc(event.ref, 'seatPlans', 'current'))));
          plans.forEach((plan) => assertCompatible(plan.data()));
        }
        transaction.set(ref, normalized);
      });
    } else {
      await setDoc(ref, normalized);
    }
  } else if (removesSeats) {
    localEventIds.forEach((eventId) => assertCompatible(readLocal(planKey(organizationId, eventId), null)));
  }

  const venues = readLocal(venueKey(organizationId), []);
  writeLocal(venueKey(organizationId), [...venues.filter((item) => item.id !== normalized.id), normalized]);
  return normalized;
}

/** Busca eventos cuyo plano todavía usa un recinto. La consulta remota evita borrar con datos de caché. */
export async function findVenueUsage(organizationId, venueId, localEventIds = []) {
  const { db, isConfigured } = initFirebase();
  if (isConfigured && db) {
    const events = await getDocsFromServer(collection(db, 'organizations', organizationId, 'events'));
    const plans = await Promise.all(events.docs.map(async (eventDoc) => ({
      event: eventDoc,
      plan: await getDocFromServer(doc(db, 'organizations', organizationId, 'events', eventDoc.id, 'seatPlans', 'current'))
    })));
    return plans.filter(({ plan }) => plan.data()?.venueId === venueId)
      .map(({ event }) => ({ id: event.id, name: event.data().name || event.id }));
  }
  return localEventIds.filter((eventId) => readLocal(planKey(organizationId, eventId), {})?.venueId === venueId)
    .map((eventId) => ({ id: eventId, name: eventId }));
}

/** Elimina un recinto únicamente cuando ningún evento lo referencia. */
export async function deleteVenue(organizationId, venueId, localEventIds = []) {
  const usage = await findVenueUsage(organizationId, venueId, localEventIds);
  if (usage.length) throw new Error(`El recinto sigue vinculado a: ${usage.map((item) => item.name).join(', ')}.`);
  const { db, isConfigured } = initFirebase();
  if (isConfigured && db) await deleteDoc(doc(db, 'organizations', organizationId, 'venues', venueId));
  writeLocal(venueKey(organizationId), readLocal(venueKey(organizationId), []).filter((item) => item.id !== venueId));
}

/** Suscribe el plano de asientos de un evento.
 * @param {string} organizationId Organización.
 * @param {string} eventId Evento.
 * @param {Function} onUpdate Callback de actualización.
 * @returns {Function} Función para cancelar la suscripción.
 */
export function subscribeToSeatPlan(organizationId, eventId, onUpdate) {
  const { db, isConfigured } = initFirebase();
  if (isConfigured && db) {
    return onSnapshot(doc(db, 'organizations', organizationId, 'events', eventId, 'seatPlans', 'current'), (snapshot) => {
      const plan = normalizeSeatPlan(snapshot.exists() ? snapshot.data() : createEmptySeatPlan(eventId), eventId);
      writeLocal(planKey(organizationId, eventId), plan);
      onUpdate(plan, snapshot.metadata.fromCache ? 'offline' : 'cloud');
    }, () => onUpdate(normalizeSeatPlan(readLocal(planKey(organizationId, eventId), {}), eventId), 'error'));
  }
  onUpdate(normalizeSeatPlan(readLocal(planKey(organizationId, eventId), {}), eventId), 'local');
  return () => {};
}

/** Guarda el plano de asientos de un evento.
 * @param {string} organizationId Organización.
 * @param {string} eventId Evento.
 * @param {object} plan Plano de asientos.
 * @returns {Promise<object>} Plano guardado.
 */
export async function saveSeatPlan(organizationId, eventId, plan) {
  const normalized = normalizeSeatPlan({ ...plan, eventId, updatedAt: new Date().toISOString() }, eventId);
  const { db, isConfigured } = initFirebase();
  if (isConfigured && db) {
    const ref = doc(db, 'organizations', organizationId, 'events', eventId, 'seatPlans', 'current');
    if (normalized.venueId) {
      await runTransaction(db, async (transaction) => {
        const venue = await transaction.get(doc(db, 'organizations', organizationId, 'venues', normalized.venueId));
        const validSeats = new Set(getAllSeats(venue.data()).map((seat) => seat.id));
        if (!venue.exists() || Object.keys(normalized.assignments).some((id) => !validSeats.has(id))) {
          throw new Error('El recinto cambió. Vuelve a seleccionar los asientos.');
        }
        transaction.set(ref, normalized);
      });
    } else {
      await setDoc(ref, normalized);
    }
  }
  writeLocal(planKey(organizationId, eventId), normalized);
  return normalized;
}
