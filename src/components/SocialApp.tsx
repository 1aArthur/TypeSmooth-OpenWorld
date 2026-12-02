import { For, Show, createMemo, createSignal, onSettled } from 'solid-js';
import { ALLOWED_PRIVATE_EMOJIS, canUsePrivateEmojiChat } from '../domain/privacy.ts';
import type { AgeTier } from '../domain/types.ts';
import { blockUserOnServer, submitReportToServer } from '../lib/api.ts';
import {
  createHydrationSafeState,
  loadLocalState,
  saveLocalState,
  updateProfileFields,
  type AppPersistedSandbox,
} from '../lib/store.ts';

export default function SocialApp() {
  const [appState, setAppState] = createSignal<AppPersistedSandbox>(createHydrationSafeState());
  const [nameInput, setNameInput] = createSignal<string>(appState().profile.displayName);
  const [ageTier, setAgeTier] = createSignal<AgeTier>(appState().profile.ageTier);
  const [profileNotice, setProfileNotice] = createSignal<string | null>(null);
  const [selectedFriendId, setSelectedFriendId] = createSignal<string>('friend-sofia');
  const [emojiLog, setEmojiLog] = createSignal<Array<{ from: string; emoji: string }>>([]);
  const [reportText, setReportText] = createSignal<string>('');
  const [safetyStatus, setSafetyStatus] = createSignal<string | null>(null);

  onSettled(() => {
    const loaded = loadLocalState();
    setAppState(loaded);
    setNameInput(loaded.profile.displayName);
    setAgeTier(loaded.profile.ageTier);
  });

  const canEmojiChat = createMemo(() => canUsePrivateEmojiChat(appState().profile.ageTier));

  function saveProfile(e: SubmitEvent) {
    e.preventDefault();
    const next = updateProfileFields(appState(), nameInput(), ageTier());
    setAppState(next);
    setProfileNotice(
      `Perfil atualizado: ${next.profile.displayName} · Faixa etária autodeclarada (não verificada): ${
        next.profile.ageTier === 'under18' ? 'Menor de 18 anos' : 'Adulto'
      }.`
    );
  }

  function acceptFriend(userId: string) {
    const cur = appState();
    const next: AppPersistedSandbox = {
      ...cur,
      relations: cur.relations.map((r) =>
        r.userId === userId ? { ...r, status: 'accepted' } : r
      ),
    };
    saveLocalState(next);
    setAppState(next);
  }

  function toggleFollow(userId: string) {
    const cur = appState();
    const next: AppPersistedSandbox = {
      ...cur,
      relations: cur.relations.map((r) =>
        r.userId === userId
          ? { ...r, status: r.status === 'following' ? 'pending_outgoing' : 'following' }
          : r
      ),
    };
    saveLocalState(next);
    setAppState(next);
  }

  function sendEmoji(emoji: string) {
    if (!canEmojiChat()) return;
    setEmojiLog((prev) => [...prev.slice(-7), { from: appState().profile.displayName, emoji }]);
  }

  async function handleBlockFriend(userId: string) {
    setSafetyStatus('Solicitando bloqueio ao servidor...');
    try {
      await blockUserOnServer(userId);
      const cur = appState();
      const next: AppPersistedSandbox = {
        ...cur,
        relations: cur.relations.map((r) => (r.userId === userId ? { ...r, blocked: true } : r)),
      };
      saveLocalState(next);
      setAppState(next);
      setSafetyStatus('Usuário bloqueado no servidor; sessões e salas compartilhadas foram encerradas.');
    } catch {
      setSafetyStatus(
        'Falha ao confirmar bloqueio no servidor (backend offline neste preview). Nenhuma ação foi simulada como persistida.'
      );
    }
  }

  async function handleReportSubmit(e: SubmitEvent) {
    e.preventDefault();
    if (reportText().trim().length < 4) {
      setSafetyStatus('Descreva o contexto da denúncia com pelo menos 4 caracteres.');
      return;
    }
    setSafetyStatus('Registrando denúncia no servidor...');
    try {
      const res = await submitReportToServer({
        targetUserId: selectedFriendId(),
        targetSlotNumber: null,
        roomId: null,
        category: 'privacidade_menor',
        context: reportText().trim(),
      });
      setReportText('');
      setSafetyStatus(
        `Denúncia #${res.reportId} registrada com IDs, categoria e contexto. Mensagens efêmeras podem não ficar disponíveis após a partida.`
      );
    } catch {
      setSafetyStatus(
        'Não foi possível enviar a denúncia porque o endpoint real do servidor está indisponível neste preview.'
      );
    }
  }

  return (
    <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <section class="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div>
          <h2 class="text-xl font-bold text-slate-900">Perfil Público e Faixa Etária</h2>
          <p class="text-xs text-slate-600 mt-1">
            Nunca coletamos nem armazenamos idade exata ou data de nascimento. Questões jurídicas sobre menores devem ser avaliadas por counsel brasileiro.
          </p>
        </div>

        <form onSubmit={saveProfile} class="space-y-4">
          <div>
            <label for="display-name-input" class="block text-sm font-semibold text-slate-800 mb-1">
              Nome público escolhido
            </label>
            <input
              id="display-name-input"
              type="text"
              maxlength={32}
              value={nameInput()}
              onInput={(e) => setNameInput(e.currentTarget.value)}
              class="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm text-slate-900"
            />
          </div>

          <fieldset class="space-y-2">
            <legend class="text-sm font-semibold text-slate-800">
              Faixa etária (autodeclarada · nunca descrita como verificada)
            </legend>
            <div class="flex flex-wrap gap-3">
              <label class="flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300 text-sm cursor-pointer">
                <input
                  type="radio"
                  name="ageTier"
                  value="adult"
                  checked={ageTier() === 'adult'}
                  onChange={() => setAgeTier('adult')}
                />
                <span>Adulto (adult)</span>
              </label>
              <label class="flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300 text-sm cursor-pointer">
                <input
                  type="radio"
                  name="ageTier"
                  value="under18"
                  checked={ageTier() === 'under18'}
                  onChange={() => setAgeTier('under18')}
                />
                <span>Menor de 18 anos (under18)</span>
              </label>
            </div>
          </fieldset>

          <button
            type="submit"
            class="px-5 py-2.5 rounded-lg bg-emerald-700 text-white text-sm font-semibold hover:bg-emerald-800"
          >
            Salvar Perfil
          </button>
        </form>

        <Show when={profileNotice()}>
          {(n) => (
            <p class="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg p-3" role="status">
              {n()}
            </p>
          )}
        </Show>

        <div class="border-t border-slate-100 pt-4">
          <h3 class="text-base font-bold text-slate-900 mb-3">Amizades e Seguir</h3>
          <div class="space-y-2">
            <For each={appState().relations}>
              {(rel) => (
                <div class="flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg bg-slate-50 border border-slate-200 text-sm">
                  <div>
                    <span class="font-semibold text-slate-900">{rel.displayName}</span>
                    <span class="text-xs text-slate-500">
                      {' '}
                      · {rel.blocked ? 'Bloqueado' : rel.status === 'accepted' ? 'Amigo aceito' : rel.status === 'pending_incoming' ? 'Convite recebido' : 'Seguindo'}
                    </span>
                  </div>
                  <div class="flex items-center gap-2">
                    <Show when={rel.status === 'pending_incoming' && !rel.blocked}>
                      <button
                        type="button"
                        onClick={() => acceptFriend(rel.userId)}
                        class="px-2.5 py-1 rounded bg-emerald-700 text-white text-xs font-semibold"
                      >
                        Aceitar
                      </button>
                    </Show>
                    <Show when={!rel.blocked && rel.status !== 'accepted'}>
                      <button
                        type="button"
                        onClick={() => toggleFollow(rel.userId)}
                        class="px-2.5 py-1 rounded border border-slate-300 text-xs font-semibold text-slate-700"
                      >
                        Seguir
                      </button>
                    </Show>
                    <button
                      type="button"
                      onClick={() => handleBlockFriend(rel.userId)}
                      class="px-2.5 py-1 rounded border border-red-300 text-xs font-semibold text-red-700"
                    >
                      Bloquear
                    </button>
                  </div>
                </div>
              )}
            </For>
          </div>
        </div>
      </section>

      <section class="lg:col-span-6 space-y-6">
        <div class="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 class="text-lg font-bold text-slate-900">Chat Privado por Emoji</h2>
          <Show
            when={canEmojiChat()}
            fallback={
              <div class="p-4 rounded-lg bg-amber-50 border border-amber-300 text-sm text-amber-900" role="status">
                Chat privado 1:1 está bloqueado para contas autodeclaradas menores de 18 anos (under18).
              </div>
            }
          >
            <div class="flex flex-wrap items-center gap-2">
              <For each={[...ALLOWED_PRIVATE_EMOJIS]}>
                {(em) => (
                  <button
                    type="button"
                    aria-label={`Enviar emoji ${em}`}
                    onClick={() => sendEmoji(em)}
                    class="w-11 h-11 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xl"
                  >
                    {em}
                  </button>
                )}
              </For>
            </div>
            <div class="p-3 rounded-lg bg-slate-50 border border-slate-200 min-h-20 text-sm space-y-1">
              <For each={emojiLog()} fallback={<p class="text-xs text-slate-500">Nenhuma reação enviada ainda.</p>}>
                {(entry) => (
                  <div>
                    <span class="font-semibold text-slate-900">{entry.from}:</span>{' '}
                    <span>{entry.emoji}</span>
                  </div>
                )}
              </For>
            </div>
          </Show>
        </div>

        <div class="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 class="text-lg font-bold text-slate-900">Denúncia e Retenção Mínima</h2>
          <p class="text-xs text-slate-600">
            Denúncias armazenam somente IDs, categoria e contexto. Mensagens de chat da Corrida são efêmeras e podem não estar disponíveis após a partida.
          </p>
          <form onSubmit={handleReportSubmit} class="space-y-3">
            <div>
              <label for="report-target" class="block text-xs font-semibold text-slate-700 mb-1">
                Participante alvo
              </label>
              <select
                id="report-target"
                value={selectedFriendId()}
                onChange={(e) => setSelectedFriendId(e.currentTarget.value)}
                class="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-900 bg-white"
              >
                <For each={appState().relations}>
                  {(r) => <option value={r.userId}>{r.displayName}</option>}
                </For>
              </select>
            </div>
            <div>
              <label for="report-context" class="block text-xs font-semibold text-slate-700 mb-1">
                Contexto objetivo
              </label>
              <input
                id="report-context"
                type="text"
                value={reportText()}
                onInput={(e) => setReportText(e.currentTarget.value)}
                placeholder="Ex.: comportamento inadequado na sala privada"
                class="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-900"
              />
            </div>
            <button
              type="submit"
              class="px-4 py-2 rounded-lg bg-red-700 text-white text-xs font-semibold hover:bg-red-800"
            >
              Enviar Denúncia ao Servidor
            </button>
          </form>

          <Show when={safetyStatus()}>
            {(st) => (
              <p class="text-xs text-slate-800 bg-slate-100 border border-slate-200 rounded-lg p-3" role="status">
                {st()}
              </p>
            )}
          </Show>
        </div>
      </section>
    </div>
  );
}
