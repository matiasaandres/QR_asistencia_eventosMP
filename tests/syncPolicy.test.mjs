import test from 'node:test';
import assert from 'node:assert/strict';
import { getAccessSyncMode } from '../src/services/syncPolicy.js';

test('solo permite operar cuando todas las fuentes necesarias están en la nube', () => {
  assert.equal(getAccessSyncMode(['cloud', 'cloud', 'cloud']), 'cloud');
  assert.equal(getAccessSyncMode(['cloud', 'offline', 'cloud']), 'offline');
  assert.equal(getAccessSyncMode(['cloud', 'cloud', 'error']), 'error');
  assert.equal(getAccessSyncMode(['cloud', null, 'cloud']), 'loading');
});
