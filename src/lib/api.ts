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
  return (await res.json()) as T;
}

export interface ServerSnapshot {
  profile: {
    userId: string;
    displayName: string;
    ageTier: 'under18' | 'adult';
    ageTierSelfDeclared: true;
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

export async function blockUserOnServer(targetUserId: string): Promise<{ blocked: true }> {
  return apiRequest('/social/blocks', {
    method: 'POST',
    body: { targetUserId },
  });
}
