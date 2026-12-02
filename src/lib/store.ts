import type {
  AgeTier,
  BookProgressRecord,
  EconomyState,
  FriendRelation,
  GameSessionRecord,
  JourneyCompletion,
  StageProgressRecord,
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
import { GARDEN_STAGES } from '../domain/garden.ts';
import { NURSERY_STAGES } from '../domain/nursery.ts';
import { createInitialRpgProgress, type RpgProgressSnapshot } from '../domain/rpg.ts';
import { createDefaultStudioProject } from '../domain/studio.ts';
import {
  DEFAULT_DAILY_GOAL_TARGET,
  getLocalDateKey,
  isDailyGoalTarget,
  type DailyGoalTarget,
} from '../domain/daily-goal.ts';
import { apiRequest, fetchServerSession } from './api.ts';

const SANDBOX_STORAGE_KEY = 'tsow_local_sandbox_v1';
const LEGACY_SOCIAL_FIXTURE_IDS = new Set([
  'friend-sofia',
  'friend-lucas',
  'user-gabriel',
  'user-helena',
]);

export interface AppPersistedSandbox {
  profile: UserProfile;
  economy: EconomyState;
  journeyCompletions: Record<string, JourneyCompletion>;
  dailyGoalTarget: DailyGoalTarget;
  dailyGoalTargetNeedsSync: boolean;
  bookProgress: Record<string, BookProgressRecord>;
  studioProject: StudioProject;
  relations: FriendRelation[];
  speedBestWpm: number;
  raceBestScores: Array<{ mapId: string; wpm: number; rank: number; isBotMatch: boolean }>;
  nurseryBestScore: number;
  gardenProgress: StageProgressRecord;
  nurseryProgress: StageProgressRecord;
  rpgProgress: RpgProgressSnapshot;
  gameMetricsHistory: GameSessionRecord[];
}

function defaultStageProgress(): StageProgressRecord {
  return {
    completedStages: [],
    bestScoreByStage: {},
    highestStageIndex: 0,
  };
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
    dailyGoalTarget: DEFAULT_DAILY_GOAL_TARGET,
    dailyGoalTargetNeedsSync: false,
    bookProgress: {},
    studioProject: createDefaultStudioProject(),
    relations: [],
    speedBestWpm: 0,
    raceBestScores: [],
    nurseryBestScore: 0,
    gardenProgress: defaultStageProgress(),
    nurseryProgress: defaultStageProgress(),
    rpgProgress: createInitialRpgProgress(),
    gameMetricsHistory: [],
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
      dailyGoalTarget: isDailyGoalTarget(parsed.dailyGoalTarget)
        ? parsed.dailyGoalTarget
        : base.dailyGoalTarget,
      dailyGoalTargetNeedsSync: parsed.dailyGoalTargetNeedsSync === true,
      profile: {
        ...base.profile,
        ...parsed.profile,
        ageTierSelfDeclared: true,
        ageTierVerified: false,
      },
      economy: settleEnergy(
        {
          ...base.economy,
          ...parsed.economy,
          // Multipliers are authoritative only on the server; discard legacy demo queues.
          xpBoosterQueue: [],
          crystalBoosterQueue: [],
          ownedCosmeticIds: Array.isArray(parsed.economy?.ownedCosmeticIds)
            ? Array.from(new Set([...base.economy.ownedCosmeticIds, ...parsed.economy.ownedCosmeticIds]))
            : base.economy.ownedCosmeticIds,
          equippedCosmetics: {
            ...base.economy.equippedCosmetics,
            ...parsed.economy?.equippedCosmetics,
          },
        },
        now
      ),
      relations: Array.isArray(parsed.relations)
        ? parsed.relations.filter(
            (relation) =>
              relation &&
              typeof relation.userId === 'string' &&
              !LEGACY_SOCIAL_FIXTURE_IDS.has(relation.userId)
          )
        : [],
      gardenProgress: {
        ...base.gardenProgress,
        ...parsed.gardenProgress,
        completedStages: Array.isArray(parsed.gardenProgress?.completedStages)
          ? parsed.gardenProgress.completedStages
          : [],
        bestScoreByStage: parsed.gardenProgress?.bestScoreByStage ?? {},
      },
      nurseryProgress: {
        ...base.nurseryProgress,
        ...parsed.nurseryProgress,
        completedStages: Array.isArray(parsed.nurseryProgress?.completedStages)
          ? parsed.nurseryProgress.completedStages
          : [],
        bestScoreByStage: parsed.nurseryProgress?.bestScoreByStage ?? {},
      },
      rpgProgress: {
        ...base.rpgProgress,
        ...parsed.rpgProgress,
      },
      gameMetricsHistory: Array.isArray(parsed.gameMetricsHistory)
        ? parsed.gameMetricsHistory.slice(0, 25)
        : [],
    };
    const hasPersistedBoosters = [
      parsed.economy?.xpBoosterQueue,
      parsed.economy?.crystalBoosterQueue,
    ].some((queue) => Array.isArray(queue) && queue.length > 0);
    const hasLegacyRelations =
      Array.isArray(parsed.relations) && parsed.relations.length !== merged.relations.length;
    if (hasPersistedBoosters || hasLegacyRelations) saveLocalState(merged);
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

export function updateJourneyDailyGoalTarget(
  current: AppPersistedSandbox,
  target: DailyGoalTarget
): AppPersistedSandbox {
  const next = { ...current, dailyGoalTarget: target, dailyGoalTargetNeedsSync: true };
  saveLocalState(next);
  return next;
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

  let serverRpg = local.rpgProgress;
  try {
    const fetchedRpg = await apiRequest<RpgProgressSnapshot>('/rpg/progress', { method: 'GET' });
    if (fetchedRpg && typeof fetchedRpg.revision === 'number') {
      serverRpg = fetchedRpg;
    }
  } catch {
    // keep local fallback if user has not initialized server RPG record yet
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
      equippedCosmetics: {
        ...local.economy.equippedCosmetics,
        ...server.economy.equippedCosmetics,
      },
      revision: server.economy.revision,
    },
    rpgProgress: serverRpg,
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
        localDate: getLocalDateKey(Date.now()),
      },
    }).catch(() => {});
  }

  return {
    next,
    grantedXp: reward.grantedXp,
    grantedCrystals: reward.grantedCrystals,
  };
}

export function saveRpgProgressToState(
  current: AppPersistedSandbox,
  nextRpg: RpgProgressSnapshot,
  reward?: { xp: number; crystals: number; wpm: number; accuracy: number }
): { next: AppPersistedSandbox; grantedXp: number; grantedCrystals: number } {
  const settled = settleEnergy(current.economy, Date.now());
  const applied =
    reward && (reward.xp > 0 || reward.crystals > 0)
      ? applyValidatedReward(settled, reward.xp, reward.crystals)
      : { state: settled, grantedXp: 0, grantedCrystals: 0 };

  const next: AppPersistedSandbox = {
    ...current,
    economy: applied.state,
    rpgProgress: {
      ...nextRpg,
      revision: nextRpg.revision + 1,
    },
  };
  saveLocalState(next);

  if (current.profile.syncMode === 'server') {
    void apiRequest('/rpg/progress', {
      method: 'PUT',
      body: {
        selectedClass: nextRpg.selectedClass,
        difficulty: nextRpg.difficulty,
        chapterIndex: nextRpg.chapterIndex,
        areaIndex: nextRpg.areaIndex,
        xpTotal: nextRpg.xpTotal,
        unlockedSkills: nextRpg.unlockedSkills,
        completedQuests: nextRpg.completedQuests,
        defeatedBosses: nextRpg.defeatedBosses,
        bestWpm: Math.max(nextRpg.bestWpm, reward?.wpm ?? 0),
        bestAccuracy: Math.max(nextRpg.bestAccuracy, reward?.accuracy ?? 0),
        rewardClaimXp: reward?.xp ?? 0,
        rewardClaimCrystals: reward?.crystals ?? 0,
        expectedRevision: current.rpgProgress.revision,
      },
    }).catch(() => {});
  }

  return {
    next,
    grantedXp: applied.grantedXp,
    grantedCrystals: applied.grantedCrystals,
  };
}

export function recordGameSessionResult(
  current: AppPersistedSandbox,
  input: {
    gameKey: 'nursery' | 'rpg' | 'garden';
    stageOrChapterId: string;
    difficulty: string;
    outcome: 'victory' | 'gameover';
    score: number;
    wpm: number;
    accuracy: number;
    errors: number;
    rewardXp: number;
    rewardCrystals: number;
  }
): { next: AppPersistedSandbox; grantedXp: number; grantedCrystals: number } {
  const settled = settleEnergy(current.economy, Date.now());
  const won = input.outcome === 'victory';
  const applied = won
    ? applyValidatedReward(settled, input.rewardXp, input.rewardCrystals)
    : { state: settled, grantedXp: 0, grantedCrystals: 0 };

  const entry: GameSessionRecord = {
    id: `gs-${Date.now()}`,
    gameKey: input.gameKey,
    stageOrChapterId: input.stageOrChapterId,
    difficulty: input.difficulty,
    outcome: input.outcome,
    score: input.score,
    wpm: input.wpm,
    accuracy: input.accuracy,
    errors: input.errors,
    xpEarned: applied.grantedXp,
    crystalsEarned: applied.grantedCrystals,
    recordedAt: new Date().toISOString(),
  };

  const nextGardenProgress = (() => {
    if (input.gameKey !== 'garden') return current.gardenProgress;
    const prevBest = current.gardenProgress.bestScoreByStage[input.stageOrChapterId] ?? 0;
    const stageIdx = GARDEN_STAGES.findIndex((s) => s.id === input.stageOrChapterId);
    const completedSet = new Set(current.gardenProgress.completedStages);
    if (won) completedSet.add(input.stageOrChapterId);
    return {
      completedStages: Array.from(completedSet),
      bestScoreByStage: {
        ...current.gardenProgress.bestScoreByStage,
        [input.stageOrChapterId]: Math.max(prevBest, input.score),
      },
      highestStageIndex: won
        ? Math.max(current.gardenProgress.highestStageIndex, stageIdx + 1)
        : current.gardenProgress.highestStageIndex,
    };
  })();

  const nextNurseryProgress = (() => {
    if (input.gameKey !== 'nursery') return current.nurseryProgress;
    const prevBest = current.nurseryProgress.bestScoreByStage[input.stageOrChapterId] ?? 0;
    const stageIdx = NURSERY_STAGES.findIndex((s) => s.id === input.stageOrChapterId);
    const completedSet = new Set(current.nurseryProgress.completedStages);
    if (won) completedSet.add(input.stageOrChapterId);
    return {
      completedStages: Array.from(completedSet),
      bestScoreByStage: {
        ...current.nurseryProgress.bestScoreByStage,
        [input.stageOrChapterId]: Math.max(prevBest, input.score),
      },
      highestStageIndex: won
        ? Math.max(current.nurseryProgress.highestStageIndex, stageIdx + 1)
        : current.nurseryProgress.highestStageIndex,
    };
  })();

  const next: AppPersistedSandbox = {
    ...current,
    economy: applied.state,
    nurseryBestScore:
      input.gameKey === 'nursery'
        ? Math.max(current.nurseryBestScore, input.score)
        : current.nurseryBestScore,
    gardenProgress: nextGardenProgress,
    nurseryProgress: nextNurseryProgress,
    gameMetricsHistory: [entry, ...current.gameMetricsHistory].slice(0, 20),
  };
  saveLocalState(next);

  if (current.profile.syncMode === 'server') {
    void apiRequest('/games/sessions', {
      method: 'POST',
      body: {
        gameKey: input.gameKey,
        stageOrChapterId: input.stageOrChapterId,
        difficulty: input.difficulty,
        outcome: input.outcome,
        score: input.score,
        wpm: input.wpm,
        accuracy: input.accuracy,
        errors: input.errors,
        expectedRevision: current.economy.revision,
      },
    }).catch(() => {});
  }

  return {
    next,
    grantedXp: applied.grantedXp,
    grantedCrystals: applied.grantedCrystals,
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
  const res = purchaseCosmetic(
    settled,
    itemId,
    current.profile.ageTier,
    Object.keys(current.journeyCompletions).length
  );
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
