import type {
  AgeTier,
  BookProgressRecord,
  EconomyState,
  FriendRelation,
  JourneyCompletion,
  StudioProject,
  SyncMode,
  UserProfile,
} from '../domain/types.ts';
import {
  activateManual5xBoost,
  applyValidatedReward,
  createInitialEconomyState,
  equipCosmetic,
  purchaseCosmetic,
  settleEnergy,
} from '../domain/economy.ts';
import { createDefaultStudioProject } from '../domain/studio.ts';
import { apiRequest, fetchServerSession } from './api.ts';

const SANDBOX_STORAGE_KEY = 'tsow_local_sandbox_v1';

export interface AppPersistedSandbox {
  profile: UserProfile;
  economy: EconomyState;
  journeyCompletions: Record<string, JourneyCompletion>;
  bookProgress: Record<string, BookProgressRecord>;
  studioProject: StudioProject;
  relations: FriendRelation[];
  speedBestWpm: number;
  raceBestScores: Array<{ mapId: string; wpm: number; rank: number; isBotMatch: boolean }>;
}

function defaultSandbox(nowMs = Date.now()): AppPersistedSandbox {
  return {
    profile: {
      userId: 'sandbox-local',
      displayName: 'Visitante Local',
      ageTier: 'adult',
      ageTierSelfDeclared: true,
      ageTierVerified: false,
      syncMode: 'local_sandbox',
      revision: 1,
    },
    economy: createInitialEconomyState(nowMs),
    journeyCompletions: {},
    bookProgress: {},
    studioProject: createDefaultStudioProject(),
    relations: [
      {
        userId: 'friend-sofia',
        displayName: 'Sofia L.',
        status: 'accepted',
        blocked: false,
      },
      {
        userId: 'friend-lucas',
        displayName: 'Lucas M.',
        status: 'accepted',
        blocked: false,
      },
      {
        userId: 'user-gabriel',
        displayName: 'Gabriel R.',
        status: 'pending_incoming',
        blocked: false,
      },
      {
        userId: 'user-helena',
        displayName: 'Helena T.',
        status: 'following',
        blocked: false,
      },
    ],
    speedBestWpm: 0,
    raceBestScores: [],
  };
}

export function createHydrationSafeState(): AppPersistedSandbox {
  return defaultSandbox(0);
}

export function loadLocalState(): AppPersistedSandbox {
  const now = Date.now();
  if (typeof window === 'undefined') return defaultSandbox(now);
  try {
    const raw = window.localStorage.getItem(SANDBOX_STORAGE_KEY);
    if (!raw) return defaultSandbox(now);
    const parsed = JSON.parse(raw) as Partial<AppPersistedSandbox>;
    const base = defaultSandbox(now);
    const merged: AppPersistedSandbox = {
      ...base,
      ...parsed,
      profile: {
        ...base.profile,
        ...parsed.profile,
        ageTierSelfDeclared: true,
        ageTierVerified: false,
      },
      economy: settleEnergy({ ...base.economy, ...parsed.economy }, now),
    };
    return merged;
  } catch {
    return defaultSandbox(now);
  }
}

export function saveLocalState(state: AppPersistedSandbox): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SANDBOX_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors gracefully
  }
}

export async function syncWithBackendOrSandbox(): Promise<{
  state: AppPersistedSandbox;
  syncMode: SyncMode;
  backendMessage: string;
}> {
  const local = loadLocalState();
  const server = await fetchServerSession();
  if (!server) {
    return {
      state: local,
      syncMode: 'local_sandbox',
      backendMessage:
        'Modo Demonstração Local ativo (servidor Rust/PostgreSQL offline). Progresso local permanece separado de posse/saldo oficial da conta.',
    };
  }

  const synced: AppPersistedSandbox = {
    ...local,
    profile: {
      ...server.profile,
      syncMode: 'server',
    },
    economy: {
      ...local.economy,
      crystals: server.economy.crystals,
      xp: server.economy.xp,
      energy: server.economy.energy,
      maxEnergy: server.economy.maxEnergy,
      manualBoostActiveUntilMs: server.economy.manualBoostActiveUntilMs,
      manualBoostGeneratedCount: server.economy.manualBoostGeneratedCount,
      ownedCosmeticIds: server.economy.ownedCosmeticIds,
      equippedCosmetics: server.economy.equippedCosmetics,
      revision: server.economy.revision,
    },
  };
  return {
    state: synced,
    syncMode: 'server',
    backendMessage: `Sessão autenticada sincronizada (revisão ${server.economy.revision}).`,
  };
}

export function recordJourneyCompletion(
  current: AppPersistedSandbox,
  levelId: string,
  contentVersion: string,
  wpm: number,
  accuracy: number,
  targetWpm: number,
  rewardXp: number,
  rewardCrystals: number
): { next: AppPersistedSandbox; grantedXp: number; grantedCrystals: number } {
  const settled = settleEnergy(current.economy, Date.now());
  const prev = current.journeyCompletions[levelId];
  const isFirstClear = !prev;
  const stars: 1 | 2 | 3 =
    wpm >= targetWpm + 10 && accuracy >= 96 ? 3 : wpm >= targetWpm && accuracy >= 92 ? 2 : 1;

  const reward = isFirstClear
    ? applyValidatedReward(settled, rewardXp, rewardCrystals)
    : { state: settled, grantedXp: 0, grantedCrystals: 0 };

  const completion: JourneyCompletion = {
    levelId,
    contentVersion,
    bestWpm: Math.max(prev?.bestWpm ?? 0, wpm),
    bestAccuracy: Math.max(prev?.bestAccuracy ?? 0, accuracy),
    stars: prev ? (Math.max(prev.stars, stars) as 1 | 2 | 3) : stars,
    completedAt: new Date().toISOString(),
  };

  const next: AppPersistedSandbox = {
    ...current,
    economy: reward.state,
    journeyCompletions: {
      ...current.journeyCompletions,
      [levelId]: completion,
    },
  };
  saveLocalState(next);

  if (current.profile.syncMode === 'server') {
    void apiRequest('/journey/completions', {
      method: 'POST',
      body: {
        levelId,
        contentVersion,
        wpm,
        accuracy,
        expectedRevision: current.economy.revision,
      },
    }).catch(() => {});
  }

  return {
    next,
    grantedXp: reward.grantedXp,
    grantedCrystals: reward.grantedCrystals,
  };
}

export function triggerManualBoost(
  current: AppPersistedSandbox
): { ok: true; next: AppPersistedSandbox } | { ok: false; reason: string } {
  const res = activateManual5xBoost(current.economy, Date.now());
  if (!res.ok) return res;
  const next = { ...current, economy: res.state };
  saveLocalState(next);
  return { ok: true, next };
}

export function buyCosmeticInState(
  current: AppPersistedSandbox,
  itemId: string
): { ok: true; next: AppPersistedSandbox } | { ok: false; reason: string } {
  const settled = settleEnergy(current.economy, Date.now());
  const res = purchaseCosmetic(settled, itemId, current.profile.ageTier);
  if (!res.ok) return res;
  const next = { ...current, economy: res.state };
  saveLocalState(next);
  return { ok: true, next };
}

export function equipCosmeticInState(
  current: AppPersistedSandbox,
  itemId: string
): { ok: true; next: AppPersistedSandbox } | { ok: false; reason: string } {
  const res = equipCosmetic(current.economy, itemId);
  if (!res.ok) return res;
  const next = { ...current, economy: res.state };
  saveLocalState(next);
  return { ok: true, next };
}

export function updateProfileFields(
  current: AppPersistedSandbox,
  displayName: string,
  ageTier: AgeTier
): AppPersistedSandbox {
  const cleanName = displayName.trim().slice(0, 32) || 'Visitante Local';
  const next: AppPersistedSandbox = {
    ...current,
    profile: {
      ...current.profile,
      displayName: cleanName,
      ageTier,
      ageTierSelfDeclared: true,
      ageTierVerified: false,
      revision: current.profile.revision + 1,
    },
  };
  saveLocalState(next);
  return next;
}
