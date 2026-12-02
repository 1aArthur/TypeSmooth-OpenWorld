import { For, Show, createMemo, createSignal, onSettled } from 'solid-js';
import { JOURNEY_LEVELS, getJourneyTracks } from '../domain/journey.ts';
import { evaluateTypingProgress } from '../domain/typing.ts';
import {
  createHydrationSafeState,
  recordJourneyCompletion,
  syncWithBackendOrSandbox,
  type AppPersistedSandbox,
} from '../lib/store.ts';

export default function JourneyApp() {
  const tracks = getJourneyTracks();
  const [appState, setAppState] = createSignal<AppPersistedSandbox>(createHydrationSafeState());
  const [selectedTrack, setSelectedTrack] = createSignal<number>(1);
  const [selectedLevelId, setSelectedLevelId] = createSignal<string>(JOURNEY_LEVELS[0].id);
  const [typedText, setTypedText] = createSignal<string>('');
  const [startedAtMs, setStartedAtMs] = createSignal<number | null>(null);
  const [nowMs, setNowMs] = createSignal<number>(Date.now());
  const [cumulativeErrors, setCumulativeErrors] = createSignal<number>(0);
  const [completionBanner, setCompletionBanner] = createSignal<string | null>(null);

  onSettled(() => {
    void syncWithBackendOrSandbox().then((res) => setAppState(res.state));
    const timer = window.setInterval(() => {
      if (startedAtMs() !== null) setNowMs(Date.now());
    }, 250);
    return () => window.clearInterval(timer);
  });

  const currentTrackLevels = createMemo(
    () => tracks.find((t) => t.trackIndex === selectedTrack())?.levels ?? []
  );

  const currentLevel = createMemo(
    () => JOURNEY_LEVELS.find((l) => l.id === selectedLevelId()) ?? JOURNEY_LEVELS[0]
  );

  const metrics = createMemo(() => {
    const start = startedAtMs();
    const elapsed = start ? Math.max(500, nowMs() - start) : 0;
    return evaluateTypingProgress(currentLevel().promptText, typedText(), elapsed, cumulativeErrors());
  });

  function selectTrack(trackIndex: number) {
    setSelectedTrack(trackIndex);
    const first = JOURNEY_LEVELS.find((l) => l.trackIndex === trackIndex);
    if (first) selectLevel(first.id);
  }

  function selectLevel(levelId: string) {
    setSelectedLevelId(levelId);
    setTypedText('');
    setStartedAtMs(null);
    setCumulativeErrors(0);
    setCompletionBanner(null);
  }

  function handleTypingInput(val: string) {
    const level = currentLevel();
    const prev = typedText();
    if (startedAtMs() === null && val.length > 0) {
      const t = Date.now();
      setStartedAtMs(t);
      setNowMs(t);
    }

    if (val.length > prev.length) {
      const idx = val.length - 1;
      if (val[idx] !== level.promptText[idx]) {
        setCumulativeErrors((e) => e + 1);
      }
    }

    setTypedText(val);
    setNowMs(Date.now());

    if (val === level.promptText) {
      const start = startedAtMs() ?? Date.now() - 3000;
      const elapsed = Math.max(800, Date.now() - start);
      const finalMetrics = evaluateTypingProgress(
        level.promptText,
        val,
        elapsed,
        cumulativeErrors()
      );
      const result = recordJourneyCompletion(
        appState(),
        level.id,
        level.contentVersion,
        finalMetrics.wpm,
        finalMetrics.accuracy,
        level.targetWpm,
        level.rewardXp,
        level.rewardCrystals
      );
      setAppState(result.next);
      setCompletionBanner(
        result.grantedXp > 0
          ? `Nível ${level.id} concluído! ${finalMetrics.wpm} WPM · ${finalMetrics.accuracy}% de precisão · +${result.grantedXp} XP · +${result.grantedCrystals} cristais.`
          : `Nível ${level.id} concluído novamente! ${finalMetrics.wpm} WPM · ${finalMetrics.accuracy}% de precisão.`
      );
    }
  }

  function goToNextLevel() {
    const idx = JOURNEY_LEVELS.findIndex((l) => l.id === selectedLevelId());
    if (idx >= 0 && idx + 1 < JOURNEY_LEVELS.length) {
      const next = JOURNEY_LEVELS[idx + 1];
      setSelectedTrack(next.trackIndex);
      selectLevel(next.id);
    }
  }

  return (
    <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <aside class="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div class="flex items-baseline justify-between">
          <h2 class="text-lg font-bold text-slate-900">11 Trilhas (55 níveis)</h2>
          <span class="text-xs text-slate-500 tabular-nums">
            {Object.keys(appState().journeyCompletions).length}/55 concluídos
          </span>
        </div>

        <div class="space-y-1.5" role="tablist" aria-label="Trilhas da Jornada">
          <For each={tracks}>
            {(track) => {
              const completedInTrack = createMemo(() =>
                track.levels.filter((l) => Boolean(appState().journeyCompletions[l.id])).length
              );
              return (
                <button
                  type="button"
                  role="tab"
                  aria-selected={selectedTrack() === track.trackIndex ? 'true' : 'false'}
                  onClick={() => selectTrack(track.trackIndex)}
                  class={[
                    'w-full text-left px-3 py-2.5 rounded-lg text-sm transition-colors flex items-center justify-between gap-2',
                    selectedTrack() === track.trackIndex
                      ? 'bg-emerald-700 text-white font-semibold'
                      : 'bg-slate-50 text-slate-800 hover:bg-slate-100',
                  ]}
                >
                  <span class="truncate">{track.trackTitle}</span>
                  <span class="text-xs tabular-nums shrink-0 opacity-85">
                    {completedInTrack()}/5
                  </span>
                </button>
              );
            }}
          </For>
        </div>
      </aside>

      <section class="lg:col-span-8 space-y-5">
        <div class="bg-white border border-slate-200 rounded-xl p-6">
          <div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <div class="text-xs text-slate-500">
                <span>ID {currentLevel().id}</span>
                <span aria-hidden="true"> · </span>
                <span>contentVersion {currentLevel().contentVersion}</span>
                <span aria-hidden="true"> · </span>
                <span>Meta: {currentLevel().targetWpm} WPM / {currentLevel().minAccuracy}%</span>
              </div>
              <h2 class="text-2xl font-bold text-slate-900 mt-1">{currentLevel().title}</h2>
            </div>

            <div class="flex items-center gap-2">
              <For each={currentTrackLevels()}>
                {(lvl) => {
                  const done = createMemo(() => Boolean(appState().journeyCompletions[lvl.id]));
                  return (
                    <button
                      type="button"
                      onClick={() => selectLevel(lvl.id)}
                      aria-label={`Selecionar ${lvl.id}`}
                      class={[
                        'px-3 py-1.5 rounded-lg text-xs font-semibold tabular-nums border transition-colors',
                        selectedLevelId() === lvl.id
                          ? 'bg-emerald-700 text-white border-emerald-700'
                          : done()
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50',
                      ]}
                    >
                      N{lvl.levelIndex}
                    </button>
                  );
                }}
              </For>
            </div>
          </div>

          <div class="grid grid-cols-3 gap-4 my-5">
            <div class="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <div class="text-xs text-slate-600">Velocidade</div>
              <div class="text-2xl font-bold text-slate-900 tabular-nums" data-testid="journey-wpm">
                {metrics().wpm} WPM
              </div>
            </div>
            <div class="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <div class="text-xs text-slate-600">Precisão</div>
              <div class="text-2xl font-bold text-slate-900 tabular-nums" data-testid="journey-accuracy">
                {metrics().accuracy}%
              </div>
            </div>
            <div class="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <div class="text-xs text-slate-600">Erros</div>
              <div class="text-2xl font-bold text-slate-900 tabular-nums" data-testid="journey-errors">
                {metrics().errorChars}
              </div>
            </div>
          </div>

          <div
            aria-label="Texto de referência do exercício"
            class="p-5 rounded-xl bg-slate-900 text-slate-100 font-mono text-lg leading-relaxed tracking-wide select-none"
          >
            <For each={currentLevel().promptText.split('')}>
              {(ch, index) => {
                const charState = createMemo(() => {
                  const typed = typedText();
                  const i = index();
                  if (i >= typed.length) return i === typed.length ? 'current' : 'pending';
                  return typed[i] === ch ? 'correct' : 'wrong';
                });
                return (
                  <span
                    class={{
                      'text-emerald-400': charState() === 'correct',
                      'bg-red-600 text-white rounded px-0.5': charState() === 'wrong',
                      'underline decoration-2 decoration-amber-400 text-white':
                        charState() === 'current',
                      'text-slate-400': charState() === 'pending',
                    }}
                  >
                    {ch}
                  </span>
                );
              }}
            </For>
          </div>

          <div class="mt-4">
            <label for="journey-typing-input" class="block text-sm font-semibold text-slate-800 mb-1.5">
              Digite o texto acima exatamente como exibido
            </label>
            <input
              id="journey-typing-input"
              type="text"
              autocomplete="off"
              autocapitalize="off"
              spellcheck={false}
              value={typedText()}
              onInput={(e) => handleTypingInput(e.currentTarget.value)}
              placeholder="Comece a digitar aqui..."
              class="w-full px-4 py-3 rounded-lg border border-slate-300 font-mono text-base text-slate-900 bg-white focus:border-emerald-700"
            />
            <p class="text-xs text-slate-500 mt-1.5">
              Privacidade: nenhum texto digitado ou histórico de teclas é salvo; apenas WPM, erros, precisão e conclusão do nível.
            </p>
          </div>

          <div class="mt-5 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => selectLevel(currentLevel().id)}
              class="px-4 py-2 rounded-lg border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Reiniciar Nível
            </button>

            <Show when={completionBanner()}>
              {(banner) => (
                <div class="flex flex-wrap items-center gap-3">
                  <span class="text-sm font-semibold text-emerald-800" role="status">
                    {banner()}
                  </span>
                  <button
                    type="button"
                    onClick={goToNextLevel}
                    class="px-4 py-2 rounded-lg bg-emerald-700 text-white text-sm font-semibold hover:bg-emerald-800"
                  >
                    Próximo Nível
                  </button>
                </div>
              )}
            </Show>
          </div>
        </div>
      </section>
    </div>
  );
}
