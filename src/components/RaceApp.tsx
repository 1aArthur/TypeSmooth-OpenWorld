import { For, Show, createMemo, createSignal, onSettled } from 'solid-js';
import { TEAM_COSMETICS_CATALOG } from '../domain/economy.ts';
import { canJoinPrivateRoom, canJoinPublicMatchmaking, redactRaceChatForRecipient } from '../domain/privacy.ts';
import {
  RACE_MAPS,
  applyPowerUp,
  createSimulatedBotsForMap,
  stepRaceFrame,
  type PowerUpKind,
  type RaceRacer,
} from '../domain/race.ts';
import type { RaceChatMessageForClient, RaceChatMessageInput } from '../domain/types.ts';
import { blockUserOnServer, submitReportToServer } from '../lib/api.ts';
import {
  createHydrationSafeState,
  loadLocalState,
  saveLocalState,
  type AppPersistedSandbox,
} from '../lib/store.ts';
import DailyMissionTracker from './DailyMissionTracker.tsx';

export default function RaceApp() {
  const [appState, setAppState] = createSignal<AppPersistedSandbox>(createHydrationSafeState());
  const [selectedMapId, setSelectedMapId] = createSignal<string>(RACE_MAPS[0].id);
  const [roomMode, setRoomMode] = createSignal<'private_friends' | 'public'>('private_friends');
  const [raceStatus, setRaceStatus] = createSignal<'lobby' | 'racing' | 'finished'>('lobby');
  const [racers, setRacers] = createSignal<RaceRacer[]>([]);
  const [wordIndex, setWordIndex] = createSignal<number>(0);
  const [typedWord, setTypedWord] = createSignal<string>('');
  const [wordsCompleted, setWordsCompleted] = createSignal<number>(0);
  const [chatFeed, setChatFeed] = createSignal<RaceChatMessageForClient[]>([]);
  const [chatDraft, setChatDraft] = createSignal<string>('');
  const [blockedIds, setBlockedIds] = createSignal<string[]>([]);
  const [roomError, setRoomError] = createSignal<string | null>(null);
  const [moderationNotice, setModerationNotice] = createSignal<string | null>(null);

  const selectedMap = createMemo(
    () => RACE_MAPS.find((m) => m.id === selectedMapId()) ?? RACE_MAPS[0]
  );

  const equippedPaint = createMemo(() => {
    const id = appState().economy.equippedCosmetics.paintId;
    return TEAM_COSMETICS_CATALOG.find((c) => c.id === id) ?? TEAM_COSMETICS_CATALOG[3];
  });

  const activeWord = createMemo(() => {
    const pool = selectedMap().wordPool;
    return pool[wordIndex() % pool.length];
  });

  onSettled(() => {
    setAppState(loadLocalState());
    let lastTs = performance.now();
    const timer = window.setInterval(() => {
      if (raceStatus() !== 'racing') {
        lastTs = performance.now();
        return;
      }
      const now = performance.now();
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      const updated = stepRaceFrame(racers(), selectedMap(), dt);
      setRacers(updated);
      const player = updated.find((r) => !r.isSimulatedBot);
      if (player && player.finishedRank !== null) {
        setRaceStatus('finished');
        const cur = appState();
        const next: AppPersistedSandbox = {
          ...cur,
          raceBestScores: [
            {
              mapId: selectedMap().id,
              wpm: Math.max(20, wordsCompleted() * 14),
              rank: player.finishedRank,
              isBotMatch: true,
            },
            ...cur.raceBestScores.slice(0, 9),
          ],
        };
        saveLocalState(next);
        setAppState(next);
      }
    }, 50);
    return () => window.clearInterval(timer);
  });

  function checkRoomPermission(): boolean {
    const profile = appState().profile;
    if (roomMode() === 'public' && !canJoinPublicMatchmaking(profile.ageTier)) {
      setRoomError(
        'Para menores de 18 anos, o modo Corrida permite apenas salas privadas com amizades aceitas; salas públicas ficam bloqueadas.'
      );
      return false;
    }
    if (roomMode() === 'private_friends') {
      const check = canJoinPrivateRoom(
        profile.ageTier,
        ['friend-sofia'],
        appState().relations
      );
      if (!check.allowed) {
        setRoomError(check.reason ?? 'Participante não autorizado.');
        return false;
      }
    }
    setRoomError(null);
    return true;
  }

  function startRace() {
    if (!checkRoomPermission()) return;
    const map = selectedMap();
    const player: RaceRacer = {
      id: appState().profile.userId,
      displayName: appState().profile.displayName,
      isSimulatedBot: false,
      botBadge: null,
      distanceMeters: 0,
      speedMps: map.beginnerAssist ? 9.5 : 7.0,
      nitroCharge: 30,
      nitroActiveSec: 0,
      shieldActiveSec: 0,
      finishedRank: null,
      paintHex: equippedPaint().colorHex,
    };
    const bots = createSimulatedBotsForMap(map);
    setRacers([player, ...bots]);
    setWordIndex(0);
    setTypedWord('');
    setWordsCompleted(0);
    setRaceStatus('racing');

    // Simula mensagem efêmera de outro participante adulto na pista para demonstrar redação server-authoritative
    const sampleAdultMsg: RaceChatMessageInput = {
      id: `chat-${Date.now()}`,
      roomId: `${map.id}-${roomMode()}`,
      senderId: 'adult-player-2',
      senderPseudonym: 'PilotoCarlos',
      senderAgeTier: 'adult',
      slotNumber: 2,
      text: 'Boa corrida a todos!',
      sentAtMs: Date.now(),
    };
    const redacted = redactRaceChatForRecipient(
      sampleAdultMsg,
      appState().profile.ageTier,
      new Set(blockedIds())
    );
    setChatFeed(redacted ? [redacted] : []);
  }

  function handleWordInput(val: string) {
    setTypedWord(val);
    const target = activeWord();
    if (val.trim() === target) {
      setTypedWord('');
      setWordIndex((i) => i + 1);
      setWordsCompleted((c) => c + 1);
      setRacers((list) =>
        list.map((r) =>
          r.isSimulatedBot
            ? r
            : {
                ...r,
                speedMps: Math.min(34, r.speedMps + 6.5),
                nitroCharge: Math.min(100, r.nitroCharge + 25),
              }
        )
      );
    }
  }

  function triggerPowerUp(kind: PowerUpKind) {
    if (raceStatus() !== 'racing') return;
    setRacers((list) => list.map((r) => (r.isSimulatedBot ? r : applyPowerUp(r, kind))));
  }

  function sendEphemeralChat(e: SubmitEvent) {
    e.preventDefault();
    const raw = chatDraft().trim();
    if (!raw) return;
    const msg: RaceChatMessageInput = {
      id: `msg-${Date.now()}`,
      roomId: `${selectedMap().id}-${roomMode()}`,
      senderId: appState().profile.userId,
      senderPseudonym: appState().profile.displayName,
      senderAgeTier: appState().profile.ageTier,
      slotNumber: 1,
      text: raw.slice(0, 140),
      sentAtMs: Date.now(),
    };
    const delivered = redactRaceChatForRecipient(
      msg,
      appState().profile.ageTier,
      new Set(blockedIds())
    );
    if (delivered) setChatFeed((prev) => [...prev.slice(-7), delivered]);
    setChatDraft('');
  }

  async function handleBlockSlot2() {
    setModerationNotice('Enviando bloqueio para o servidor...');
    try {
      await blockUserOnServer('adult-player-2');
      setBlockedIds((b) => [...b, 'adult-player-2']);
      setChatFeed((feed) => feed.filter((m) => m.slotNumber !== 2));
      setModerationNotice('Bloqueio confirmado pelo servidor: conexão interrompida e reentrada bloqueada.');
    } catch {
      setModerationNotice(
        'Erro ao bloquear no servidor (backend Rust indisponível neste preview). Nenhum bloqueio foi falsificado.'
      );
    }
  }

  async function handleReportSlot2() {
    setModerationNotice('Enviando denúncia para o servidor...');
    try {
      const res = await submitReportToServer({
        targetUserId: null,
        targetSlotNumber: 2,
        roomId: `${selectedMap().id}-${roomMode()}`,
        category: 'linguagem_impropria',
        context: 'Chat efêmero durante partida de Corrida',
      });
      setModerationNotice(
        `Denúncia #${res.reportId} registrada apenas com IDs, categoria e contexto. A mensagem efêmera pode não estar disponível após a partida.`
      );
    } catch {
      setModerationNotice(
        'Não foi possível registrar a denúncia no servidor (endpoint real indisponível neste preview). A mensagem pode não estar disponível após a partida.'
      );
    }
  }

  const playerRacer = createMemo(() => racers().find((r) => !r.isSimulatedBot) ?? null);

  return (
    <div class="space-y-6">
      <DailyMissionTracker isPlaying={() => raceStatus() === 'racing'} />
      <div class="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div class="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <h2 class="text-xl font-bold text-slate-900">Seleção de Mapa e Sala</h2>
            <p class="text-xs text-slate-600 mt-1">
              Cor da equipe equipada: <strong>{equippedPaint().name}</strong> · Faixa etária:{' '}
              {appState().profile.ageTier === 'under18' ? 'Menor de 18 anos' : 'Adulto'} (autodeclarada)
            </p>
          </div>

          <div class="flex flex-wrap items-center gap-2" role="group" aria-label="Tipo de sala">
            <button
              type="button"
              onClick={() => {
                setRoomMode('private_friends');
                checkRoomPermission();
              }}
              class={[
                'px-3 py-1.5 rounded-lg text-xs font-semibold border',
                roomMode() === 'private_friends'
                  ? 'bg-emerald-700 text-white border-emerald-700'
                  : 'bg-white text-slate-700 border-slate-300',
              ]}
            >
              Sala Privada (Amigos)
            </button>
            <button
              type="button"
              onClick={() => {
                setRoomMode('public');
                checkRoomPermission();
              }}
              class={[
                'px-3 py-1.5 rounded-lg text-xs font-semibold border',
                roomMode() === 'public'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-300',
              ]}
            >
              Sala Pública
            </button>
          </div>
        </div>

        <Show when={roomError()}>
          {(err) => (
            <div class="p-3 rounded-lg bg-amber-50 border border-amber-300 text-sm text-amber-900" role="alert">
              {err()}
            </div>
          )}
        </Show>

        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <For each={[...RACE_MAPS]}>
            {(m) => (
              <button
                type="button"
                onClick={() => setSelectedMapId(m.id)}
                class={[
                  'p-3.5 rounded-lg border text-left transition-colors',
                  selectedMapId() === m.id
                    ? 'bg-emerald-50 border-emerald-700 text-slate-900'
                    : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-800',
                ]}
              >
                <div class="text-xs text-slate-500">
                  {m.difficulty} · {m.distanceMeters}m
                </div>
                <div class="text-sm font-bold mt-1">{m.name}</div>
                <div class="text-xs text-slate-600 mt-1">
                  {m.beginnerAssist ? 'Assistência iniciante ativa' : 'Sem assistência'}
                </div>
              </button>
            )}
          </For>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-4 pt-2">
          <p class="text-sm text-slate-600">{selectedMap().description}</p>
          <button
            type="button"
            onClick={startRace}
            class="px-5 py-2.5 rounded-lg bg-emerald-700 text-white text-sm font-semibold hover:bg-emerald-800"
          >
            {raceStatus() === 'racing' ? 'Reiniciar Corrida' : 'Largar na Pista'}
          </button>
        </div>
      </div>

      <Show when={racers().length > 0}>
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section class="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div class="flex items-center justify-between">
              <h3 class="text-lg font-bold text-slate-900">Pista ao Vivo ({selectedMap().distanceMeters}m)</h3>
              <span class="text-xs text-slate-500 tabular-nums">
                Palavras concluídas: {wordsCompleted()}
              </span>
            </div>

            <div class="space-y-4">
              <For each={racers()}>
                {(r) => {
                  const pct = createMemo(() =>
                    Math.min(100, Math.round((r.distanceMeters / selectedMap().distanceMeters) * 100))
                  );
                  return (
                    <div class="space-y-1.5">
                      <div class="flex items-center justify-between text-xs">
                        <span class="font-semibold text-slate-900">
                          {r.displayName}
                          <Show when={r.isSimulatedBot}>
                            <span class="text-slate-500 font-normal"> · {r.botBadge}</span>
                          </Show>
                        </span>
                        <span class="tabular-nums text-slate-600">
                          {Math.round(r.distanceMeters)}m ({pct()}%)
                          {r.finishedRank !== null ? ` · #${r.finishedRank} lugar` : ''}
                        </span>
                      </div>
                      <div class="h-5 w-full rounded bg-slate-100 border border-slate-200 overflow-hidden relative">
                        <div
                          class="h-full transition-transform duration-75"
                          style={{
                            width: `${pct()}%`,
                            'background-color': r.paintHex,
                          }}
                        />
                      </div>
                    </div>
                  );
                }}
              </For>
            </div>

            <Show when={raceStatus() === 'racing'}>
              <div class="p-4 rounded-xl bg-slate-900 text-white space-y-3">
                <div class="flex items-center justify-between text-xs text-slate-300">
                  <span>Digite a palavra para acelerar e carregar o Nitro:</span>
                  <span class="tabular-nums">Nitro: {playerRacer()?.nitroCharge ?? 0}%</span>
                </div>
                <div class="text-2xl font-mono font-bold tracking-wide text-amber-300">
                  {activeWord()}
                </div>
                <label for="race-word-input" class="sr-only">
                  Palavra atual da corrida
                </label>
                <input
                  id="race-word-input"
                  type="text"
                  autocomplete="off"
                  spellcheck={false}
                  value={typedWord()}
                  onInput={(e) => handleWordInput(e.currentTarget.value)}
                  placeholder="Digite a palavra acima..."
                  class="w-full px-4 py-2.5 rounded-lg bg-white text-slate-900 font-mono text-base"
                />
                <div class="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={(playerRacer()?.nitroCharge ?? 0) < 50}
                    onClick={() => triggerPowerUp('nitro')}
                    class="px-3 py-1.5 rounded bg-emerald-600 disabled:bg-slate-700 text-xs font-semibold text-white"
                  >
                    Nitro (50% carga)
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerPowerUp('escudo')}
                    class="px-3 py-1.5 rounded bg-emerald-600 text-xs font-semibold text-white"
                  >
                    Escudo
                  </button>
                  <button
                    type="button"
                    onClick={() => triggerPowerUp('pulso')}
                    class="px-3 py-1.5 rounded bg-amber-600 text-xs font-semibold text-white"
                  >
                    Pulso (+22m)
                  </button>
                </div>
              </div>
            </Show>

            <Show when={raceStatus() === 'finished'}>
              <div class="p-4 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-900">
                Corrida concluída em #{playerRacer()?.finishedRank ?? 1} lugar! Em produção, o ranking oficial é validado pelo servidor Rust (server-authoritative).
              </div>
            </Show>
          </section>

          <aside class="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div>
              <h3 class="text-base font-bold text-slate-900">Chat Efêmero da Corrida</h3>
              <p class="text-xs text-slate-600 mt-0.5">
                Sem histórico persistido. Mensagens de adultos recebidas por menores aparecem apenas como Jogador #N (sem texto, ID ou pseudônimo).
              </p>
            </div>

            <div class="space-y-2 min-h-28 p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs">
              <For each={chatFeed()} fallback={<p class="text-slate-500">Nenhuma mensagem nesta partida.</p>}>
                {(msg) => (
                  <div class="p-2 rounded bg-white border border-slate-200">
                    <div class="font-semibold text-slate-900">{msg.senderDisplay}</div>
                    <Show
                      when={!msg.redacted}
                      fallback={
                        <div class="text-slate-500 italic mt-0.5">
                          Conteúdo oculto para proteção de menores (variante redigida pelo servidor).
                        </div>
                      }
                    >
                      <div class="text-slate-700 mt-0.5">{msg.text}</div>
                    </Show>
                  </div>
                )}
              </For>
            </div>

            <form onSubmit={sendEphemeralChat} class="flex gap-2">
              <label for="race-chat-input" class="sr-only">Mensagem rápida da corrida</label>
              <input
                id="race-chat-input"
                type="text"
                maxlength={140}
                value={chatDraft()}
                onInput={(e) => setChatDraft(e.currentTarget.value)}
                placeholder="Mensagem efêmera..."
                class="flex-1 px-3 py-2 rounded-lg border border-slate-300 text-xs text-slate-900"
              />
              <button
                type="submit"
                class="px-3 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold"
              >
                Enviar
              </button>
            </form>

            <div class="border-t border-slate-100 pt-3 space-y-2">
              <div class="text-xs text-slate-600">
                Aviso: denúncias guardam apenas IDs, categoria e contexto; a mensagem pode não estar disponível após a partida.
              </div>
              <div class="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleBlockSlot2}
                  class="px-3 py-1.5 rounded border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  Bloquear Jogador #2
                </button>
                <button
                  type="button"
                  onClick={handleReportSlot2}
                  class="px-3 py-1.5 rounded border border-red-300 text-xs font-semibold text-red-700 hover:bg-red-50"
                >
                  Denunciar Jogador #2
                </button>
              </div>
              <Show when={moderationNotice()}>
                {(notice) => (
                  <p class="text-xs text-slate-700 bg-slate-100 rounded p-2" role="status">
                    {notice()}
                  </p>
                )}
              </Show>
            </div>
          </aside>
        </div>
      </Show>
    </div>
  );
}
