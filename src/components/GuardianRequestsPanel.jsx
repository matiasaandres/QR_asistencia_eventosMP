import React, { useEffect, useState } from 'react';
import { issueGuardianCode, rejectGuardianRequest, subscribeToGuardianRequests } from '../services/guardianPortal.js';

export default function GuardianRequestsPanel({ organizationId }) {
  const [requests, setRequests] = useState([]);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');
  const [issuedLink, setIssuedLink] = useState(null);
  const activeRequests = requests.filter((request) => request.expiresAt?.toMillis?.() > Date.now());

  useEffect(() => {
    if (!organizationId) return undefined;
    return subscribeToGuardianRequests(organizationId, setRequests, (subscriptionError) => setError(subscriptionError.message));
  }, [organizationId]);

  const approve = async (request) => {
    setBusyId(request.id);
    setError('');
    try {
      const issued = await issueGuardianCode(organizationId, request.eventId, request.studentId, request.id);
      setIssuedLink({
        studentName: request.studentName,
        requesterName: request.requesterName,
        contact: request.email || request.phone,
        url: `${window.location.origin}/guardian#code=${encodeURIComponent(issued.code)}`,
        expiresAt: issued.expiresAt
      });
    } catch (approvalError) { setError(approvalError.message); }
    finally { setBusyId(''); }
  };

  const reject = async (request) => {
    setBusyId(request.id);
    setError('');
    try { await rejectGuardianRequest(organizationId, request.id); }
    catch (rejectionError) { setError(rejectionError.message); }
    finally { setBusyId(''); }
  };

  return <section className="rounded-2xl border border-sky-200 bg-sky-50 p-4">
    <h2 className="text-sm font-extrabold text-sky-950">Solicitudes de QR de apoderados ({activeRequests.length})</h2>
    <p className="mt-1 text-xs text-sky-800">Comprueba la identidad y el vínculo del solicitante por un canal conocido antes de aprobar. El RUT y parentesco declarados no son una verificación.</p>
    {error && <p role="alert" className="mt-2 rounded-lg bg-rose-50 p-2 text-xs font-bold text-rose-800">{error}</p>}
    {issuedLink && <div role="status" className="mt-3 rounded-xl border border-sky-300 bg-white p-3 text-xs"><p className="font-bold">Enlace para {issuedLink.requesterName} · {issuedLink.studentName}</p><p>Vence el {new Date(issuedLink.expiresAt).toLocaleString('es-CL')}. Envía el enlace por un canal seguro al contacto verificado: {issuedLink.contact}.</p><input readOnly aria-label="Enlace QR aprobado" value={issuedLink.url} onFocus={(e) => e.target.select()} className="mt-2 w-full rounded border border-sky-200 p-2" /><button type="button" onClick={() => navigator.clipboard.writeText(issuedLink.url)} className="mt-2 rounded bg-sky-700 px-3 py-2 font-bold text-white">Copiar enlace</button></div>}
    <div className="mt-3 space-y-3">{activeRequests.map((request) => <article key={request.id} className="rounded-xl border border-sky-200 bg-white p-3 text-xs text-slate-800">
      <p className="font-extrabold">{request.studentName} · {request.course} · {request.eventName}</p>
      <p className="mt-1">Alumno: {request.studentRut}. Solicita: {request.requesterName} · RUT {request.requesterRut} · {request.relationship}.</p>
      <p>Contacto declarado: {[request.email, request.phone].filter(Boolean).join(' · ')}</p>
      <div className="mt-2 flex flex-wrap gap-2"><button type="button" disabled={busyId === request.id} onClick={() => approve(request)} className="min-h-10 rounded-lg bg-sky-700 px-3 py-2 font-bold text-white disabled:opacity-50">Aprobar y generar enlace</button><button type="button" disabled={busyId === request.id} onClick={() => reject(request)} className="min-h-10 rounded-lg border border-rose-200 px-3 py-2 font-bold text-rose-700 disabled:opacity-50">Rechazar</button></div>
    </article>)}{!activeRequests.length && <p className="text-xs text-sky-800">No hay solicitudes pendientes.</p>}</div>
  </section>;
}
