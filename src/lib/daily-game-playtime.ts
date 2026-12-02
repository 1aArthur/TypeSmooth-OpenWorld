import {
  DEFAULT_DAILY_GAME_PLAYTIME_TARGET_MINUTES,
  isDailyGamePlaytimeTargetMinutes,
  MAX_DAILY_GAME_PLAYTIME_SECONDS,
  type DailyGamePlaytimeTargetMinutes,
} from '../domain/daily-missions.ts';

const PLAYTIME_STORAGE_KEY = 'tsow_daily_game_playtime_v1';
const DEVICE_STORAGE_KEY = 'tsow_daily_game_playtime_device_v1';
const TARGET_STORAGE_KEY = 'tsow_daily_game_playtime_target_v1';

export interface LocalDailyGamePlaytime {
  localDate: string;
  deviceId: string;
  seconds: number;
}

export interface LocalDailyGamePlaytimeSettings {
  targetMinutes: DailyGamePlaytimeTargetMinutes;
  needsSync: boolean;
  configuredLocally: boolean;
}

export function loadLocalDailyGamePlaytimeSettings(): LocalDailyGamePlaytimeSettings {
  const defaults: LocalDailyGamePlaytimeSettings = {
    targetMinutes: DEFAULT_DAILY_GAME_PLAYTIME_TARGET_MINUTES,
    needsSync: false,
    configuredLocally: false,
  };
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(TARGET_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<LocalDailyGamePlaytimeSettings>;
    if (!isDailyGamePlaytimeTargetMinutes(parsed.targetMinutes)) return defaults;
    return {
      targetMinutes: parsed.targetMinutes,
      needsSync: parsed.needsSync === true,
      configuredLocally: true,
    };
  } catch {
    return defaults;
  }
}

export function saveLocalDailyGamePlaytimeTarget(
  targetMinutes: DailyGamePlaytimeTargetMinutes,
  needsSync = true
): LocalDailyGamePlaytimeSettings {
  const next: LocalDailyGamePlaytimeSettings = {
    targetMinutes,
    needsSync,
    configuredLocally: true,
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(TARGET_STORAGE_KEY, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent('typesmooth:daily-playtime-target', { detail: next }));
    } catch {
      // A local-storage error must not interrupt a game or a settings change.
    }
  }
  return next;
}

export function markLocalDailyGamePlaytimeTargetSynced(
  targetMinutes: DailyGamePlaytimeTargetMinutes
): LocalDailyGamePlaytimeSettings {
  const current = loadLocalDailyGamePlaytimeSettings();
  if (current.targetMinutes !== targetMinutes || !current.needsSync) return current;
  return saveLocalDailyGamePlaytimeTarget(targetMinutes, false);
}

function createUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const random = Math.floor(Math.random() * 16);
    return (char === 'x' ? random : (random & 0x3) | 0x8).toString(16);
  });
}

export function getDailyGamePlaytimeDeviceId(): string {
  if (typeof window === 'undefined') return '00000000-0000-4000-8000-000000000000';
  try {
    const saved = window.localStorage.getItem(DEVICE_STORAGE_KEY);
    if (saved && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(saved)) {
      return saved;
    }
    const created = createUuid();
    window.localStorage.setItem(DEVICE_STORAGE_KEY, created);
    return created;
  } catch {
    return createUuid();
  }
}

export function loadLocalDailyGamePlaytime(localDate: string): LocalDailyGamePlaytime {
  const deviceId = getDailyGamePlaytimeDeviceId();
  if (typeof window === 'undefined') return { localDate, deviceId, seconds: 0 };
  try {
    const raw = window.localStorage.getItem(PLAYTIME_STORAGE_KEY);
    if (!raw) return { localDate, deviceId, seconds: 0 };
    const parsed = JSON.parse(raw) as Partial<LocalDailyGamePlaytime>;
    if (parsed.localDate !== localDate || parsed.deviceId !== deviceId) {
      return { localDate, deviceId, seconds: 0 };
    }
    const seconds =
      typeof parsed.seconds === 'number' && Number.isFinite(parsed.seconds)
        ? Math.floor(Math.max(0, Math.min(MAX_DAILY_GAME_PLAYTIME_SECONDS, parsed.seconds)))
        : 0;
    return { localDate, deviceId, seconds };
  } catch {
    return { localDate, deviceId, seconds: 0 };
  }
}

export function saveLocalDailyGamePlaytime(
  localDate: string,
  seconds: number
): LocalDailyGamePlaytime {
  const current = loadLocalDailyGamePlaytime(localDate);
  const next = {
    ...current,
    seconds: Math.floor(Math.max(0, Math.min(MAX_DAILY_GAME_PLAYTIME_SECONDS, seconds))),
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(PLAYTIME_STORAGE_KEY, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent('typesmooth:daily-playtime', { detail: next }));
    } catch {
      // Local storage availability/quota must not interrupt a game.
    }
  }
  return next;
}
