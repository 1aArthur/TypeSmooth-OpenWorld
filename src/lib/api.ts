const API_BASE =
  (typeof import.meta !== 'undefined' && import.meta.env?.PUBLIC_API_BASE_URL) || '/api';

export class ApiClientError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function getCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie
    .split('; ')
    .find((row) => row.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.split('=')[1]) : null;
}

export function newIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
    body?: unknown;
    idempotent?: boolean;
    signal?: AbortSignal;
  } = {}
): Promise<T> {
  const method = options.method ?? 'GET';
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  if (method !== 'GET') {
    const csrf = getCookie('tsow_csrf');
    if (csrf) headers['X-CSRF-Token'] = csrf;
    if (options.idempotent !== false) {
      headers['X-Idempotency-Key'] = newIdempotencyKey();
    }
  }

  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    credentials: 'include',
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    signal: options.signal,
  });

  if (!res.ok) {
    let code = 'HTTP_ERROR';
    let message = 'Não foi possível concluir a solicitação no servidor.';
    try {
      const data = await res.json();
      if (typeof data?.code === 'string') code = data.code;
      if (typeof data?.message === 'string') message = data.message;
    } catch {
      // ignore non-json error bodies without leaking internals
    }
    throw new ApiClientError(res.status, code, message);
  }

  if (res.status === 204) {
    return undefined as T;
  }
  const responseText = await res.text();
  if (!responseText) return undefined as T;
  try {
    return JSON.parse(responseText) as T;
  } catch {
    throw new ApiClientError(res.status, 'INVALID_RESPONSE', 'O servidor retornou uma resposta inválida.');
  }
}

export interface ServerSnapshot {
  profile: {
    userId: string;
    displayName: string;
    ageTier: 'under18' | 'adult';
    ageTierSelfDeclared: boolean;
    ageTierVerified: false;
    revision: number;
  };
  economy: {
    crystals: number;
    xp: number;
    energy: number;
    maxEnergy: number;
    manualBoostActiveUntilMs: number | null;
    manualBoostGeneratedCount: number;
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
  };
}

export async function fetchServerSession(): Promise<ServerSnapshot | null> {
  try {
    return await apiRequest<ServerSnapshot>('/auth/session', { method: 'GET' });
  } catch {
    return null;
  }
}

export interface DailyMissionSnapshot {
  localDate: string;
  dailyGoalTarget: 1 | 2 | 3 | 5;
  dailyGoalTargetConfigured: boolean;
  gamePlaytimeTargetMinutes: 0 | 5 | 10 | 15 | 30;
  gamePlaytimeTargetConfigured: boolean;
  completedJourneyLevelIds: string[];
  gamePlaySeconds: number;
}

export async function fetchDailyMissionSnapshot(
  localDate: string,
  options: { signal?: AbortSignal } = {}
): Promise<DailyMissionSnapshot> {
  const params = new URLSearchParams({ localDate });
  return apiRequest(`/missions/daily?${params.toString()}`, {
    method: 'GET',
    signal: options.signal,
  });
}

export function saveDailyGoalTarget(target: 1 | 2 | 3 | 5): Promise<void> {
  return apiRequest('/missions/daily-goal', { method: 'PUT', body: { target } });
}

export function saveDailyGamePlaytimeTarget(
  targetMinutes: 0 | 5 | 10 | 15 | 30
): Promise<void> {
  return apiRequest('/missions/playtime-goal', {
    method: 'PUT',
    body: { targetMinutes },
  });
}

export function saveDailyJourneyCompletions(payload: {
  localDate: string;
  levelIds: string[];
}): Promise<void> {
  return apiRequest('/missions/daily-completions', { method: 'POST', body: payload });
}

export function saveDailyGamePlaytime(payload: {
  localDate: string;
  deviceId: string;
  seconds: number;
}): Promise<void> {
  return apiRequest('/missions/playtime', { method: 'PUT', body: payload });
}

export interface SocialUser {
  userId: string;
  displayName: string;
  friendshipStatus: 'none' | 'outgoingPending' | 'incomingPending' | 'accepted';
  followStatus: 'none' | 'following' | 'follower' | 'mutual';
}

export interface SocialUserPage {
  items: SocialUser[];
  nextCursor: string | null;
}

export interface SocialBlock {
  userId: string;
  displayName: string;
}

export interface SocialBlockPage {
  items: SocialBlock[];
  nextCursor: string | null;
}

export type SocialRelationshipView =
  | 'friends'
  | 'incomingRequests'
  | 'outgoingRequests'
  | 'following'
  | 'followers';

export interface SocialProfileUpdate {
  userId: string;
  displayName: string;
  ageTier: 'under18' | 'adult';
  ageTierSelfDeclared: boolean;
  ageTierVerified: boolean;
  revision: number;
}

export async function updateProfileOnServer(payload: {
  displayName: string;
  ageTier: 'under18' | 'adult';
  expectedRevision: number;
}): Promise<SocialProfileUpdate> {
  return apiRequest('/profile', { method: 'PATCH', body: payload });
}

export async function fetchSocialUsers(
  query: string,
  options: { cursor?: string | null; signal?: AbortSignal } = {}
): Promise<SocialUserPage> {
  const cleanQuery = query.trim();
  const characterCount = Array.from(cleanQuery).length;
  if (characterCount < 2) {
    throw new Error('Digite pelo menos 2 caracteres para buscar pessoas.');
  }
  if (characterCount > 64) {
    throw new Error('A busca aceita no máximo 64 caracteres.');
  }
  const params = new URLSearchParams({ q: cleanQuery, limit: '20' });
  if (options.cursor) params.set('cursor', options.cursor);
  return apiRequest(`/social/users?${params.toString()}`, {
    method: 'GET',
    signal: options.signal,
  });
}

export async function fetchSocialRelationships(
  view: SocialRelationshipView,
  options: { cursor?: string | null; signal?: AbortSignal } = {}
): Promise<SocialUserPage> {
  const params = new URLSearchParams({ view, limit: '20' });
  if (options.cursor) params.set('cursor', options.cursor);
  return apiRequest(`/social/relationships?${params.toString()}`, {
    method: 'GET',
    signal: options.signal,
  });
}

export async function fetchSocialBlocks(
  options: { cursor?: string | null; signal?: AbortSignal } = {}
): Promise<SocialBlockPage> {
  const params = new URLSearchParams({ limit: '20' });
  if (options.cursor) params.set('cursor', options.cursor);
  return apiRequest(`/social/blocks?${params.toString()}`, {
    method: 'GET',
    signal: options.signal,
  });
}

export function sendFriendRequest(peerId: string): Promise<unknown> {
  return apiRequest('/social/friend-requests', { method: 'POST', body: { peerId } });
}

export function acceptFriendRequest(peerId: string): Promise<unknown> {
  return apiRequest(`/social/friend-requests/${encodeURIComponent(peerId)}/accept`, {
    method: 'POST',
  });
}

export function declineFriendRequest(peerId: string): Promise<unknown> {
  return apiRequest(`/social/friend-requests/${encodeURIComponent(peerId)}/decline`, {
    method: 'POST',
  });
}

export function cancelFriendRequest(peerId: string): Promise<unknown> {
  return apiRequest(`/social/friend-requests/${encodeURIComponent(peerId)}`, {
    method: 'DELETE',
  });
}

export function removeFriend(peerId: string): Promise<unknown> {
  return apiRequest(`/social/friends/${encodeURIComponent(peerId)}`, {
    method: 'DELETE',
  });
}

export function followUser(peerId: string): Promise<unknown> {
  return apiRequest('/social/follows', { method: 'POST', body: { peerId } });
}

export function unfollowUser(peerId: string): Promise<unknown> {
  return apiRequest(`/social/follows/${encodeURIComponent(peerId)}`, {
    method: 'DELETE',
  });
}

export function blockUserOnServer(targetUserId: string): Promise<{ blocked: true }> {
  return apiRequest('/social/blocks', {
    method: 'POST',
    body: { targetUserId },
  });
}

export function unblockUserOnServer(peerId: string): Promise<unknown> {
  return apiRequest(`/social/blocks/${encodeURIComponent(peerId)}`, {
    method: 'DELETE',
  });
}

export interface SocialEmojiAck {
  messageId: string;
  accepted: true;
  sentAtMs: number;
}

export interface SocialEmojiReceivedEvent {
  type: 'emoji.received';
  messageId: string;
  sender: { userId: string; displayName: string };
  emoji: string;
  sentAtMs: number;
}

export function isValidEmojiSequence(value: string): boolean {
  if (!value || new TextEncoder().encode(value).byteLength > 64) return false;
  const segments = new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(value);
  if (Array.from(segments).length !== 1) return false;

  const allowedCodePoint = /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|\p{Emoji_Modifier}|\uFE0F|\uFE0E|\u200D|\u20E3|[\u{E0020}-\u{E007E}\u{E007F}]|[#*0-9])$/u;
  const onlyEmojiParts = Array.from(value).every((part) => allowedCodePoint.test(part));
  const isFlag = /^\p{Regional_Indicator}{2}$/u.test(value);
  const isKeycap = /^[#*0-9]\uFE0F?\u20E3$/u.test(value);
  const hasEmojiBase = /\p{Extended_Pictographic}/u.test(value);
  return onlyEmojiParts && (hasEmojiBase || isFlag || isKeycap);
}

export function parseSocialEmojiEvent(value: unknown): SocialEmojiReceivedEvent | null {
  if (!value || typeof value !== 'object') return null;
  const event = value as Partial<SocialEmojiReceivedEvent>;
  if (
    event.type !== 'emoji.received' ||
    typeof event.messageId !== 'string' ||
    !event.sender ||
    typeof event.sender.userId !== 'string' ||
    typeof event.sender.displayName !== 'string' ||
    typeof event.sentAtMs !== 'number' ||
    typeof event.emoji !== 'string' ||
    !isValidEmojiSequence(event.emoji)
  ) {
    return null;
  }
  return event as SocialEmojiReceivedEvent;
}

export function createSocialEmojiChatSocket(): WebSocket {
  if (typeof window === 'undefined' || typeof WebSocket === 'undefined') {
    throw new Error('O chat em tempo real não está disponível neste ambiente.');
  }
  const base = new URL(API_BASE, window.location.href);
  const socketUrl = new URL('/ws/social/emoji-chat', base.origin);
  socketUrl.protocol = base.protocol === 'https:' ? 'wss:' : 'ws:';
  return new WebSocket(socketUrl);
}

export async function sendSocialEmoji(
  recipientId: string,
  emoji: string
): Promise<SocialEmojiAck> {
  if (!isValidEmojiSequence(emoji)) {
    throw new Error('Escolha exatamente um emoji (máximo de 64 bytes).');
  }
  const ack = await apiRequest<SocialEmojiAck>('/social/emoji-chat', {
    method: 'POST',
    body: { recipientId, emoji },
  });
  if (!ack || ack.accepted !== true || typeof ack.messageId !== 'string') {
    throw new Error('O servidor não confirmou o envio do emoji.');
  }
  return ack;
}

export async function submitReportToServer(payload: {
  targetUserId: string | null;
  targetSlotNumber: number | null;
  roomId: string | null;
  category: string;
  context: string;
}): Promise<{ reportId: string; recordedAt: string }> {
  return apiRequest('/social/reports', {
    method: 'POST',
    body: payload,
  });
}
