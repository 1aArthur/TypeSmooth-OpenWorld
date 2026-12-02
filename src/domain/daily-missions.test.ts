import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DAILY_GAME_PLAYTIME_TARGET_OPTIONS_MINUTES,
  DAILY_GAME_PLAYTIME_TARGET_SECONDS,
  DEFAULT_DAILY_GAME_PLAYTIME_TARGET_MINUTES,
  getDailyGamePlaytimeProgress,
  isDailyGamePlaytimeTargetMinutes,
} from './daily-missions.ts';

test('Missão de tempo ativo usa 30 minutos por padrão e aceita alvos menores', () => {
  assert.equal(DEFAULT_DAILY_GAME_PLAYTIME_TARGET_MINUTES, 30);
  assert.equal(DAILY_GAME_PLAYTIME_TARGET_SECONDS, 1_800);
  assert.deepEqual(DAILY_GAME_PLAYTIME_TARGET_OPTIONS_MINUTES, [0, 5, 10, 15, 30]);
  assert.equal(isDailyGamePlaytimeTargetMinutes(10), true);
  assert.equal(isDailyGamePlaytimeTargetMinutes(0), true);
  assert.equal(isDailyGamePlaytimeTargetMinutes(4), false);

  assert.deepEqual(getDailyGamePlaytimeProgress(90), {
    playedSeconds: 90,
    targetMinutes: 30,
    targetSeconds: 1_800,
    remainingSeconds: 1_710,
    percent: 5,
    isComplete: false,
    isDisabled: false,
  });
  assert.equal(getDailyGamePlaytimeProgress(1_800).isComplete, true);
  assert.equal(getDailyGamePlaytimeProgress(9_000).playedSeconds, 1_800);
  assert.equal(getDailyGamePlaytimeProgress(300, 5).isComplete, true);
  assert.equal(getDailyGamePlaytimeProgress(0, 10).targetSeconds, 600);
});

test('Desativar a meta não apresenta progresso nem mantém uma meta pendente', () => {
  assert.deepEqual(getDailyGamePlaytimeProgress(900, 0), {
    playedSeconds: 0,
    targetMinutes: 0,
    targetSeconds: 0,
    remainingSeconds: 0,
    percent: 0,
    isComplete: false,
    isDisabled: true,
  });
});

test('Missão de tempo ativo trata entrada inválida e valores negativos como zero', () => {
  assert.equal(getDailyGamePlaytimeProgress(Number.NaN).playedSeconds, 0);
  assert.equal(getDailyGamePlaytimeProgress('600').playedSeconds, 0);
  assert.equal(getDailyGamePlaytimeProgress(-10, 10).remainingSeconds, 600);
  assert.equal(getDailyGamePlaytimeProgress(50, 4).targetMinutes, 30);
});
