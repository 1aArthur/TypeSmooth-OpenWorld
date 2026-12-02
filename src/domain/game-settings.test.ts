import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_GAME_SETTINGS,
  DEFAULT_MASTER_VOLUME,
  normalizeGameSettings,
  normalizeMasterVolume,
  parseGameSettings,
} from '../lib/game-settings.ts';

test('volume master is clamped to the normalized 0–1 interval', () => {
  assert.equal(normalizeMasterVolume(1.4), 1);
  assert.equal(normalizeMasterVolume(-0.2), 0);
  assert.equal(normalizeMasterVolume('0.35'), 0.35);
  assert.equal(normalizeMasterVolume('not-a-volume'), DEFAULT_MASTER_VOLUME);
});

test('settings parsing validates values and fills missing preferences with defaults', () => {
  assert.deepEqual(
    parseGameSettings('{"graphicsQuality":"high","uiClickSounds":false}'),
    { ...DEFAULT_GAME_SETTINGS, graphicsQuality: 'high', uiClickSounds: false }
  );
  assert.deepEqual(
    normalizeGameSettings({ graphicsQuality: 'ultra', animationLevel: 'off', uiClickSounds: 'yes' }),
    { ...DEFAULT_GAME_SETTINGS, animationLevel: 'off' }
  );
});

test('malformed saved settings fall back without breaking the site', () => {
  assert.deepEqual(parseGameSettings('{broken'), DEFAULT_GAME_SETTINGS);
  assert.deepEqual(parseGameSettings(null), DEFAULT_GAME_SETTINGS);
});
