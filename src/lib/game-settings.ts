export type GraphicsQuality = 'low' | 'balanced' | 'high';
export type AnimationLevel = 'full' | 'reduced' | 'off';

export interface GameSettings {
  graphicsQuality: GraphicsQuality;
  animationLevel: AnimationLevel;
  uiClickSounds: boolean;
}

export const MASTER_VOLUME_STORAGE_KEY = 'typesmooth_master_volume';
export const GAME_SETTINGS_STORAGE_KEY = 'typesmooth_game_settings';
export const MASTER_VOLUME_CHANGE_EVENT = 'typesmooth:master-volume-change';
export const GRAPHICS_QUALITY_CHANGE_EVENT = 'typesmooth:graphics-quality-change';
export const ANIMATION_LEVEL_CHANGE_EVENT = 'typesmooth:animation-level-change';
export const DEFAULT_MASTER_VOLUME = 0.8;

export const DEFAULT_GAME_SETTINGS: GameSettings = {
  graphicsQuality: 'balanced',
  animationLevel: 'full',
  uiClickSounds: true,
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function normalizeMasterVolume(value: unknown, fallback = DEFAULT_MASTER_VOLUME): number {
  const parsed = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN;
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(1, Math.max(0, parsed));
}

export function normalizeGameSettings(value: unknown, fallback: GameSettings = DEFAULT_GAME_SETTINGS): GameSettings {
  if (!isRecord(value)) return { ...fallback };
  return {
    graphicsQuality:
      value.graphicsQuality === 'low' || value.graphicsQuality === 'balanced' || value.graphicsQuality === 'high'
        ? value.graphicsQuality
        : fallback.graphicsQuality,
    animationLevel:
      value.animationLevel === 'full' || value.animationLevel === 'reduced' || value.animationLevel === 'off'
        ? value.animationLevel
        : fallback.animationLevel,
    uiClickSounds: typeof value.uiClickSounds === 'boolean' ? value.uiClickSounds : fallback.uiClickSounds,
  };
}

export function parseGameSettings(raw: string | null, fallback: GameSettings = DEFAULT_GAME_SETTINGS): GameSettings {
  if (raw === null) return { ...fallback };
  try {
    return normalizeGameSettings(JSON.parse(raw) as unknown, fallback);
  } catch {
    return { ...fallback };
  }
}

function defaultSettingsForDevice(): GameSettings {
  if (typeof window !== 'undefined') {
    try {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        return { ...DEFAULT_GAME_SETTINGS, animationLevel: 'reduced' };
      }
    } catch {
      // Preferências do dispositivo não são necessárias para carregar as demais opções.
    }
  }
  return { ...DEFAULT_GAME_SETTINGS };
}

export function loadGameSettings(): GameSettings {
  const fallback = defaultSettingsForDevice();
  if (typeof window === 'undefined') return fallback;
  try {
    return parseGameSettings(window.localStorage.getItem(GAME_SETTINGS_STORAGE_KEY), fallback);
  } catch {
    return fallback;
  }
}

export function saveGameSettings(settings: GameSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(GAME_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // As opções continuam valendo na sessão mesmo quando o armazenamento não estiver disponível.
  }
}

export function loadMasterVolume(): number {
  if (typeof window === 'undefined') return DEFAULT_MASTER_VOLUME;
  try {
    const stored = window.localStorage.getItem(MASTER_VOLUME_STORAGE_KEY);
    return stored === null ? DEFAULT_MASTER_VOLUME : normalizeMasterVolume(stored);
  } catch {
    return DEFAULT_MASTER_VOLUME;
  }
}

export function saveMasterVolume(volume: number): number {
  const normalized = normalizeMasterVolume(volume);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(MASTER_VOLUME_STORAGE_KEY, String(normalized));
    } catch {
      // O controle segue funcional durante a sessão sem armazenamento local.
    }
  }
  return normalized;
}

export function announceMasterVolumeChange(volume: number): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent<number>(MASTER_VOLUME_CHANGE_EVENT, {
      detail: normalizeMasterVolume(volume),
    })
  );
}

export function announceGameSettingsChange(settings: GameSettings): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent<GraphicsQuality>(GRAPHICS_QUALITY_CHANGE_EVENT, {
      detail: settings.graphicsQuality,
    })
  );
  window.dispatchEvent(
    new CustomEvent<AnimationLevel>(ANIMATION_LEVEL_CHANGE_EVENT, {
      detail: settings.animationLevel,
    })
  );
}
