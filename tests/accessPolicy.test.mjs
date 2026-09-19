import test from 'node:test';
import assert from 'node:assert/strict';
import { addAccessDoor, removeAccessDoor, renameAccessDoor, validateAccessDoors } from '../src/services/accessPolicy.js';

test('agrega, edita y quita accesos únicos', () => {
  const original = ['Puerta 1', 'Puerta 2'];
  const doors = addAccessDoor(original, '  Entrada   norte  ');
  assert.deepEqual(validateAccessDoors(doors), ['Puerta 1', 'Puerta 2', 'Entrada norte']);
  assert.deepEqual(original, ['Puerta 1', 'Puerta 2']);
  assert.throws(() => addAccessDoor(doors, 'entrada norte'), /Ya existe/);
  assert.deepEqual(removeAccessDoor(doors, 'Puerta 1'), ['Puerta 2', 'Entrada norte']);
  assert.deepEqual(removeAccessDoor(doors, 'Entrada norte'), original);
  assert.deepEqual(renameAccessDoor(doors, 'Puerta 1', 'Entrada sur'), ['Entrada sur', 'Puerta 2', 'Entrada norte']);
  assert.throws(() => renameAccessDoor(doors, 'Puerta 1', 'entrada norte'), /repetirse/);
  assert.throws(() => removeAccessDoor(['Puerta 1'], 'Puerta 1'), /entre 1 y 20/);
});

test('rechaza nombres ambiguos, listas incompletas y exceso de accesos', () => {
  assert.throws(() => addAccessDoor(['Puerta 1', 'Puerta 2'], 'Norte, Sur'), /no incluir comas/);
  assert.throws(() => validateAccessDoors([]), /entre 1 y 20/);
  assert.throws(() => addAccessDoor(['Puerta 1', 'Puerta 2', ...Array.from({ length: 18 }, (_, index) => `Extra ${index}`)], 'Otro'), /hasta 20/);
});
