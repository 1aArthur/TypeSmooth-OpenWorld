import test from 'node:test';
import assert from 'node:assert/strict';
import { SPEED_DURATION_OPTIONS } from './types.ts';

test('Teste de Velocidade oferece durações configuráveis até cinco minutos', () => {
  assert.deepEqual(SPEED_DURATION_OPTIONS, [15, 30, 60, 120, 180, 300]);
  assert.equal(new Set(SPEED_DURATION_OPTIONS).size, SPEED_DURATION_OPTIONS.length);
  assert.ok(SPEED_DURATION_OPTIONS.every((duration) => Number.isInteger(duration) && duration > 0));
});
