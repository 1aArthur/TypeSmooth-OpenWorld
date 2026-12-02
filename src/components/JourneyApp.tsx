import { For, Show, createMemo, createSignal, onSettled } from 'solid-js';
import { JOURNEY_LEVELS, getJourneyTracks } from '../domain/journey.ts';
import {
  DAILY_GOAL_TARGET_OPTIONS,
  getLocalDateKey,
  getJourneyDailyGoalProgress,
  type DailyGoalTarget,
} from '../domain/daily-goal.ts';
import {
  DAILY_GAME_PLAYTIME_TARGET_OPTIONS_MINUTES,
  DEFAULT_DAILY_GAME_PLAYTIME_TARGET_MINUTES,
  getDailyGamePlaytimeProgress,
  type DailyGamePlaytimeTargetMinutes,
} from '../domain/daily-missions.ts';
import { evaluateTypingProgress } from '../domain/typing.ts';
import {
  fetchDailyMissionSnapshot,
  saveDailyJourneyCompletions,
  saveDailyGamePlaytimeTarget,
  saveDailyGoalTarget,
  type DailyMissionSnapshot,
} from '../lib/api.ts';
import {
  loadLocalDailyGamePlaytime,
  loadLocalDailyGamePlaytimeSettings,
  markLocalDailyGamePlaytimeTargetSynced,
  saveLocalDailyGamePlaytimeTarget,
} from '../lib/daily-game-playtime.ts';
import {
  createHydrationSafeState,
  recordJourneyCompletion,
  saveLocalState,
  syncWithBackendOrSandbox,
  updateJourneyDailyGoalTarget,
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
  const [dailyGoalNowMs, setDailyGoalNowMs] = createSignal<number>(Date.now());
  const [dailyGoalTargetRevision, setDailyGoalTargetRevision] = createSignal(0);
  const [serverDailyMission, setServerDailyMission] = createSignal<DailyMissionSnapshot | null>(null);
  const [dailyMissionReady, setDailyMissionReady] = createSignal(false);
  const [localGamePlaySeconds, setLocalGamePlaySeconds] = createSignal(
    loadLocalDailyGamePlaytime(getLocalDateKey(Date.now())).seconds
  );
  const [dailyGamePlaytimeTargetMinutes, setDailyGamePlaytimeTargetMinutes] = createSignal(
    loadLocalDailyGamePlaytimeSettings().targetMinutes
  );
  const [dailyGamePlaytimeTargetRevision, setDailyGamePlaytimeTargetRevision] = createSignal(0);
  const [cumulativeErrors, setCumulativeErrors] = createSignal<number>(0);
  const [completionBanner, setCompletionBanner] = createSignal<string | null>(null);

  function markDailyGoalTargetSynced(target: DailyGoalTarget, revision: number) {
    if (revision !== dailyGoalTargetRevision()) return;
    setAppState((current) => {
      if (current.dailyGoalTarget !== target || !current.dailyGoalTargetNeedsSync) return current;
      const synced = { ...current, dailyGoalTargetNeedsSync: false };
      saveLocalState(synced);
      return synced;
    });
  }

  function markDailyGamePlaytimeTargetSynced(
    target: DailyGamePlaytimeTargetMinutes,
    revision: number
  ) {
    if (revision !== dailyGamePlaytimeTargetRevision()) return;
    markLocalDailyGamePlaytimeTargetSynced(target);
  }

  onSettled(() => {
    let active = true;
    const refreshDailyMission = async () => {
      const localDate = getLocalDateKey(Date.now());
      const targetRevisionAtStart = dailyGoalTargetRevision();
      const playtimeTargetRevisionAtStart = dailyGamePlaytimeTargetRevision();
      try {
        const snapshot = await fetchDailyMissionSnapshot(localDate);
        if (!active || snapshot.localDate !== localDate) return;
        const localCompletedLevelIds = Object.values(appState().journeyCompletions)
          .filter((completion) => {
            const completedAt = Date.parse(completion.completedAt);
            return (
              Number.isFinite(completedAt) &&
              getLocalDateKey(completedAt) === localDate &&
              JOURNEY_LEVELS.some((level) => level.id === completion.levelId)
            );
          })
          .map((completion) => completion.levelId);
        const remoteCompletedIds = new Set(snapshot.completedJourneyLevelIds);
        const missingLevelIds = localCompletedLevelIds.filter((id) => !remoteCompletedIds.has(id));
        if (missingLevelIds.length > 0) {
          try {
            await saveDailyJourneyCompletions({ localDate, levelIds: missingLevelIds });
            snapshot.completedJourneyLevelIds = [
              ...new Set([...snapshot.completedJourneyLevelIds, ...missingLevelIds]),
            ];
          } catch {
            // Retry local completion migration during the next refresh.
          }
        }
        if (appState().dailyGoalTargetNeedsSync || !snapshot.dailyGoalTargetConfigured) {
          const targetRevisionToSave = dailyGoalTargetRevision();
          const targetToSave = appState().dailyGoalTarget;
          snapshot.dailyGoalTarget = targetToSave;
          if (targetToSave !== 1 || appState().dailyGoalTargetNeedsSync) {
            try {
              await saveDailyGoalTarget(targetToSave);
              snapshot.dailyGoalTargetConfigured = true;
              markDailyGoalTargetSynced(targetToSave, targetRevisionToSave);
            } catch {
              // Retry saving the user's latest choice during the next refresh.
            }
          }
        }
        const localPlaytimeSettings = loadLocalDailyGamePlaytimeSettings();
        const shouldSyncPlaytimeTarget =
          localPlaytimeSettings.needsSync ||
          (!snapshot.gamePlaytimeTargetConfigured &&
            localPlaytimeSettings.configuredLocally &&
            localPlaytimeSettings.targetMinutes !== DEFAULT_DAILY_GAME_PLAYTIME_TARGET_MINUTES);
        if (shouldSyncPlaytimeTarget) {
          const playtimeTargetRevisionToSave = dailyGamePlaytimeTargetRevision();
          const targetToSave = localPlaytimeSettings.targetMinutes;
          try {
            await saveDailyGamePlaytimeTarget(targetToSave);
            snapshot.gamePlaytimeTargetMinutes = targetToSave;
            snapshot.gamePlaytimeTargetConfigured = true;
            markDailyGamePlaytimeTargetSynced(targetToSave, playtimeTargetRevisionToSave);
          } catch {
            // Retry saving the user's latest choice during the next refresh.
          }
        }
        if (!active) return;
        if (targetRevisionAtStart !== dailyGoalTargetRevision()) {
          snapshot.dailyGoalTarget = appState().dailyGoalTarget;
        }
        const latestPlaytimeSettings = loadLocalDailyGamePlaytimeSettings();
        if (
          playtimeTargetRevisionAtStart !== dailyGamePlaytimeTargetRevision() ||
          latestPlaytimeSettings.needsSync
        ) {
          snapshot.gamePlaytimeTargetMinutes = latestPlaytimeSettings.targetMinutes;
          setDailyGamePlaytimeTargetMinutes(latestPlaytimeSettings.targetMinutes);
        } else if (snapshot.gamePlaytimeTargetConfigured) {
          setDailyGamePlaytimeTargetMinutes(snapshot.gamePlaytimeTargetMinutes);
          saveLocalDailyGamePlaytimeTarget(snapshot.gamePlaytimeTargetMinutes, false);
        } else {
          const target = latestPlaytimeSettings.configuredLocally
            ? latestPlaytimeSettings.targetMinutes
            : DEFAULT_DAILY_GAME_PLAYTIME_TARGET_MINUTES;
          snapshot.gamePlaytimeTargetMinutes = target;
          setDailyGamePlaytimeTargetMinutes(target);
        }
        setServerDailyMission(snapshot);
        setAppState((current) => {
          const hasLocalChange =
            current.dailyGoalTargetNeedsSync ||
            targetRevisionAtStart !== dailyGoalTargetRevision();
          const target = hasLocalChange ? current.dailyGoalTarget : snapshot.dailyGoalTarget;
          const synced = { ...current, dailyGoalTarget: target };
          saveLocalState(synced);
          return synced;
        });
      } catch {
        // Keep the local mission state available when the server cannot be reached.
      }
    };
    void syncWithBackendOrSandbox().then((res) => {
      if (!active) return;
      setAppState(res.state);
      setDailyMissionReady(true);
      if (res.syncMode === 'server') void refreshDailyMission();
    }).catch(() => {
      if (active) setDailyMissionReady(true);
    });
    const timer = window.setInterval(() => {
      if (startedAtMs() !== null) setNowMs(Date.now());
    }, 250);
    const dailyGoalTimer = window.setInterval(() => setDailyGoalNowMs(Date.now()), 60_000);
    const localGamePlayTimer = window.setInterval(() => {
      setLocalGamePlaySeconds(loadLocalDailyGamePlaytime(getLocalDateKey(Date.now())).seconds);
    }, 1_000);
    const serverMissionTimer = window.setInterval(() => {
      if (appState().profile.syncMode === 'server') void refreshDailyMission();
    }, 30_000);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.clearInterval(dailyGoalTimer);
      window.clearInterval(localGamePlayTimer);
      window.clearInterval(serverMissionTimer);
    };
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

  const dailyGoal = createMemo(() =>
    getJourneyDailyGoalProgress(
      appState().journeyCompletions,
      appState().dailyGoalTarget,
      dailyGoalNowMs(),
      serverDailyMission()?.localDate === getLocalDateKey(dailyGoalNowMs())
        ? serverDailyMission()!.completedJourneyLevelIds
        : []
    )
  );

  const dailyGamePlaytime = createMemo(() => {
    const currentDate = getLocalDateKey(dailyGoalNowMs());
    const remoteSeconds =
      serverDailyMission()?.localDate === currentDate
        ? serverDailyMission()!.gamePlaySeconds
        : 0;
    return getDailyGamePlaytimeProgress(
      Math.max(remoteSeconds, localGamePlaySeconds()),
      dailyGamePlaytimeTargetMinutes()
    );
  });

  function selectDailyGoalTarget(target: DailyGoalTarget) {
    const nextRevision = dailyGoalTargetRevision() + 1;
    setDailyGoalTargetRevision(nextRevision);
    setAppState(updateJourneyDailyGoalTarget(appState(), target));
    if (appState().profile.syncMode === 'server') {
      void saveDailyGoalTarget(target)
        .then(() => markDailyGoalTargetSynced(target, nextRevision))
        .catch(() => {});
    }
  }

  function selectDailyGamePlaytimeTarget(target: DailyGamePlaytimeTargetMinutes) {
    const nextRevision = dailyGamePlaytimeTargetRevision() + 1;
    setDailyGamePlaytimeTargetRevision(nextRevision);
    setDailyGamePlaytimeTargetMinutes(target);
    saveLocalDailyGamePlaytimeTarget(target, true);
    if (appState().profile.syncMode === 'server') {
      void saveDailyGamePlaytimeTarget(target)
        .then(() => markDailyGamePlaytimeTargetSynced(target, nextRevision))
        .catch(() => {});
    }
  }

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
      <section class="lg:col-span-12 rounded-xl border border-emerald-200 bg-emerald-50 p-5 md:p-6" aria-labelledby="journey-daily-goal-title">
        <div class="flex flex-col gap-5 md:flex-row md:items-start md:justify-between">
          <div class="min-w-0">
            <p class="text-xs font-bold uppercase tracking-wide text-emerald-800">Meta diária</p>
            <h2 id="journey-daily-goal-title" class="mt-1 text-xl font-bold text-slate-900">
              Um pouco de prática todos os dias
            </h2>
            <p class="mt-1 text-sm text-slate-600">
              Escolha quantos níveis diferentes quer concluir hoje na Jornada.
            </p>
          </div>
          <div class="shrink-0 rounded-lg border border-emerald-200 bg-white px-4 py-2 text-center">
            <div class="text-2xl font-bold tabular-nums text-emerald-800" data-testid="daily-goal-progress">
              {dailyGoal().completedLevels}/{dailyGoal().target}
            </div>
            <div class="text-xs font-semibold text-slate-600">níveis hoje</div>
          </div>
        </div>

        <div
          class="mt-4 h-3 overflow-hidden rounded-full bg-emerald-100"
          role="progressbar"
          aria-label="Progresso da meta diária da Jornada"
          aria-valuemin="0"
          aria-valuemax={dailyGoal().target}
          aria-valuenow={Math.min(dailyGoal().completedLevels, dailyGoal().target)}
        >
          <div
            class="h-full rounded-full bg-emerald-600 transition-[width] duration-300"
            style={{ width: `${dailyGoal().percent}%` }}
          />
        </div>

        <div class="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div class="flex flex-wrap gap-2" role="group" aria-label="Escolher meta diária">
            <For each={DAILY_GOAL_TARGET_OPTIONS}>
              {(target) => (
                <button
                  type="button"
                  disabled={!dailyMissionReady()}
                  aria-pressed={dailyGoal().target === target ? 'true' : 'false'}
                  aria-label={`Definir meta diária: ${target} ${target === 1 ? 'nível' : 'níveis'}`}
                  onClick={() => selectDailyGoalTarget(target)}
                  class={[
                    'rounded-lg border px-3 py-2 text-sm font-semibold transition-colors',
                    dailyGoal().target === target
                      ? 'border-emerald-700 bg-emerald-700 text-white'
                      : 'border-emerald-200 bg-white text-slate-700 hover:bg-emerald-100',
                  ]}
                >
                  {target} {target === 1 ? 'nível' : 'níveis'}
                </button>
              )}
            </For>
          </div>
          <p class="text-sm font-semibold text-emerald-800" role="status" aria-live="polite">
            {dailyGoal().isComplete
              ? 'Meta diária concluída. Boa consistência!'
              : `Faltam ${dailyGoal().remainingLevels} ${dailyGoal().remainingLevels === 1 ? 'nível' : 'níveis'} para a meta.`}
          </p>
        </div>
        <p class="mt-3 text-xs text-slate-500">
          A contagem usa os níveis concluídos hoje; repetir o mesmo nível não aumenta o progresso da meta.
        </p>
      </section>

      <section class="lg:col-span-12 rounded-xl border border-sky-200 bg-sky-50 p-5 md:p-6" aria-labelledby="daily-game-mission-title">
        <div class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p class="text-xs font-bold uppercase tracking-wide text-sky-800">Meta de tempo ativo</p>
            <h2 id="daily-game-mission-title" class="mt-1 text-lg font-bold text-slate-900">
              Prática no seu ritmo
            </h2>
            <p class="mt-1 text-sm text-slate-600">
              Só conta com uma partida ativa e esta aba visível. Você pode reduzir ou desativar a meta; não há streak nem penalidade por não concluir.
            </p>
          </div>
          <div class="shrink-0 rounded-lg border border-sky-200 bg-white px-4 py-2 text-center">
            <div class="text-2xl font-bold tabular-nums text-sky-800" data-testid="daily-game-playtime">
              {dailyGamePlaytime().isDisabled
                ? 'Desativada'
                : `${Math.floor(dailyGamePlaytime().playedSeconds / 60)}:${String(dailyGamePlaytime().playedSeconds % 60).padStart(2, '0')} / ${dailyGamePlaytime().targetMinutes}:00`}
            </div>
            <div class="text-xs font-semibold text-slate-600">tempo ativo hoje</div>
          </div>
        </div>
        <div class="mt-4 flex flex-wrap gap-2" role="group" aria-label="Escolher alvo de tempo ativo">
          <For each={DAILY_GAME_PLAYTIME_TARGET_OPTIONS_MINUTES}>
            {(target) => (
              <button
                type="button"
                disabled={!dailyMissionReady()}
                aria-pressed={dailyGamePlaytimeTargetMinutes() === target ? 'true' : 'false'}
                aria-label={`Definir meta de tempo ativo: ${target === 0 ? 'desativada' : `${target} minutos`}`}
                onClick={() => selectDailyGamePlaytimeTarget(target)}
                class={[
                  'rounded-lg border px-3 py-2 text-sm font-semibold transition-colors',
                  dailyGamePlaytimeTargetMinutes() === target
                    ? 'border-sky-700 bg-sky-700 text-white'
                    : 'border-sky-200 bg-white text-slate-700 hover:bg-sky-100',
                ]}
              >
                {target === 0 ? 'Desativada' : `${target} min`}
              </button>
            )}
          </For>
        </div>
        <Show when={!dailyGamePlaytime().isDisabled}>
          <div
            class="mt-4 h-3 overflow-hidden rounded-full bg-sky-100"
            role="progressbar"
            aria-label="Progresso da meta de tempo ativo"
            aria-valuemin="0"
            aria-valuemax={dailyGamePlaytime().targetSeconds}
            aria-valuenow={dailyGamePlaytime().playedSeconds}
          >
            <div
              class="h-full rounded-full bg-sky-600 transition-[width] duration-300"
              style={{ width: `${dailyGamePlaytime().percent}%` }}
            />
          </div>
        </Show>
        <p class="mt-3 text-sm font-semibold text-sky-800">
          {dailyGamePlaytime().isDisabled
            ? 'A meta está desativada.'
            : dailyGamePlaytime().isComplete
              ? 'Meta atingida.'
              : 'Acompanhe seu progresso quando quiser.'}
        </p>
      </section>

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
