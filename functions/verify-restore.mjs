/** Restaura un respaldo en el emulador y compara cada documento. Nunca escribe en producción. */
import { readFile } from 'node:fs/promises';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { restoreAndVerify } from './restoreCore.js';

const host = process.env.FIRESTORE_EMULATOR_HOST || '';
if (!/^(127\.0\.0\.1|localhost):\d+$/.test(host)) throw new Error('Esta prueba solo puede ejecutarse con FIRESTORE_EMULATOR_HOST local.');
const filename = process.argv[2];
if (!filename) throw new Error('Indica el archivo JSON del respaldo.');
const backup = JSON.parse(await readFile(filename, 'utf8'));
initializeApp({ projectId: 'demo-mundopalabra-backup-restore' });
const db = getFirestore();
const count = await restoreAndVerify(db, backup, Timestamp.fromDate);
console.log(`Restauración verificada: ${count} documentos.`);
