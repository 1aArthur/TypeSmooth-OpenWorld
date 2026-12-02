import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DAILY_GOAL_TARGET_OPTIONS,
  getJourneyDailyGoalProgress,
  getLocalDateKey,
  isDailyGoalTarget,
} from './daily-goal.ts';
import {
  createHydrationSafeState,
  recordJourneyCompletion,
  updateJourneyDailyGoalTarget,
} from '../lib/store.ts';
import type { JourneyCompletion } from './types.ts';

function completion(levelId: string, completedAt: number): JourneyCompletion {
  return {
    levelId,
    contentVersion: '1.0.0',
    bestWpm: 40,
    bestAccuracy: 98,
    stars: 2,
    completedAt: new Date(completedAt).toISOString(),
  };
}

test('Daily Goal conta apenas níveis distintos concluídos no dia local até agora', () => {
  const now = new Date(2026, 5, 15, 12, 0, 0).getTime();
  const todayMorning = new Date(2026, 5, 15, 9, 0, 0).getTime();
  const yesterday = new Date(2026, 5, 14, 23, 59, 0).getTime();
  const laterToday = new Date(2026, 5, 15, 13, 0, 0).getTime();
  const progress = getJourneyDailyGoalProgress(
    {
      first: completion('level-1', todayMorning),
      duplicate: completion('level-1', todayMorning + 60_000),
      second: completion('level-2', yesterday),
      third: completion('level-3', laterToday),
      fourth: completion('level-4', todayMorning + 30_000),
    },
    3,
    now
  );

  assert.equal(progress.target, 3);
  assert.equal(progress.completedLevels, 2);
  assert.equal(progress.remainingLevels, 1);
  assert.equal(progress.percent, 67);
  assert.equal(progress.isComplete, false);
});

test('Daily Goal limita a barra a 100% e mantém o excesso de níveis concluídos', () => {
  const now = new Date(2026, 5, 15, 12, 0, 0).getTime();
  const today = new Date(2026, 5, 15, 10, 0, 0).getTime();
  const progress = getJourneyDailyGoalProgress(
    {
      first: completion('level-1', today),
      second: completion('level-2', today + 60_000),
      third: completion('level-3', today + 120_000),
    },
    2,
    now
  );

  assert.equal(progress.completedLevels, 3);
  assert.equal(progress.remainingLevels, 0);
  assert.equal(progress.percent, 100);
  assert.equal(progress.isComplete, true);
});

test('Daily Goal oferece metas válidas e usa o dia local para virar a contagem', () => {
  const beforeMidnight = new Date(2026, 5, 15, 23, 59, 59).getTime();
  const afterMidnight = new Date(2026, 5, 16, 0, 0, 1).getTime();

  assert.deepEqual(DAILY_GOAL_TARGET_OPTIONS, [1, 2, 3, 5]);
  assert.equal(isDailyGoalTarget(3), true);
  assert.equal(isDailyGoalTarget(4), false);
  assert.notEqual(getLocalDateKey(beforeMidnight), getLocalDateKey(afterMidnight));
  assert.equal(getLocalDateKey(Number.NaN), '');
});

test('A meta escolhida persiste no estado existente e continua contando conclusões do Journey', () => {
  const initial = createHydrationSafeState();
  assert.equal(initial.dailyGoalTarget, 1);

  const selected = updateJourneyDailyGoalTarget(initial, 2);
  assert.equal(selected.dailyGoalTarget, 2);
  assert.deepEqual(selected.journeyCompletions, initial.journeyCompletions);

  const first = recordJourneyCompletion(
    selected,
    'trilha-01-nivel-01',
    '1.0.0',
    40,
    98,
    18,
    0,
    0
  ).next;
  const repeated = recordJourneyCompletion(
    first,
    'trilha-01-nivel-01',
    '1.0.0',
    42,
    99,
    18,
    0,
    0
  ).next;
  const second = recordJourneyCompletion(
    repeated,
    'trilha-01-nivel-02',
    '1.0.0',
    39,
    97,
    18,
    0,
    0
  ).next;

  const progress = getJourneyDailyGoalProgress(
    second.journeyCompletions,
    second.dailyGoalTarget,
    Date.now()
  );
  assert.equal(progress.completedLevels, 2);
  assert.equal(progress.isComplete, true);
});

test('Daily Goal inclui níveis recebidos do servidor em outro dispositivo', () => {
  const now = new Date(2026, 5, 15, 12, 0, 0).getTime();
  const progress = getJourneyDailyGoalProgress(
    { local: completion('level-local', now) },
    3,
    now,
    ['level-remote', 'level-local']
  );

  assert.equal(progress.completedLevels, 2);
  assert.equal(progress.remainingLevels, 1);
  assert.equal(progress.isComplete, false);
});
