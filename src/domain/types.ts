export type AgeTier = 'under18' | 'adult';

export type SyncMode = 'server' | 'local_sandbox';

export interface JourneyLevel {
  id: string; // e.g. 'trilha-01-nivel-01'
  contentVersion: string; // e.g. '1.0.0'
  trackIndex: number; // 1..11
  levelIndex: number; // 1..5
  trackTitle: string;
  title: string;
  focusKeys: string[];
  typingTip: string;
  targetWpm: number;
  minAccuracy: number;
  promptText: string;
  rewardXp: number;
  rewardCrystals: number;
}

export interface JourneyCompletion {
  levelId: string;
  contentVersion: string;
  bestWpm: number;
  bestAccuracy: number;
  stars: 1 | 2 | 3;
  completedAt: string;
}

export interface BookChapter {
  id: string;
  title: string;
  excerpt: string;
}

export interface BookWork {
  id: string;
  title: string;
  author: string;
  year: number;
  difficulty: 'Iniciante' | 'Intermediário' | 'Avançado';
  chapters: BookChapter[];
}

export interface BookProgressRecord {
  bookId: string;
  chapterIndex: number;
  charOffset: number;
  bestWpm: number;
  bestAccuracy: number;
  completedChapters: string[];
  revision: number;
}

export const SPEED_DURATION_OPTIONS = [15, 30, 60, 120, 180, 300] as const;
export type SpeedDurationSec = (typeof SPEED_DURATION_OPTIONS)[number];
export type SpeedDifficulty = 'iniciante' | 'intermediario' | 'avancado' | 'codigo';
export type KeyboardRowFocus = 'todas' | 'meio' | 'cima' | 'baixo' | 'numeros';

export interface ReplaySample {
  elapsedMs: number;
  wpm: number;
  accuracy: number;
  correctChars: number;
  errorChars: number;
}

export interface TypingMetrics {
  wpm: number;
  rawWpm: number;
  accuracy: number;
  correctChars: number;
  errorChars: number;
  totalChars: number;
  elapsedMs: number;
  completed: boolean;
}

export interface BoosterItem {
  id: string;
  kind: 'xp' | 'crystals';
  multiplier: number; // Accepted factors are allowlisted by the server.
  remainingSeconds: number;
  sourceLabel: string;
}

export interface EconomyState {
  crystals: number;
  xp: number;
  energy: number;
  maxEnergy: number; // 20
  lastEnergyRegenAtMs: number;
  manualBoostActiveUntilMs: number | null;
  manualBoostGeneratedCount: number; // max +2 per 30-min boost
  manualBoostLastTickAtMs: number | null;
  xpBoosterQueue: BoosterItem[];
  crystalBoosterQueue: BoosterItem[];
  ownedCosmeticIds: string[];
  equippedCosmetics: {
    chassisId: string;
    paintId: string;
    wheelsId: string;
    avatarFrameId: string;
    nameEffectId: string;
    titleId: string;
  };
  revision: number;
}

export interface CosmeticItem {
  id: string;
  slot: 'chassis' | 'paint' | 'wheels' | 'avatarFrame' | 'nameEffect' | 'title';
  name: string;
  description: string;
  effectLabel: string;
  costCrystals: number;
  colorHex: string;
  authorTeam: 'Equipe TypeSmooth';
  journeyClearsRequired?: number;
}

export interface FriendRelation {
  userId: string;
  displayName: string;
  status: 'accepted' | 'pending_incoming' | 'pending_outgoing' | 'following';
  blocked: boolean;
}

export interface RaceMap {
  id: string;
  name: string;
  distanceMeters: number;
  difficulty: 'Iniciante' | 'Intermediário' | 'Avançado' | 'Especialista' | 'Lendário';
  beginnerAssist: boolean;
  description: string;
  wordPool: string[];
}

export interface RaceChatMessageInput {
  id: string;
  roomId: string;
  senderId: string;
  senderPseudonym: string;
  senderAgeTier: AgeTier;
  slotNumber: number;
  text: string;
  sentAtMs: number;
}

export interface RaceChatMessageForClient {
  id: string;
  roomId: string;
  slotNumber: number;
  senderDisplay: string;
  redacted: boolean;
  text: string | null;
  senderId: string | null;
  senderPseudonym: string | null;
  sentAtMs: number;
}

export interface ReportPayload {
  targetUserId: string | null;
  targetSlotNumber: number | null;
  roomId: string | null;
  category: 'linguagem_impropria' | 'assedio' | 'trapaca' | 'privacidade_menor';
  context: string;
}

export type StudioViewMode = '2d' | '2.5d' | '3d';

export interface StudioBlock {
  id: string;
  kind: 'pista' | 'torre' | 'arvore' | 'marco' | 'rampa';
  label: string;
  x: number;
  y: number;
  z: number;
  color: string;
  scale: number;
}

export interface StudioProject {
  id: string;
  title: string;
  visibility: 'private'; // private by default, no improvised public publishing
  activeMode: StudioViewMode;
  blocks: StudioBlock[];
  updatedAt: string;
  revision: number;
}

export interface UserProfile {
  userId: string;
  displayName: string;
  ageTier: AgeTier;
  ageTierSelfDeclared: boolean;
  ageTierVerified: false;
  syncMode: SyncMode;
  revision: number;
}

export interface StageProgressRecord {
  completedStages: string[];
  bestScoreByStage: Record<string, number>;
  highestStageIndex: number;
}

export interface GameSessionRecord {
  id: string;
  gameKey: 'nursery' | 'rpg' | 'garden';
  stageOrChapterId: string;
  difficulty: string;
  outcome: 'victory' | 'gameover';
  score: number;
  wpm: number;
  accuracy: number;
  errors: number;
  xpEarned: number;
  crystalsEarned: number;
  recordedAt: string;
}
