/** Combina el estado de las fuentes necesarias para registrar movimientos. */
export function getAccessSyncMode(modes) {
  if (modes.includes('error')) return 'error';
  if (modes.includes('offline')) return 'offline';
  if (modes.every((mode) => mode === 'cloud')) return 'cloud';
  return 'loading';
}
