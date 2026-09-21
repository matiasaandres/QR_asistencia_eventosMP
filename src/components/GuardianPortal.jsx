import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { redeemGuardianCode } from '../services/guardianPortal.js';
import GuardianRequestForm from './GuardianRequestForm.jsx';

export default function GuardianPortal() {
  const [code, setCode] = useState('');
  const [credential, setCredential] = useState(null);
  const [qrUrl, setQrUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const fromLink = new URLSearchParams(window.location.hash.slice(1)).get('code');
    if (fromLink) {
      setCode(fromLink);
      window.history.replaceState(null, '', '/guardian');
    }
  }, []);

  const redeem = async (submitEvent) => {
    submitEvent.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await redeemGuardianCode(code.trim());
      setCredential(result);
      const image = await QRCode.toDataURL(result.studentId, { width: 300, margin: 2 });
      setQrUrl(image);
      const download = document.createElement('a');
      download.href = image;
      download.download = `credencial-${result.studentId}.png`;
      document.body.appendChild(download);
      download.click();
      download.remove();
      setCode('');
    } catch (redeemError) {
      setError(redeemError.message || 'No fue posible recuperar la credencial.');
    } finally {
      setBusy(false);
    }
  };

  if (new URLSearchParams(window.location.search).has('request')) return <GuardianRequestForm />;
  return <main className="min-h-screen bg-slate-50 px-4 py-10"><div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"><h1 className="text-2xl font-black text-slate-950">Credencial escolar</h1><p className="mt-2 text-sm text-slate-600">Ingresa el código de un solo uso que te entregó la escuela. Al canjearlo dejará de funcionar y se descargará tu QR.</p>{!credential ? <form onSubmit={redeem} className="mt-6 space-y-3"><label className="block text-sm font-bold text-slate-700">Código de recuperación<input required autoComplete="off" value={code} onChange={(event) => setCode(event.target.value)} className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-3 font-mono text-sm" /></label><button disabled={busy} className="min-h-11 w-full rounded-xl bg-sky-700 px-4 py-3 font-bold text-white disabled:opacity-50">{busy ? 'Verificando…' : 'Mostrar credencial'}</button></form> : <section className="mt-6 text-center"><p className="text-lg font-extrabold text-slate-900">{credential.studentName}</p><p className="text-sm text-slate-600">{credential.schoolName} · {credential.eventName}</p>{qrUrl && <img src={qrUrl} alt={`Código QR de ${credential.studentName}`} className="mx-auto mt-4 h-72 w-72" />}<a href={qrUrl} download={`credencial-${credential.studentId}.png`} className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-sky-700 px-5 py-3 font-bold text-white">Guardar QR de nuevo</a><p className="mt-3 text-xs text-slate-600">Comprueba que la imagen se haya guardado. Para volver a verla necesitarás un código nuevo.</p></section>}{error && <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-sm font-semibold text-rose-800">{error}</p>}</div></main>;
}
