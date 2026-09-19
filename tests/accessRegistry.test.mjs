import test from 'node:test';
import assert from 'node:assert/strict';
import { currentAccessName, mergeAccessMetrics, normalizeAccessRegistry, resolveAccess, updateAccessRegistry } from '../src/services/accessRegistry.js';

test('renombrar conserva la identidad y agrupa el historial anterior', () => {
  const before = ['Acceso norte', 'Acceso sur'];
  const registry = normalizeAccessRegistry(before);
  const after = updateAccessRegistry(before, registry, ['Entrada norte', 'Acceso sur'], 'Acceso norte');
  const event = { doors: ['Entrada norte', 'Acceso sur'], accessRegistry: after };
  assert.equal(resolveAccess(event, 'Acceso norte').id, registry[0].id);
  assert.equal(currentAccessName(event, { doorName: 'Acceso norte' }), 'Entrada norte');
  const merged = mergeAccessMetrics(event, [
    { key: 'Acceso norte', name: 'Acceso norte', people: 2, records: 1 },
    { key: registry[0].id, name: 'Entrada norte', people: 3, records: 1 }
  ]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].people, 5);
  assert.equal(merged[0].records, 2);
});
