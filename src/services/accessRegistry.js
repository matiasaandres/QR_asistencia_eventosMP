/** Identidad estable de accesos, compatible con eventos que guardaban solo nombres. */
const legacyId = (name) => `access-${encodeURIComponent(name).replace(/%/g, '_')}`;

export function normalizeAccessRegistry(doors = [], registry = []) {
  const entries = Array.isArray(registry) ? registry.filter((entry) => (
    entry && typeof entry.id === 'string' && typeof entry.name === 'string'
  )) : [];
  return doors.map((name) => {
    const existing = entries.find((entry) => entry.name === name);
    return existing
      ? { id: existing.id, name, aliases: Array.isArray(existing.aliases) ? existing.aliases.filter((alias) => typeof alias === 'string' && alias !== name) : [] }
      : { id: legacyId(name), name, aliases: [] };
  });
}

export function updateAccessRegistry(oldDoors, oldRegistry, nextDoors, renamedFrom = '') {
  const existing = normalizeAccessRegistry(oldDoors, oldRegistry);
  const renamedIndex = renamedFrom ? oldDoors.indexOf(renamedFrom) : -1;
  const renamedTo = renamedIndex >= 0 ? nextDoors[renamedIndex] : '';
  const next = nextDoors.map((name) => {
    const active = existing.find((entry) => entry.name === name);
    if (active) return active;
    if (renamedFrom && name === renamedTo) {
      const previous = existing.find((entry) => entry.name === renamedFrom);
      if (previous) return { ...previous, name, aliases: [...new Set([...previous.aliases, renamedFrom])] };
    }
    return { id: legacyId(name), name, aliases: [] };
  });
  const names = next.flatMap((entry) => [entry.name, ...entry.aliases]);
  if (new Set(names.map((name) => name.toLocaleLowerCase('es'))).size !== names.length) {
    throw new Error('Ese nombre ya fue usado por otro acceso y figura en el historial.');
  }
  return next;
}

export function resolveAccess(event, nameOrId) {
  const entries = normalizeAccessRegistry(event?.doors || [], event?.accessRegistry);
  return entries.find((entry) => entry.id === nameOrId || entry.name === nameOrId || entry.aliases.includes(nameOrId)) || null;
}

export function currentAccessName(event, log) {
  return resolveAccess(event, log?.doorId || log?.doorName)?.name || log?.doorName || '';
}

export function mergeAccessMetrics(event, metrics = []) {
  const merged = new Map();
  metrics.forEach((item) => {
    const access = resolveAccess(event, item.key || item.name);
    const key = access?.id || item.key || item.name;
    const current = merged.get(key) || { ...item, key, name: access?.name || item.name, label: access?.name || item.label };
    for (const field of ['people', 'entries', 'exits', 'reentries', 'movements', 'records']) {
      if (merged.has(key)) current[field] = (Number(current[field]) || 0) + (Number(item[field]) || 0);
    }
    merged.set(key, current);
  });
  return [...merged.values()].sort((a, b) => b.people - a.people);
}
