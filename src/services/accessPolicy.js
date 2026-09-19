export const MAX_ACCESS_DOORS = 20;

export function validateAccessDoors(doors) {
  if (!Array.isArray(doors) || doors.length < 1 || doors.length > MAX_ACCESS_DOORS) {
    throw new Error('Configura entre 1 y 20 accesos.');
  }
  const seen = new Set();
  for (const door of doors) {
    if (typeof door !== 'string' || door.trim() !== door || door.length < 2 || door.length > 60 || /[,\r\n]/.test(door)) {
      throw new Error('Cada acceso debe tener un nombre válido de 2 a 60 caracteres.');
    }
    const key = door.toLocaleLowerCase('es');
    if (seen.has(key)) throw new Error('Los nombres de los accesos no pueden repetirse.');
    seen.add(key);
  }
  return doors;
}

export function addAccessDoor(doors = [], value) {
  const name = String(value || '').trim().replace(/\s+/g, ' ');
  if (name.length < 2 || name.length > 60 || /[,\r\n]/.test(name)) {
    throw new Error('El nombre debe tener entre 2 y 60 caracteres y no incluir comas.');
  }
  if (doors.some((door) => door.toLocaleLowerCase('es') === name.toLocaleLowerCase('es'))) {
    throw new Error('Ya existe un acceso con ese nombre.');
  }
  if (doors.length >= MAX_ACCESS_DOORS) throw new Error('El evento permite hasta 20 accesos.');
  return [...doors, name];
}

export function removeAccessDoor(doors = [], name) {
  if (!doors.includes(name)) throw new Error('El acceso ya no pertenece a este evento.');
  return validateAccessDoors(doors.filter((door) => door !== name));
}

export function renameAccessDoor(doors = [], oldName, value) {
  if (!doors.includes(oldName)) throw new Error('El acceso ya no pertenece a este evento.');
  const name = String(value || '').trim().replace(/\s+/g, ' ');
  return validateAccessDoors(doors.map((door) => door === oldName ? name : door));
}
