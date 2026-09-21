import React, { useEffect, useState } from 'react';
import { getGuardianCatalog, submitGuardianRequest } from '../services/guardianPortal.js';

export default function GuardianRequestForm() {
  const [schools, setSchools] = useState([]);
  const [organizationId, setOrganizationId] = useState('');
  const [eventId, setEventId] = useState('');
  const [course, setCourse] = useState('');
  const [studentRut, setStudentRut] = useState('');
  const [requesterName, setRequesterName] = useState('');
  const [requesterRut, setRequesterRut] = useState('');
  const [relationship, setRelationship] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    let mounted = true;
    getGuardianCatalog().then((result) => { if (mounted) setSchools(result.schools || []); })
      .catch((catalogError) => { if (mounted) setError(catalogError.message); });
    return () => { mounted = false; };
  }, []);

  const school = schools.find((item) => item.id === organizationId);
  const event = school?.events.find((item) => item.id === eventId);

  const submit = async (submitEvent) => {
    submitEvent.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await submitGuardianRequest({ organizationId, eventId, course, studentRut,
        requesterName, requesterRut, relationship, email, phone });
      setMessage(result.message);
    } catch (requestError) {
      setError(requestError.message || 'No fue posible enviar la solicitud.');
    } finally {
      setBusy(false);
    }
  };

  return <main className="min-h-screen bg-slate-50 px-4 py-10"><div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
    <a href="/" className="text-sm font-bold text-sky-700">← Volver al ingreso</a>
    <h1 className="mt-4 text-2xl font-black text-slate-950">Solicitar QR de un alumno</h1>
    <p className="mt-2 text-sm text-slate-600">Completa tus datos y los del alumno. La escuela revisará la solicitud y te entregará un enlace privado si corresponde. Estos datos por sí solos no autorizan a ver el QR.</p>
    {message ? <p role="status" className="mt-6 rounded-xl bg-emerald-50 p-4 text-sm font-semibold text-emerald-900">{message}</p> : <form onSubmit={submit} className="mt-6 space-y-4">
      <label className="block text-sm font-bold text-slate-700">Escuela<select required value={organizationId} onChange={(e) => { setOrganizationId(e.target.value); setEventId(''); setCourse(''); }} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-3"><option value="">Selecciona la escuela</option>{schools.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label className="block text-sm font-bold text-slate-700">Evento<select required value={eventId} onChange={(e) => { setEventId(e.target.value); setCourse(''); }} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-3"><option value="">Selecciona el evento</option>{school?.events.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label className="block text-sm font-bold text-slate-700">RUT del alumno<input required value={studentRut} onChange={(e) => setStudentRut(e.target.value)} placeholder="12.345.678-9" className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-3" /></label>
      <fieldset className="rounded-xl border border-slate-200 p-3"><legend className="px-1 text-sm font-bold text-slate-700">Curso del alumno</legend><div className="grid max-h-44 grid-cols-2 gap-2 overflow-y-auto">{event?.courses.map((item) => <label key={item} className="flex items-center gap-2 rounded-lg border border-slate-200 p-2 text-sm"><input required type="radio" name="guardian-course" value={item} checked={course === item} onChange={() => setCourse(item)} />{item}</label>)}</div>{!event && <p className="text-xs text-slate-500">Selecciona un evento para ver los cursos.</p>}</fieldset>
      <h2 className="pt-2 text-base font-extrabold text-slate-900">Datos de quien solicita</h2>
      <label className="block text-sm font-bold text-slate-700">Nombre completo<input required minLength={3} maxLength={100} value={requesterName} onChange={(e) => setRequesterName(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-3" /></label>
      <label className="block text-sm font-bold text-slate-700">RUT del solicitante<input required value={requesterRut} onChange={(e) => setRequesterRut(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-3" /></label>
      <label className="block text-sm font-bold text-slate-700">Parentesco<select required value={relationship} onChange={(e) => setRelationship(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-3"><option value="">Selecciona una opción</option><option value="madre">Madre</option><option value="padre">Padre</option><option value="abuela">Abuela</option><option value="abuelo">Abuelo</option><option value="tutor">Tutor legal</option><option value="otro">Otro</option></select></label>
      <label className="block text-sm font-bold text-slate-700">Correo de contacto<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-3" /></label>
      <label className="block text-sm font-bold text-slate-700">Teléfono de contacto<input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-3" /></label>
      <p className="text-xs text-slate-500">Indica al menos un medio de contacto. La escuela lo usará para responder tu solicitud.</p>
      {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm font-semibold text-rose-800">{error}</p>}
      <button disabled={busy || !course || (!email && !phone)} className="min-h-11 w-full rounded-xl bg-sky-700 px-4 py-3 font-bold text-white disabled:opacity-50">{busy ? 'Enviando…' : 'Enviar solicitud a la escuela'}</button>
    </form>}
  </div></main>;
}
