import { For, Show, createEffect, createMemo, createSignal, onSettled } from 'solid-js';
import { ALLOWED_PRIVATE_EMOJIS, canUsePrivateEmojiChat } from '../domain/privacy.ts';
import type { AgeTier } from '../domain/types.ts';
import {
  acceptFriendRequest,
  ApiClientError,
  blockUserOnServer,
  cancelFriendRequest,
  createSocialEmojiChatSocket,
  declineFriendRequest,
  fetchServerSession,
  fetchSocialBlocks,
  fetchSocialRelationships,
  fetchSocialUsers,
  followUser,
  isValidEmojiSequence,
  parseSocialEmojiEvent,
  removeFriend,
  sendFriendRequest,
  sendSocialEmoji,
  submitReportToServer,
  unfollowUser,
  unblockUserOnServer,
  updateProfileOnServer,
  type SocialBlock,
  type SocialRelationshipView,
  type SocialUser,
  type SocialUserPage,
  type SocialBlockPage,
} from '../lib/api.ts';
import {
  createHydrationSafeState,
  loadLocalState,
  saveLocalState,
  type AppPersistedSandbox,
} from '../lib/store.ts';

type SocialView = 'search' | SocialRelationshipView | 'blocks';
type SocialAction =
  | 'request'
  | 'accept'
  | 'decline'
  | 'cancel'
  | 'removeFriend'
  | 'follow'
  | 'unfollow'
  | 'block'
  | 'unblock';
type ChatMessage = {
  messageId: string;
  peerId: string;
  displayName: string;
  emoji: string;
  sentAtMs: number;
  direction: 'sent' | 'received';
};

const VIEW_TABS: Array<{ id: SocialView; label: string }> = [
  { id: 'friends', label: 'Amigos' },
  { id: 'incomingRequests', label: 'Recebidos' },
  { id: 'outgoingRequests', label: 'Enviados' },
  { id: 'following', label: 'Seguindo' },
  { id: 'followers', label: 'Seguidores' },
  { id: 'blocks', label: 'Bloqueados' },
];

function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiClientError) return error.message;
  if (error instanceof Error && !(error instanceof TypeError)) return error.message;
  return fallback;
}

function friendshipLabel(user: SocialUser): string {
  switch (user.friendshipStatus) {
    case 'accepted':
      return 'Amigo';
    case 'incomingPending':
      return 'Convite recebido';
    case 'outgoingPending':
      return 'Convite enviado';
    default:
      return 'Ainda não são amigos';
  }
}

function followLabel(user: SocialUser): string {
  switch (user.followStatus) {
    case 'mutual':
      return 'Vocês se seguem';
    case 'following':
      return 'Você segue esta pessoa';
    case 'follower':
      return 'Esta pessoa segue você';
    default:
      return 'Sem relação de seguimento';
  }
}

export default function SocialApp() {
  const [appState, setAppState] = createSignal<AppPersistedSandbox>(createHydrationSafeState());
  const [nameInput, setNameInput] = createSignal<string>(appState().profile.displayName);
  const [ageTier, setAgeTier] = createSignal<AgeTier>(appState().profile.ageTier);
  const [profileNotice, setProfileNotice] = createSignal<string | null>(null);
  const [activeView, setActiveView] = createSignal<SocialView>('friends');
  const [relationshipPage, setRelationshipPage] = createSignal<SocialUserPage>({ items: [], nextCursor: null });
  const [blockedPage, setBlockedPage] = createSignal<SocialBlockPage>({ items: [], nextCursor: null });
  const [friendsForChat, setFriendsForChat] = createSignal<SocialUser[]>([]);
  const [selectedChatFriendId, setSelectedChatFriendId] = createSignal('');
  const [selectedReportUserId, setSelectedReportUserId] = createSignal('');
  const [query, setQuery] = createSignal('');
  const [lastSearchQuery, setLastSearchQuery] = createSignal('');
  const [loading, setLoading] = createSignal(true);
  const [listError, setListError] = createSignal<string | null>(null);
  const [actionNotice, setActionNotice] = createSignal<string | null>(null);
  const [pendingAction, setPendingAction] = createSignal<string | null>(null);
  const [chatMessages, setChatMessages] = createSignal<ChatMessage[]>([]);
  const [chatInput, setChatInput] = createSignal('');
  const [chatNotice, setChatNotice] = createSignal<string | null>(null);
  const [chatConnection, setChatConnection] = createSignal('Conectando ao chat…');
  const [chatReconnectVersion, setChatReconnectVersion] = createSignal(0);
  const [reportText, setReportText] = createSignal('');
  const [safetyStatus, setSafetyStatus] = createSignal<string | null>(null);

  const hasServerSession = createMemo(() => appState().profile.syncMode === 'server');
  const canEmojiChat = createMemo(() => {
    const profile = appState().profile;
    return hasServerSession() && canUsePrivateEmojiChat(profile.ageTier, profile.ageTierSelfDeclared);
  });
  const activeChatFriend = createMemo(() =>
    friendsForChat().find((friend) => friend.userId === selectedChatFriendId()) ?? null
  );
  const activeChatMessages = createMemo(() =>
    chatMessages().filter((message) => message.peerId === selectedChatFriendId())
  );

  onSettled(() => {
    void initializeSocial();
  });

  async function initializeSocial() {
    const cached = loadLocalState();
    const local: AppPersistedSandbox = {
      ...cached,
      profile: { ...cached.profile, syncMode: 'local_sandbox' },
    };
    setAppState(local);
    setNameInput(local.profile.displayName);
    setAgeTier(local.profile.ageTier);

    const session = await fetchServerSession();
    if (session) {
      setAppState((current) => ({
        ...current,
        profile: { ...session.profile, syncMode: 'server' },
      }));
      setNameInput(session.profile.displayName);
      setAgeTier(session.profile.ageTier);
    }
    setLoading(false);
    await loadView('friends');
  }

  async function loadView(view: SocialView, cursor: string | null = null, append = false): Promise<boolean> {
    if (loading()) return false;
    if (view === 'search' && !canEmojiChat()) {
      setListError(
        hasServerSession()
          ? !appState().profile.ageTierSelfDeclared
            ? 'Confirme sua faixa etária no perfil antes de usar a busca social.'
            : 'A busca aberta está indisponível para contas menores de 18 anos.'
          : 'Entre na sua conta para acessar a busca social.'
      );
      setActiveView(view);
      return false;
    }
    if (view === 'search' && Array.from(lastSearchQuery().trim()).length < 2) {
      setListError('Digite pelo menos 2 caracteres para buscar pessoas.');
      setActiveView(view);
      return false;
    }

    setActiveView(view);
    setLoading(true);
    setListError(null);
    setActionNotice(null);
    try {
      if (view === 'blocks') {
        const page = await fetchSocialBlocks({ cursor });
        setBlockedPage((current) => ({
          items: append ? [...current.items, ...page.items] : page.items,
          nextCursor: page.nextCursor,
        }));
      } else {
        const page = view === 'search'
          ? await fetchSocialUsers(lastSearchQuery(), { cursor })
          : await fetchSocialRelationships(view, { cursor });
        setRelationshipPage((current) => ({
          items: append ? [...current.items, ...page.items] : page.items,
          nextCursor: page.nextCursor,
        }));
        if (view === 'friends') {
          const nextFriends = append ? [...friendsForChat(), ...page.items] : page.items;
          setFriendsForChat(nextFriends);
          setSelectedChatFriendId((selected) =>
            nextFriends.some((friend) => friend.userId === selected)
              ? selected
              : nextFriends[0]?.userId ?? ''
          );
          setSelectedReportUserId((selected) =>
            nextFriends.some((friend) => friend.userId === selected)
              ? selected
              : nextFriends[0]?.userId ?? ''
          );
        }
      }
      return true;
    } catch (error) {
      setListError(getErrorMessage(error, 'Não foi possível carregar os dados sociais do servidor.'));
      return false;
    } finally {
      setLoading(false);
    }
  }

  async function refreshCurrentView(): Promise<boolean> {
    if (activeView() === 'search') return loadView('search');
    return loadView(activeView());
  }

  async function handleSearchSubmit(event: SubmitEvent) {
    event.preventDefault();
    const cleanQuery = query().trim();
    const queryCharacterCount = Array.from(cleanQuery).length;
    if (queryCharacterCount < 2) {
      setActiveView('search');
      setListError('Digite pelo menos 2 caracteres para buscar pessoas.');
      return;
    }
    if (queryCharacterCount > 64) {
      setActiveView('search');
      setListError('A busca aceita no máximo 64 caracteres.');
      return;
    }
    if (!canEmojiChat()) {
      setActiveView('search');
      setListError(
        hasServerSession()
          ? !appState().profile.ageTierSelfDeclared
            ? 'Confirme sua faixa etária no perfil antes de usar a busca social.'
            : 'A busca aberta está indisponível para contas menores de 18 anos.'
          : 'Entre na sua conta para acessar a busca social.'
      );
      return;
    }
    setLastSearchQuery(cleanQuery);
    await loadView('search');
  }

  async function handleTabChange(view: SocialView) {
    if (view === 'search') {
      setActiveView(view);
      setListError(null);
      if (!lastSearchQuery()) setRelationshipPage({ items: [], nextCursor: null });
      return;
    }
    await loadView(view);
  }

  async function performAction(action: SocialAction, user: SocialUser | SocialBlock) {
    if (pendingAction()) return;
    setPendingAction(`${action}:${user.userId}`);
    setActionNotice(null);
    try {
      switch (action) {
        case 'request':
          await sendFriendRequest(user.userId);
          break;
        case 'accept':
          await acceptFriendRequest(user.userId);
          break;
        case 'decline':
          await declineFriendRequest(user.userId);
          break;
        case 'cancel':
          await cancelFriendRequest(user.userId);
          break;
        case 'removeFriend':
          await removeFriend(user.userId);
          break;
        case 'follow':
          await followUser(user.userId);
          break;
        case 'unfollow':
          await unfollowUser(user.userId);
          break;
        case 'block':
          await blockUserOnServer(user.userId);
          break;
        case 'unblock':
          await unblockUserOnServer(user.userId);
          break;
      }
      const refreshed = await refreshCurrentView();
      setActionNotice(
        refreshed
          ? 'Ação confirmada pelo servidor e lista atualizada.'
          : 'Ação confirmada pelo servidor, mas a lista não pôde ser atualizada. Tente atualizar.'
      );
    } catch (error) {
      setActionNotice(getErrorMessage(error, 'A ação não foi confirmada pelo servidor; nada foi alterado nesta tela.'));
    } finally {
      setPendingAction(null);
    }
  }

  async function handleProfileSave(event: SubmitEvent) {
    event.preventDefault();
    const cleanName = nameInput().trim();
    if (Array.from(cleanName).length < 2 || Array.from(cleanName).length > 32) {
      setProfileNotice('O nome público precisa ter entre 2 e 32 caracteres.');
      return;
    }
    setProfileNotice('Salvando perfil no servidor…');
    try {
      const updated = await updateProfileOnServer({
        displayName: cleanName,
        ageTier: ageTier(),
        expectedRevision: appState().profile.revision,
      });
      const next: AppPersistedSandbox = {
        ...appState(),
        profile: {
          userId: updated.userId,
          displayName: updated.displayName,
          ageTier: updated.ageTier,
          ageTierSelfDeclared: updated.ageTierSelfDeclared,
          ageTierVerified: false,
          revision: updated.revision,
          syncMode: 'server',
        },
      };
      saveLocalState(next);
      setAppState(next);
      setNameInput(updated.displayName);
      setAgeTier(updated.ageTier);
      setProfileNotice('Perfil confirmado pelo servidor.');
      if (updated.ageTier === 'under18') {
        setQuery('');
        setLastSearchQuery('');
        if (activeView() === 'search') {
          setRelationshipPage({ items: [], nextCursor: null });
          setActiveView('friends');
          void loadView('friends');
        }
      }
    } catch (error) {
      setProfileNotice(getErrorMessage(error, 'O servidor não confirmou a alteração do perfil.'));
    }
  }

  async function sendEmoji(emoji: string) {
    const friend = activeChatFriend();
    if (!canEmojiChat()) {
      setChatNotice(
        !hasServerSession()
          ? 'Entre na sua conta para usar o chat privado.'
          : !appState().profile.ageTierSelfDeclared
            ? 'Confirme sua faixa etária no perfil para habilitar o chat privado.'
            : 'Chat privado 1:1 está bloqueado para menores de 18 anos.'
      );
      return;
    }
    if (!friend || friend.friendshipStatus !== 'accepted') {
      setChatNotice('Escolha uma amizade aceita para iniciar o chat.');
      return;
    }
    if (!isValidEmojiSequence(emoji)) {
      setChatNotice('Digite exatamente um emoji válido; texto livre não é aceito.');
      return;
    }

    setChatNotice('Enviando emoji ao servidor…');
    try {
      const ack = await sendSocialEmoji(friend.userId, emoji);
      setChatMessages((messages) => [
        ...messages.slice(-49),
        {
          messageId: ack.messageId,
          peerId: friend.userId,
          displayName: appState().profile.displayName,
          emoji,
          sentAtMs: ack.sentAtMs,
          direction: 'sent',
        },
      ]);
      setChatInput('');
      setChatNotice('Envio confirmado. As mensagens são efêmeras e não ficam salvas no histórico.');
    } catch (error) {
      setChatNotice(getErrorMessage(error, 'Não foi possível confirmar o envio; a mensagem não foi exibida como enviada.'));
    }
  }

  async function handleChatSubmit(event: SubmitEvent) {
    event.preventDefault();
    await sendEmoji(chatInput());
  }

  createEffect(
    () => ({
      allowed: canEmojiChat(),
      attempt: chatReconnectVersion(),
      hasSession: hasServerSession(),
      ageTierSelfDeclared: appState().profile.ageTierSelfDeclared,
    }),
    (connection) => {
      if (!connection.allowed) {
        setChatMessages([]);
        setChatInput('');
        setChatConnection(
          !connection.hasSession
            ? 'Entre na sua conta para conectar ao chat.'
            : !connection.ageTierSelfDeclared
              ? 'Chat fechado até confirmar a faixa etária no perfil.'
              : 'Chat privado indisponível para esta faixa etária.'
        );
        return;
      }
      if (typeof window === 'undefined') return;

      let socket: WebSocket;
      try {
        setChatConnection('Conectando ao chat efêmero…');
        socket = createSocialEmojiChatSocket();
      } catch {
        setChatConnection('Chat em tempo real indisponível neste ambiente.');
        return;
      }

      let active = true;
      socket.addEventListener('open', () => {
        if (active) setChatConnection('Conectado · sem histórico persistente');
      });
      socket.addEventListener('error', () => {
        if (active) setChatConnection('Não foi possível conectar ao chat em tempo real.');
      });
      socket.addEventListener('close', () => {
        if (active) setChatConnection('Chat desconectado. Você pode tentar reconectar.');
      });
      socket.addEventListener('message', (event) => {
        try {
          const parsed = parseSocialEmojiEvent(JSON.parse(String(event.data)));
          if (!active || !parsed || !friendsForChat().some((friend) => friend.userId === parsed.sender.userId)) return;
          setChatMessages((messages) => [
            ...messages.slice(-49),
            {
              messageId: parsed.messageId,
              peerId: parsed.sender.userId,
              displayName: parsed.sender.displayName,
              emoji: parsed.emoji,
              sentAtMs: parsed.sentAtMs,
              direction: 'received',
            },
          ]);
        } catch {
          // Ignore malformed or non-JSON socket frames; never render untrusted payloads.
        }
      });
      return () => {
        active = false;
        socket.close();
      };
    }
  );

  async function handleReportSubmit(event: SubmitEvent) {
    event.preventDefault();
    const targetUserId = selectedReportUserId();
    const context = reportText().trim();
    if (!targetUserId) {
      setSafetyStatus('Carregue amigos do servidor para escolher o alvo da denúncia.');
      return;
    }
    if (context.length < 4 || context.length > 280) {
      setSafetyStatus('Descreva o contexto da denúncia entre 4 e 280 caracteres.');
      return;
    }
    setSafetyStatus('Registrando denúncia no servidor…');
    try {
      const response = await submitReportToServer({
        targetUserId,
        targetSlotNumber: null,
        roomId: null,
        category: 'privacidade_menor',
        context,
      });
      setReportText('');
      setSafetyStatus(`Denúncia #${response.reportId} confirmada pelo servidor.`);
    } catch (error) {
      setSafetyStatus(getErrorMessage(error, 'O servidor não confirmou a denúncia.'));
    }
  }

  function renderUserActions(user: SocialUser) {
    return (
      <div class="flex flex-wrap gap-2">
        <Show when={user.friendshipStatus === 'none'}>
          <button type="button" disabled={!!pendingAction()} onClick={() => void performAction('request', user)} class="px-3 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50">Adicionar amigo</button>
        </Show>
        <Show when={user.friendshipStatus === 'outgoingPending'}>
          <button type="button" disabled={!!pendingAction()} onClick={() => void performAction('cancel', user)} class="px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold disabled:opacity-50">Cancelar convite</button>
        </Show>
        <Show when={user.friendshipStatus === 'incomingPending'}>
          <button type="button" disabled={!!pendingAction()} onClick={() => void performAction('accept', user)} class="px-3 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50">Aceitar</button>
          <button type="button" disabled={!!pendingAction()} onClick={() => void performAction('decline', user)} class="px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold disabled:opacity-50">Recusar</button>
        </Show>
        <Show when={user.friendshipStatus === 'accepted'}>
          <button type="button" disabled={!!pendingAction()} onClick={() => { setSelectedChatFriendId(user.userId); setChatNotice(null); }} class="px-3 py-2 rounded-lg bg-indigo-700 text-white text-xs font-semibold disabled:opacity-50">Abrir chat</button>
          <button type="button" disabled={!!pendingAction()} onClick={() => void performAction('removeFriend', user)} class="px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold disabled:opacity-50">Remover amizade</button>
        </Show>
        <Show when={user.followStatus === 'following' || user.followStatus === 'mutual'}>
          <button type="button" disabled={!!pendingAction()} onClick={() => void performAction('unfollow', user)} class="px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold disabled:opacity-50">Deixar de seguir</button>
        </Show>
        <Show when={user.followStatus === 'none' || user.followStatus === 'follower'}>
          <button type="button" disabled={!!pendingAction()} onClick={() => void performAction('follow', user)} class="px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold disabled:opacity-50">Seguir</button>
        </Show>
        <button type="button" disabled={!!pendingAction()} onClick={() => void performAction('block', user)} class="px-3 py-2 rounded-lg border border-red-200 text-red-700 text-xs font-semibold disabled:opacity-50">Bloquear</button>
      </div>
    );
  }

  const visibleRelationshipItems = createMemo(() => relationshipPage().items);

  return (
    <div class="space-y-6">
      <header class="rounded-2xl border border-slate-200 bg-gradient-to-r from-indigo-50 to-emerald-50 p-6">
        <p class="text-xs font-bold uppercase tracking-wide text-indigo-800">Comunidade TypeSmooth</p>
        <h2 class="mt-1 text-2xl font-bold text-slate-900">Amizades e chat</h2>
        <p class="mt-2 max-w-3xl text-sm text-slate-700">Busque pessoas, gerencie convites e converse com amigos aceitos usando somente emojis. Relações e mensagens vêm do servidor; nenhum usuário de demonstração é exibido.</p>
      </header>

      <div class="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <section class="space-y-4 xl:col-span-7" aria-labelledby="social-list-title">
          <div class="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 id="social-list-title" class="text-lg font-bold text-slate-900">Pessoas</h3>
            <nav class="mt-4 flex flex-wrap gap-2" aria-label="Visualizações sociais">
              <button type="button" aria-pressed={activeView() === 'search' ? 'true' : 'false'} onClick={() => void handleTabChange('search')} class={`rounded-full border px-3 py-2 text-xs font-semibold ${activeView() === 'search' ? 'border-indigo-700 bg-indigo-700 text-white' : 'border-slate-300 text-slate-700'}`}>Buscar</button>
              <For each={VIEW_TABS}>{(tab) => (
                <button type="button" aria-pressed={activeView() === tab.id ? 'true' : 'false'} onClick={() => void handleTabChange(tab.id)} class={`rounded-full border px-3 py-2 text-xs font-semibold ${activeView() === tab.id ? 'border-indigo-700 bg-indigo-700 text-white' : 'border-slate-300 text-slate-700'}`}>{tab.label}</button>
              )}</For>
            </nav>

            <Show when={activeView() === 'search'}>
              <form onSubmit={handleSearchSubmit} class="mt-4 flex flex-col gap-2 sm:flex-row">
                <label class="sr-only" for="social-search">Buscar pelo nome público</label>
                <input id="social-search" type="search" maxlength="64" value={query()} onInput={(event) => setQuery(event.currentTarget.value)} placeholder="Nome público (2 a 64 caracteres)" class="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900" />
                <button type="submit" disabled={loading() || !canEmojiChat()} class="rounded-lg bg-indigo-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">Buscar pessoas</button>
              </form>
              <Show when={!hasServerSession()}><p class="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900" role="status">Entre na sua conta para carregar relações e buscar pessoas no servidor.</p></Show>
              <Show when={hasServerSession() && !canEmojiChat()}><p class="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900" role="status">{!appState().profile.ageTierSelfDeclared ? 'Confirme sua faixa etária no perfil para usar a busca social.' : 'Busca aberta e mensagens privadas 1:1 não estão disponíveis para contas menores de 18 anos. O contrato atual não oferece fluxo de convite/código nesta tela.'}</p></Show>
            </Show>

            <div class="mt-4 flex items-center justify-between gap-3">
              <p class="text-xs text-slate-600">{activeView() === 'search' ? `Busca: ${lastSearchQuery() || 'ainda não iniciada'}` : `Lista: ${VIEW_TABS.find((tab) => tab.id === activeView())?.label ?? 'Buscar'}`}</p>
              <button type="button" onClick={() => void (activeView() === 'search' ? loadView('search') : loadView(activeView()))} disabled={loading()} class="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 disabled:opacity-50">Atualizar</button>
            </div>

            <Show when={loading()}><p class="mt-4 text-sm text-slate-600" role="status">Carregando do servidor…</p></Show>
            <Show when={listError()}>{(error) => <p class="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert">{error()}</p>}</Show>
            <Show when={actionNotice()}>{(notice) => <p class="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900" role="status">{notice()}</p>}</Show>

            <Show when={activeView() !== 'blocks'}>
              <div class="mt-4 space-y-3">
                <For each={visibleRelationshipItems()} fallback={!loading() && !listError() ? <p class="rounded-xl border border-dashed border-slate-300 p-5 text-sm text-slate-600">Nenhuma pessoa nesta lista. Os resultados só aparecem após resposta confirmada do servidor.</p> : null}>
                  {(user) => (
                    <article class="rounded-xl border border-slate-200 bg-slate-50 p-4">
                      <div class="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div class="min-w-0">
                          <h4 class="truncate font-semibold text-slate-900">{user.displayName}</h4>
                          <p class="mt-1 text-xs text-slate-600">{friendshipLabel(user)} · {followLabel(user)}</p>
                        </div>
                        {renderUserActions(user)}
                      </div>
                    </article>
                  )}
                </For>
              </div>
            </Show>

            <Show when={activeView() === 'blocks'}>
              <div class="mt-4 space-y-3">
                <For each={blockedPage().items} fallback={!loading() && !listError() ? <p class="rounded-xl border border-dashed border-slate-300 p-5 text-sm text-slate-600">Nenhuma conta bloqueada.</p> : null}>
                  {(blockedUser) => (
                    <article class="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-center sm:justify-between">
                      <div><h4 class="font-semibold text-slate-900">{blockedUser.displayName}</h4><p class="text-xs text-slate-600">Bloqueio ativo</p></div>
                      <button type="button" disabled={!!pendingAction()} onClick={() => void performAction('unblock', blockedUser)} class="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold disabled:opacity-50">Desbloquear</button>
                    </article>
                  )}
                </For>
              </div>
            </Show>

            <Show when={(activeView() === 'blocks' ? blockedPage().nextCursor : relationshipPage().nextCursor) && !loading()}>
              <button type="button" onClick={() => void loadView(activeView(), activeView() === 'blocks' ? blockedPage().nextCursor : relationshipPage().nextCursor, true)} class="mt-4 w-full rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700">Carregar mais</button>
            </Show>
          </div>

          <details class="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <summary class="cursor-pointer text-base font-bold text-slate-900">Perfil público e faixa etária</summary>
            <p class="mt-3 text-xs text-slate-600">A idade exata não é coletada. A faixa é autodeclarada e não verificada.</p>
            <Show when={hasServerSession() && !appState().profile.ageTierSelfDeclared}>
              <p class="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900" role="status">Sua faixa etária ainda não foi confirmada no servidor. Salve a opção abaixo para habilitar apenas os recursos permitidos para ela.</p>
            </Show>
            <form onSubmit={handleProfileSave} class="mt-4 space-y-4">
              <div>
                <label for="display-name-input" class="mb-1 block text-sm font-semibold text-slate-800">Nome público escolhido</label>
                <input id="display-name-input" type="text" minlength="2" maxlength="32" value={nameInput()} onInput={(event) => setNameInput(event.currentTarget.value)} class="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900" />
              </div>
              <fieldset class="space-y-2">
                <legend class="text-sm font-semibold text-slate-800">Faixa etária autodeclarada</legend>
                <div class="flex flex-wrap gap-3">
                  <label class="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 px-3.5 py-2 text-sm"><input type="radio" name="ageTier" value="adult" checked={ageTier() === 'adult'} onChange={() => setAgeTier('adult')} /><span>Adulto</span></label>
                  <label class="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 px-3.5 py-2 text-sm"><input type="radio" name="ageTier" value="under18" checked={ageTier() === 'under18'} onChange={() => setAgeTier('under18')} /><span>Menor de 18 anos</span></label>
                </div>
              </fieldset>
              <button type="submit" class="rounded-lg bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white">Salvar perfil no servidor</button>
            </form>
            <Show when={profileNotice()}>{(notice) => <p class="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-800" role="status">{notice()}</p>}</Show>
          </details>
        </section>

        <section class="space-y-4 xl:col-span-5" aria-labelledby="emoji-chat-title">
          <div class="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div class="flex flex-wrap items-start justify-between gap-2">
              <div><h3 id="emoji-chat-title" class="text-lg font-bold text-slate-900">Chat privado por emoji</h3><p class="mt-1 text-xs text-slate-600">Somente entre adultos com amizade aceita; mensagens efêmeras, sem fila nem histórico.</p></div>
              <div class="flex items-center gap-2">
                <span class="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700" role="status">{chatConnection()}</span>
                <Show when={canEmojiChat()}><button type="button" onClick={() => setChatReconnectVersion((version) => version + 1)} class="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold">Reconectar</button></Show>
              </div>
            </div>
            <Show when={canEmojiChat()} fallback={<p class="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900" role="status">{!hasServerSession() ? 'Entre na sua conta para usar o chat privado.' : !appState().profile.ageTierSelfDeclared ? 'Confirme sua faixa etária no perfil para habilitar o chat privado.' : 'Chat privado 1:1 está bloqueado para contas autodeclaradas menores de 18 anos.'}</p>}>
              <div class="mt-4">
                <label for="chat-recipient" class="mb-1 block text-xs font-semibold text-slate-700">Amigo</label>
                <select id="chat-recipient" value={selectedChatFriendId()} onChange={(event) => { setSelectedChatFriendId(event.currentTarget.value); setChatNotice(null); }} class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900" disabled={friendsForChat().length === 0}>
                  <For each={friendsForChat()}>{(friend) => <option value={friend.userId}>{friend.displayName}</option>}</For>
                </select>
                <Show when={!activeChatFriend()}><p class="mt-2 text-xs text-slate-600">Carregue a lista de amigos confirmada pelo servidor para escolher um destinatário.</p></Show>
              </div>

              <div class="mt-4 flex flex-wrap gap-2" role="group" aria-label="Atalhos de emoji">
                <For each={[...ALLOWED_PRIVATE_EMOJIS]}>{(emoji) => (
                  <button type="button" aria-label={`Enviar emoji ${emoji}`} title={`Enviar ${emoji}`} disabled={!activeChatFriend() || !!pendingAction()} onClick={() => void sendEmoji(emoji)} class="h-11 w-11 rounded-lg border border-slate-300 bg-white text-xl hover:bg-slate-50 disabled:opacity-50">{emoji}</button>
                )}</For>
              </div>

              <form onSubmit={handleChatSubmit} class="mt-4 flex gap-2">
                <label class="sr-only" for="emoji-native-input">Digite um único emoji usando o teclado emoji do celular ou computador</label>
                <input id="emoji-native-input" type="text" inputmode="text" autocomplete="off" maxlength="64" value={chatInput()} onInput={(event) => setChatInput(event.currentTarget.value)} placeholder="Digite um emoji pelo teclado do dispositivo" class="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900" disabled={!activeChatFriend()} />
                <button type="submit" disabled={!activeChatFriend() || !isValidEmojiSequence(chatInput())} class="rounded-lg bg-indigo-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">Enviar</button>
              </form>
              <p class="mt-2 text-xs text-slate-500">Você pode usar os atalhos ou abrir o teclado/painel de emojis nativo do smartphone ou PC. Apenas um emoji por envio; texto livre não é aceito.</p>

              <div class="mt-4 min-h-28 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3" aria-live="polite" aria-label="Mensagens da conversa atual">
                <Show when={activeChatMessages().length === 0}><p class="text-xs text-slate-500">Nenhuma mensagem nesta sessão efêmera.</p></Show>
                <For each={activeChatMessages()}>{(message) => (
                  <div class={`flex ${message.direction === 'sent' ? 'justify-end' : 'justify-start'}`}>
                    <div class={`max-w-[85%] rounded-2xl px-3 py-2 ${message.direction === 'sent' ? 'bg-indigo-100' : 'bg-white border border-slate-200'}`}>
                      <p class="text-xs text-slate-600">{message.direction === 'sent' ? 'Você' : message.displayName}</p>
                      <p class="text-2xl" aria-label={`Emoji de ${message.direction === 'sent' ? 'você' : message.displayName}`}>{message.emoji}</p>
                    </div>
                  </div>
                )}</For>
              </div>
              <Show when={chatNotice()}>{(notice) => <p class="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-800" role="status">{notice()}</p>}</Show>
            </Show>
          </div>

          <div class="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 class="text-base font-bold text-slate-900">Denúncia e segurança</h3>
            <p class="mt-2 text-xs text-slate-600">O relato é enviado ao servidor com o ID do amigo selecionado e contexto limitado; mensagens efêmeras podem não estar disponíveis depois.</p>
            <form onSubmit={handleReportSubmit} class="mt-4 space-y-3">
              <div>
                <label for="report-target" class="mb-1 block text-xs font-semibold text-slate-700">Pessoa alvo (amigos carregados do servidor)</label>
                <select id="report-target" value={selectedReportUserId()} onChange={(event) => setSelectedReportUserId(event.currentTarget.value)} disabled={friendsForChat().length === 0} class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900">
                  <For each={friendsForChat()}>{(friend) => <option value={friend.userId}>{friend.displayName}</option>}</For>
                </select>
              </div>
              <div>
                <label for="report-context" class="mb-1 block text-xs font-semibold text-slate-700">Contexto objetivo</label>
                <textarea id="report-context" maxlength="280" rows="3" value={reportText()} onInput={(event) => setReportText(event.currentTarget.value)} placeholder="Descreva o que aconteceu (4 a 280 caracteres)" class="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900" />
              </div>
              <button type="submit" disabled={friendsForChat().length === 0} class="rounded-lg bg-red-700 px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50">Enviar denúncia ao servidor</button>
            </form>
            <Show when={safetyStatus()}>{(status) => <p class="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-800" role="status">{status()}</p>}</Show>
          </div>
        </section>
      </div>
    </div>
  );
}
