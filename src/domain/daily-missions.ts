export const DAILY_GAME_PLAYTIME_TARGET_OPTIONS_MINUTES = [0, 5, 10, 15, 30] as const;
export type DailyGamePlaytimeTargetMinutes =
  (typeof DAILY_GAME_PLAYTIME_TARGET_OPTIONS_MINUTES)[number];
export const DEFAULT_DAILY_GAME_PLAYTIME_TARGET_MINUTES: DailyGamePlaytimeTargetMinutes = 30;
export const DAILY_GAME_PLAYTIME_TARGET_SECONDS =
  DEFAULT_DAILY_GAME_PLAYTIME_TARGET_MINUTES * 60;
export const MAX_DAILY_GAME_PLAYTIME_SECONDS = 8 * 60 * 60;

export function isDailyGamePlaytimeTargetMinutes(
  value: unknown
): value is DailyGamePlaytimeTargetMinutes {
  return (
    typeof value === 'number' &&
    DAILY_GAME_PLAYTIME_TARGET_OPTIONS_MINUTES.some((target) => target === value)
  );
}

export interface DailyGamePlaytimeProgress {
  playedSeconds: number;
  targetMinutes: DailyGamePlaytimeTargetMinutes;
  targetSeconds: number;
  remainingSeconds: number;
  percent: number;
  isComplete: boolean;
  isDisabled: boolean;
}

export function getDailyGamePlaytimeProgress(
  requestedSeconds: unknown,
  requestedTargetMinutes: unknown = DEFAULT_DAILY_GAME_PLAYTIME_TARGET_MINUTES
): DailyGamePlaytimeProgress {
  const total =
    typeof requestedSeconds === 'number' && Number.isFinite(requestedSeconds)
      ? Math.max(0, Math.min(MAX_DAILY_GAME_PLAYTIME_SECONDS, Math.floor(requestedSeconds)))
      : 0;
  const targetMinutes = isDailyGamePlaytimeTargetMinutes(requestedTargetMinutes)
    ? requestedTargetMinutes
    : DEFAULT_DAILY_GAME_PLAYTIME_TARGET_MINUTES;
  const targetSeconds = targetMinutes * 60;
  const isDisabled = targetSeconds === 0;
  const playedSeconds = isDisabled ? 0 : Math.min(total, targetSeconds);
  return {
    playedSeconds,
    targetMinutes,
    targetSeconds,
    remainingSeconds: Math.max(0, targetSeconds - playedSeconds),
    percent: targetSeconds > 0 ? Math.round((playedSeconds / targetSeconds) * 100) : 0,
    isComplete: !isDisabled && playedSeconds >= targetSeconds,
    isDisabled,
  };
}
