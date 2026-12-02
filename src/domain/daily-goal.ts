import type { JourneyCompletion } from './types.ts';

export const DAILY_GOAL_TARGET_OPTIONS = [1, 2, 3, 5] as const;
export type DailyGoalTarget = (typeof DAILY_GOAL_TARGET_OPTIONS)[number];
export const DEFAULT_DAILY_GOAL_TARGET: DailyGoalTarget = 1;

export function isDailyGoalTarget(value: unknown): value is DailyGoalTarget {
  return (
    typeof value === 'number' &&
    DAILY_GOAL_TARGET_OPTIONS.some((target) => target === value)
  );
}

export function getLocalDateKey(timestampMs: number): string {
  if (!Number.isFinite(timestampMs)) return '';
  const date = new Date(timestampMs);
  if (Number.isNaN(date.getTime())) return '';
  const year = String(date.getFullYear()).padStart(4, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export interface JourneyDailyGoalProgress {
  target: DailyGoalTarget;
  completedLevels: number;
  remainingLevels: number;
  percent: number;
  isComplete: boolean;
}

export function getJourneyDailyGoalProgress(
  completions: Readonly<Record<string, JourneyCompletion>>,
  requestedTarget: DailyGoalTarget,
  nowMs = Date.now(),
  syncedCompletedLevelIds: readonly string[] = []
): JourneyDailyGoalProgress {
  const target = isDailyGoalTarget(requestedTarget)
    ? requestedTarget
    : DEFAULT_DAILY_GOAL_TARGET;
  const today = getLocalDateKey(nowMs);
  const completedToday = new Set<string>();

  if (today) {
    for (const completion of Object.values(completions)) {
      if (!completion || typeof completion.completedAt !== 'string') continue;
      const completedAtMs = Date.parse(completion.completedAt);
      if (
        Number.isFinite(completedAtMs) &&
        completedAtMs <= nowMs &&
        getLocalDateKey(completedAtMs) === today &&
        typeof completion.levelId === 'string' &&
        completion.levelId.length > 0
      ) {
        completedToday.add(completion.levelId);
      }
    }
    for (const levelId of syncedCompletedLevelIds) {
      if (typeof levelId === 'string' && levelId.length > 0) completedToday.add(levelId);
    }
  }

  const completedLevels = completedToday.size;
  return {
    target,
    completedLevels,
    remainingLevels: Math.max(0, target - completedLevels),
    percent: Math.min(100, Math.round((completedLevels / target) * 100)),
    isComplete: completedLevels >= target,
  };
}
