import { For, Show, createMemo, createSignal, onSettled } from 'solid-js';
import { canJoinPrivateRoom, canJoinPublicMatchmaking } from '../domain/privacy.ts';
import { CODING_CHALLENGES } from '../domain/studio.ts';
import { evaluateTypingProgress } from '../domain/typing.ts';
import {
  createHydrationSafeState,
  loadLocalState,
  type AppPersistedSandbox,
} from '../lib/store.ts';

export default function CodingLabApp() {
  const [appState, setAppState] = createSignal<AppPersistedSandbox>(createHydrationSafeState());
  const [selectedId, setSelectedId] = createSignal<string>(CODING_CHALLENGES[0].id);
  const [roomMode, setRoomMode] = createSignal<'solo' | 'private_friends' | 'public'>('solo');
  const [typed, setTyped] = createSignal<string>('');
  const [startedAtMs, setStartedAtMs] = createSignal<number | null>(null);
  const [errors, setErrors] = createSignal<number>(0);

  onSettled(() => {
    setAppState(loadLocalState());
  });

  const challenge = createMemo(
    () => CODING_CHALLENGES.find((c) => c.id === selectedId()) ?? CODING_CHALLENGES[0]
  );

  const roomAccess = createMemo(() => {
    const tier = appState().profile.ageTier;
    if (roomMode() === 'solo') return { allowed: true };
    if (roomMode() === 'public') {
      return canJoinPublicMatchmaking(tier)
        ? { allowed: true }
        : {
            allowed: false,
            reason:
              'Para menores de 18 anos, o CodingLab permite apenas prática solo ou salas privadas entre amizades aceitas.',
          };
    }
    return canJoinPrivateRoom(tier, ['friend-sofia'], appState().relations);
  });

  const metrics = createMemo(() => {
    const start = startedAtMs();
    const elapsed = start ? Math.max(500, Date.now() - start) : 0;
    return evaluateTypingProgress(challenge().code, typed(), elapsed, errors());
  });

  function selectChallenge(id: string) {
    setSelectedId(id);
    setTyped('');
    setStartedAtMs(null);
    setErrors(0);
  }

  function handleCodeInput(val: string) {
    const prev = typed();
    const target = challenge().code;
    if (startedAtMs() === null && val.length > 0) setStartedAtMs(Date.now());
    if (val.length > prev.length) {
      const idx = val.length - 1;
      if (val[idx] !== target[idx]) setErrors((e) => e + 1);
    }
    setTyped(val);
  }

  return (
    <div class="space-y-6">
      <div class="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div class="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-slate-100 pb-4">
          <div class="flex flex-wrap items-center gap-2">
            <For each={[...CODING_CHALLENGES]}>
              {(item) => (
                <button
                  type="button"
                  onClick={() => selectChallenge(item.id)}
                  class={[
                    'px-3 py-1.5 rounded-lg text-xs font-semibold border',
                    selectedId() === item.id
                      ? 'bg-blue-700 text-white border-blue-700'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50',
                  ]}
                >
                  {item.language} · {item.title}
                </button>
              )}
            </For>
          </div>

          <div class="flex items-center gap-2" role="group" aria-label="Modo de sala do CodingLab">
            <button
              type="button"
              onClick={() => setRoomMode('solo')}
              class={[
                'px-3 py-1.5 rounded-lg text-xs font-semibold border',
                roomMode() === 'solo' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-300',
              ]}
            >
              Solo
            </button>
            <button
              type="button"
              onClick={() => setRoomMode('private_friends')}
              class={[
                'px-3 py-1.5 rounded-lg text-xs font-semibold border',
                roomMode() === 'private_friends' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-300',
              ]}
            >
              Sala Privada
            </button>
            <button
              type="button"
              onClick={() => setRoomMode('public')}
              class={[
                'px-3 py-1.5 rounded-lg text-xs font-semibold border',
                roomMode() === 'public' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-300',
              ]}
            >
              Sala Pública
            </button>
          </div>
        </div>

        <Show
          when={roomAccess().allowed}
          fallback={
            <div class="p-4 rounded-lg bg-amber-50 border border-amber-300 text-sm text-amber-900" role="alert">
              {roomAccess().reason}
            </div>
          }
        >
          <div class="space-y-4">
            <div>
              <h2 class="text-lg font-bold text-slate-900">{challenge().title}</h2>
              <p class="text-xs text-slate-600 mt-0.5">{challenge().description}</p>
            </div>

            <pre class="p-5 rounded-xl bg-slate-900 text-slate-100 font-mono text-sm overflow-x-auto leading-relaxed">
              {challenge().code}
            </pre>

            <div>
              <label for="codinglab-input" class="block text-sm font-semibold text-slate-800 mb-1.5">
                Digite o trecho de código
              </label>
              <textarea
                id="codinglab-input"
                rows={4}
                spellcheck={false}
                value={typed()}
                onInput={(e) => handleCodeInput(e.currentTarget.value)}
                placeholder="Digite o código mantendo indentação e quebras de linha..."
                class="w-full px-4 py-3 rounded-lg border border-slate-300 font-mono text-sm text-slate-900 bg-white"
              />
            </div>

            <div class="flex flex-wrap items-center justify-between gap-3 text-sm text-slate-700 tabular-nums">
              <span>
                {metrics().wpm} WPM · {metrics().accuracy}% precisão · {metrics().errorChars} erros
              </span>
              <Show when={metrics().completed}>
                <span class="font-semibold text-emerald-700" role="status">
                  Trecho concluído com sucesso!
                </span>
              </Show>
            </div>
          </div>
        </Show>
      </div>
    </div>
  );
}
