import {
  DEFAULT_PROFILE_ICON,
  normalizeProfileIconAppearance,
  type ProfileIconAppearance,
} from '../domain/profile-icon.ts';
import { apiRequest } from './api.ts';

const PROFILE_ICON_STORAGE_KEY = 'tsow_profile_icon_v1';

export function loadLocalProfileIcon(): ProfileIconAppearance {
  if (typeof window === 'undefined') return { ...DEFAULT_PROFILE_ICON };
  try {
    const raw = window.localStorage.getItem(PROFILE_ICON_STORAGE_KEY);
    return raw ? normalizeProfileIconAppearance(JSON.parse(raw)) : { ...DEFAULT_PROFILE_ICON };
  } catch {
    return { ...DEFAULT_PROFILE_ICON };
  }
}

export function saveLocalProfileIcon(appearance: ProfileIconAppearance): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PROFILE_ICON_STORAGE_KEY, JSON.stringify(appearance));
  } catch {
    // Armazenamento local pode estar indisponível; a sincronização do servidor continua separada.
  }
}

export function fetchProfileIconFromServer(): Promise<ProfileIconAppearance> {
  return apiRequest('/profile/icon', { method: 'GET' });
}

export function saveProfileIconToServer(
  appearance: ProfileIconAppearance
): Promise<ProfileIconAppearance> {
  return apiRequest('/profile/icon', { method: 'PUT', body: appearance });
}
