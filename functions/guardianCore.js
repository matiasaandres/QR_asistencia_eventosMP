import { createHash } from 'node:crypto';

export const hashGuardianCode = (value) => createHash('sha256').update(value).digest('hex');

/** Consume un código de forma atómica y devuelve únicamente los datos de la credencial. */
export async function redeemCredential(db, code, now, timestampNow) {
  const codeRef = db.doc(`guardianCodes/${hashGuardianCode(code)}`);
  return db.runTransaction(async (transaction) => {
    const credential = await transaction.get(codeRef);
    if (!credential.exists || credential.get('usedAt') || credential.get('expiresAt')?.toMillis() <= now) {
      throw new Error('CODE_UNAVAILABLE');
    }
    const { organizationId, eventId, studentId } = credential.data();
    const [organization, event, student] = await Promise.all([
      transaction.get(db.doc(`organizations/${organizationId}`)),
      transaction.get(db.doc(`organizations/${organizationId}/events/${eventId}`)),
      transaction.get(db.doc(`organizations/${organizationId}/events/${eventId}/students/${studentId}`))
    ]);
    if (!organization.exists || organization.get('status') !== 'active' || !event.exists || event.get('archived') === true || !student.exists || student.get('deleted') === true || student.get('disabled') === true || ['RETIRADO', 'DESHABILITADO'].includes(student.get('status'))) {
      throw new Error('CREDENTIAL_UNAVAILABLE');
    }
    transaction.update(codeRef, { usedAt: timestampNow() });
    return { studentId, studentName: student.get('name'), eventName: event.get('name'), schoolName: organization.get('name') };
  });
}
