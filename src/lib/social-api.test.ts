import test from 'node:test';
import assert from 'node:assert/strict';
import {
  acceptFriendRequest,
  blockUserOnServer,
  cancelFriendRequest,
  declineFriendRequest,
  fetchSocialRelationships,
  fetchSocialUsers,
  followUser,
  isValidEmojiSequence,
  parseSocialEmojiEvent,
  removeFriend,
  sendFriendRequest,
  sendSocialEmoji,
  unblockUserOnServer,
  unfollowUser,
} from './api.ts';
import { createHydrationSafeState, loadLocalState } from './store.ts';

const originalFetch = globalThis.fetch;
const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');

test('busca social aplica mínimo de caracteres e usa paginação com limite 20', async () => {
  let requestedUrl = '';
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    requestedUrl = String(input);
    return new Response(JSON.stringify({ items: [], nextCursor: null }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  await assert.rejects(fetchSocialUsers(' a '), /pelo menos 2 caracteres/);
  await assert.rejects(fetchSocialUsers('a'.repeat(65)), /no máximo 64 caracteres/);
  await fetchSocialUsers(' João ', { cursor: 'cursor/next' });
  const url = new URL(requestedUrl, 'http://localhost');
  assert.equal(url.pathname, '/api/social/users');
  assert.equal(url.searchParams.get('q'), 'João');
  assert.equal(url.searchParams.get('limit'), '20');
  assert.equal(url.searchParams.get('cursor'), 'cursor/next');

  globalThis.fetch = originalFetch;
});

test('mutações usam rota específica, CSRF, idempotência e credenciais', async () => {
  let requestUrl = '';
  let requestInit: RequestInit | undefined;
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: { cookie: 'other=x; tsow_csrf=csrf%20token' },
  });
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    requestUrl = String(input);
    requestInit = init;
    return new Response(JSON.stringify({ accepted: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  await acceptFriendRequest('id/with space');
  assert.equal(requestUrl, '/api/social/friend-requests/id%2Fwith%20space/accept');
  assert.equal(requestInit?.method, 'POST');
  assert.equal(requestInit?.credentials, 'include');
  const headers = requestInit?.headers as Record<string, string>;
  assert.equal(headers['X-CSRF-Token'], 'csrf token');
  assert.ok(headers['X-Idempotency-Key']);

  globalThis.fetch = originalFetch;
  if (originalDocument) Object.defineProperty(globalThis, 'document', originalDocument);
  else delete (globalThis as { document?: Document }).document;
});

test('listas sociais chamam os endpoints e filtros do contrato', async () => {
  let requestedUrl = '';
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    requestedUrl = String(input);
    return new Response(JSON.stringify({ items: [], nextCursor: null }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  await fetchSocialRelationships('incomingRequests', { cursor: 'c1' });
  const url = new URL(requestedUrl, 'http://localhost');
  assert.equal(url.pathname, '/api/social/relationships');
  assert.equal(url.searchParams.get('view'), 'incomingRequests');
  assert.equal(url.searchParams.get('limit'), '20');
  assert.equal(url.searchParams.get('cursor'), 'c1');

  globalThis.fetch = originalFetch;
});

test('ações de amizade, seguimento e bloqueio usam os endpoints e métodos contratados', async () => {
  const requests: Array<{ url: string; method: string; body?: string }> = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    requests.push({
      url: String(input),
      method: String(init?.method ?? 'GET'),
      body: init?.body === undefined ? undefined : String(init.body),
    });
    return new Response(null, { status: 200 });
  }) as typeof fetch;

  await sendFriendRequest('peer-1');
  await declineFriendRequest('peer-1');
  await cancelFriendRequest('peer-1');
  await removeFriend('peer-1');
  await followUser('peer-1');
  await unfollowUser('peer-1');
  await blockUserOnServer('peer-1');
  await unblockUserOnServer('peer-1');

  assert.deepEqual(requests, [
    { url: '/api/social/friend-requests', method: 'POST', body: '{"peerId":"peer-1"}' },
    { url: '/api/social/friend-requests/peer-1/decline', method: 'POST', body: undefined },
    { url: '/api/social/friend-requests/peer-1', method: 'DELETE', body: undefined },
    { url: '/api/social/friends/peer-1', method: 'DELETE', body: undefined },
    { url: '/api/social/follows', method: 'POST', body: '{"peerId":"peer-1"}' },
    { url: '/api/social/follows/peer-1', method: 'DELETE', body: undefined },
    { url: '/api/social/blocks', method: 'POST', body: '{"targetUserId":"peer-1"}' },
    { url: '/api/social/blocks/peer-1', method: 'DELETE', body: undefined },
  ]);

  globalThis.fetch = originalFetch;
});

test('chat aceita uma sequência emoji e rejeita texto, múltiplos emojis e payload acima de 64 bytes', async () => {
  assert.equal(isValidEmojiSequence('👨‍👩‍👧‍👦'), true);
  assert.equal(isValidEmojiSequence('🇧🇷'), true);
  assert.equal(isValidEmojiSequence('1️⃣'), true);
  assert.equal(isValidEmojiSequence('🙂 texto'), false);
  assert.equal(isValidEmojiSequence('🙂🙂'), false);
  assert.equal(isValidEmojiSequence('a'), false);
  assert.equal(isValidEmojiSequence('👨‍👩‍👧‍👦'.repeat(3)), false);

  let requestBody = '';
  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    requestBody = String(init?.body ?? '');
    return new Response(JSON.stringify({ messageId: 'm-1', accepted: true, sentAtMs: 123 }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  const result = await sendSocialEmoji('friend-1', '👨‍👩‍👧‍👦');
  assert.equal(result.messageId, 'm-1');
  assert.deepEqual(JSON.parse(requestBody), { recipientId: 'friend-1', emoji: '👨‍👩‍👧‍👦' });
  await assert.rejects(sendSocialEmoji('friend-1', 'Oi'), /exatamente um emoji/);

  globalThis.fetch = originalFetch;
});

test('evento recebido pelo WebSocket é validado antes de chegar à interface', () => {
  const valid = parseSocialEmojiEvent({
    type: 'emoji.received',
    messageId: 'm-2',
    sender: { userId: 'friend-1', displayName: 'Bia' },
    emoji: '👋',
    sentAtMs: 456,
  });
  assert.equal(valid?.sender.userId, 'friend-1');
  assert.equal(parseSocialEmojiEvent({ type: 'emoji.received', emoji: 'texto' }), null);
});

test('sandbox novo não inclui fixtures sociais e dados antigos removem somente os quatro IDs conhecidos', () => {
  assert.deepEqual(createHydrationSafeState().relations, []);
  const storage = new Map<string, string>();
  storage.set('tsow_local_sandbox_v1', JSON.stringify({
    relations: [
      { userId: 'friend-sofia', displayName: 'Sofia L.', status: 'accepted', blocked: false },
      { userId: 'friend-lucas', displayName: 'Lucas M.', status: 'accepted', blocked: false },
      { userId: 'user-gabriel', displayName: 'Gabriel R.', status: 'pending_incoming', blocked: false },
      { userId: 'user-helena', displayName: 'Helena T.', status: 'following', blocked: false },
      { userId: 'real-peer', displayName: 'Pessoa real', status: 'accepted', blocked: false },
    ],
  }));
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      localStorage: {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => storage.set(key, value),
      },
    },
  });

  const state = loadLocalState();
  assert.deepEqual(state.relations.map((relation) => relation.userId), ['real-peer']);
  const migrated = JSON.parse(storage.get('tsow_local_sandbox_v1') ?? '{}');
  assert.deepEqual(migrated.relations.map((relation: { userId: string }) => relation.userId), ['real-peer']);

  delete (globalThis as { window?: Window }).window;
  globalThis.fetch = originalFetch;
  if (originalDocument) Object.defineProperty(globalThis, 'document', originalDocument);
  else delete (globalThis as { document?: Document }).document;
});
