import { applicationDefault, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { getVercelOidcToken } from '@vercel/oidc';
import { writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const allowedOrigins = new Set([
  'https://mundopalabra-acceso.web.app',
  'https://mundopalabra-acceso.firebaseapp.com',
  'https://mundopalabra-acceso-alpha.vercel.app'
]);

export function setCors(req, res) {
  const origin = req.headers.origin;
  if (origin && allowedOrigins.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  }
  res.setHeader('Cache-Control', 'no-store');
  return req.method === 'OPTIONS' && allowedOrigins.has(origin);
}

export function requirePost(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Método no permitido.' });
    return false;
  }
  return true;
}

export async function getServer() {
  const projectId = 'mundopalabra-acceso';
  const projectNumber = '609103289658';
  const pool = 'vercel-mp';
  const provider = 'vercel-mp';
  const email = `vercel-mp@${projectId}.iam.gserviceaccount.com`;
  const tokenPath = join(tmpdir(), 'mundopalabra-vercel-oidc-token');
  const credentialPath = join(tmpdir(), 'mundopalabra-vercel-oidc.json');
  await writeFile(tokenPath, await getVercelOidcToken(), { mode: 0o600 });
  if (!getApps().length) {
    await writeFile(credentialPath, JSON.stringify({
      type: 'external_account',
      audience: `//iam.googleapis.com/projects/${projectNumber}/locations/global/workloadIdentityPools/${pool}/providers/${provider}`,
      subject_token_type: 'urn:ietf:params:oauth:token-type:jwt',
      token_url: 'https://sts.googleapis.com/v1/token',
      service_account_impersonation_url: `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${email}:generateAccessToken`,
      credential_source: { file: tokenPath, format: { type: 'text' } }
    }), { mode: 0o600 });
    process.env.GOOGLE_APPLICATION_CREDENTIALS = credentialPath;
    initializeApp({
      projectId,
      credential: applicationDefault()
    });
  }
  return { db: getFirestore(), auth: getAuth(), Timestamp };
}

export function validId(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= 120 && !value.includes('/');
}

export async function requireSchoolAdmin(req, organizationId, db, auth) {
  const token = String(req.headers.authorization || '').match(/^Bearer (.+)$/)?.[1];
  if (!token) throw Object.assign(new Error('Inicia sesión como administrador.'), { status: 401 });
  let user;
  try { user = await auth.verifyIdToken(token); }
  catch { throw Object.assign(new Error('La sesión ya no es válida.'), { status: 401 }); }
  const [org, member] = await Promise.all([
    db.doc(`organizations/${organizationId}`).get(),
    db.doc(`organizations/${organizationId}/members/${user.uid}`).get()
  ]);
  const master = user.platformAdmin === true || user.role === 'master_admin';
  if (!org.exists || org.get('status') !== 'active' || (!master && (!member.exists || member.get('role') !== 'admin' || member.get('status') !== 'active'))) {
    throw Object.assign(new Error('No tienes permiso para esta escuela.'), { status: 403 });
  }
  return user;
}

export function sendError(error, res) {
  const status = error.status || 500;
  if (status >= 500) console.error(error);
  res.status(status).json({ error: status >= 500 ? 'No fue posible completar la operación.' : error.message });
}
