import { For, Show, createMemo, createSignal, onSettled } from 'solid-js';
import {
  SPEED_DURATION_OPTIONS,
  type ReplaySample,
  type SpeedDifficulty,
  type SpeedDurationSec,
} from '../domain/types.ts';
import {
  buildReplayTimeline,
  evaluateTypingProgress,
  generateRandomLines,
} from '../domain/typing.ts';

const DURATIONS: readonly SpeedDurationSec[] = SPEED_DURATION_OPTIONS;
const WORDS_PER_LINE = 9;
const MAX_TYPING_WPM = 150;

function getTestLineCount(durationSec: SpeedDurationSec): number {
  const wordsNeeded = (durationSec * MAX_TYPING_WPM) / 60;
  return Math.max(3, Math.ceil(wordsNeeded / WORDS_PER_LINE));
}

const DIFFICULTIES: Array<{ id: SpeedDifficulty; label: string }> = [
  { id: 'iniciante', label: 'Iniciante' },
  { id: 'intermediario', label: 'Intermediário' },
  { id: 'avancado', label: 'Avançado' },
  { id: 'codigo', label: 'Código' },
];

export default function SpeedTestApp() {
  const [durationSec, setDurationSec] = createSignal<SpeedDurationSec>(30);
  const [difficulty, setDifficulty] = createSignal<SpeedDifficulty>('intermediario');
  const [lines, setLines] = createSignal<string[]>(
    generateRandomLines('intermediario', getTestLineCount(30), WORDS_PER_LINE)
  );
  const [typedText, setTypedText] = createSignal<string>('');
  const [phase, setPhase] = createSignal<'idle' | 'running' | 'finished'>('idle');
  const [startedAtMs, setStartedAtMs] = createSignal<number | null>(null);
  const [remainingSec, setRemainingSec] = createSignal<number>(30);
  const [errors, setErrors] = createSignal<number>(0);
  const [samples, setSamples] = createSignal<ReplaySample[]>([]);
  const [replayIndex, setReplayIndex] = createSignal<number>(0);
  const [replaying, setReplaying] = createSignal<boolean>(false);

  const fullText = createMemo(() => lines().join(' '));

  const liveMetrics = createMemo(() => {
    const start = startedAtMs();
    const elapsed = start ? Math.max(500, (durationSec() - remainingSec()) * 1000) : 0;
    return evaluateTypingProgress(fullText(), typedText(), elapsed, errors());
  });

  const replaySummary = createMemo(() => buildReplayTimeline(samples()));

  onSettled(() => {
    const tick = window.setInterval(() => {
      if (phase() === 'running' && startedAtMs() !== null) {
        const elapsedMs = Date.now() - startedAtMs()!;
        const rem = Math.max(0, durationSec() - Math.floor(elapsedMs / 1000));
        setRemainingSec(rem);

        const snap = evaluateTypingProgress(fullText(), typedText(), elapsedMs, errors());
        setSamples((prev) => [
          ...prev,
          {
            elapsedMs: Math.round(elapsedMs),
            wpm: snap.wpm,
            accuracy: snap.accuracy,
            correctChars: snap.correctChars,
            errorChars: snap.errorChars,
          },
        ]);

        if (rem <= 0) {
          finishTest();
        }
      }
    }, 500);

    const replayTick = window.setInterval(() => {
      if (replaying()) {
        const list = samples();
        if (list.length === 0) {
          setReplaying(false);
          return;
        }
        setReplayIndex((idx) => {
          if (idx + 1 >= list.length) {
            setReplaying(false);
            return idx;
          }
          return idx + 1;
        });
      }
    }, 350);

    return () => {
      window.clearInterval(tick);
      window.clearInterval(replayTick);
    };
  });

  function resetTest(nextDur?: SpeedDurationSec, nextDiff?: SpeedDifficulty) {
    const d = nextDur ?? durationSec();
    const diff = nextDiff ?? difficulty();
    setDurationSec(d);
    setDifficulty(diff);
    setLines(generateRandomLines(diff, getTestLineCount(d), WORDS_PER_LINE));
    setTypedText('');
    setPhase('idle');
    setStartedAtMs(null);
    setRemainingSec(d);
    setErrors(0);
    setSamples([]);
    setReplayIndex(0);
    setReplaying(false);
  }

  function finishTest() {
    setPhase('finished');
    setReplaying(false);
    setReplayIndex(Math.max(0, samples().length - 1));
  }

  function handleTyping(val: string) {
    if (phase() === 'finished') return;
    if (phase() === 'idle' && val.length > 0) {
      setPhase('running');
      setStartedAtMs(Date.now());
      setSamples([]);
    }

    const prev = typedText();
    const target = fullText();
    if (val.length > prev.length) {
      const idx = val.length - 1;
      if (val[idx] !== target[idx]) setErrors((e) => e + 1);
    }
    setTypedText(val);

    if (target.length > 0 && val === target) {
      finishTest();
    }
  }

  const activeReplaySample = createMemo(() => samples()[replayIndex()] ?? null);

  return (
    <div class="space-y-6">
      <div class="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div class="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-slate-100 pb-4">
          <div class="flex flex-wrap items-center gap-2" role="group" aria-label="Duração do teste">
            <span class="text-xs font-semibold text-slate-600 mr-1">Duração:</span>
            <For each={DURATIONS}>
              {(sec) => (
                <button
                  type="button"
                  aria-pressed={durationSec() === sec ? 'true' : 'false'}
                  disabled={phase() === 'running'}
                  onClick={() => resetTest(sec, difficulty())}
                  class={[
                    'px-3 py-1.5 rounded-lg text-xs font-semibold tabular-nums border transition-colors disabled:cursor-not-allowed disabled:opacity-60',
                    durationSec() === sec
                      ? 'bg-emerald-700 text-white border-emerald-700'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50',
                  ]}
                >
                  {sec}s
                </button>
              )}
            </For>
          </div>

          <div class="flex flex-wrap items-center gap-2" role="group" aria-label="Dificuldade">
            <span class="text-xs font-semibold text-slate-600 mr-1">Dificuldade:</span>
            <For each={DIFFICULTIES}>
              {(d) => (
                <button
                  type="button"
                  onClick={() => resetTest(durationSec(), d.id)}
                  class={[
                    'px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors',
                    difficulty() === d.id
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50',
                  ]}
                >
                  {d.label}
                </button>
              )}
            </For>
          </div>
        </div>

        <div class="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div class="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
            <div class="text-xs text-slate-600">Tempo Restante</div>
            <div class="text-2xl font-bold text-slate-900 tabular-nums">{remainingSec()}s</div>
          </div>
          <div class="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
            <div class="text-xs text-slate-600">WPM</div>
            <div class="text-2xl font-bold text-slate-900 tabular-nums" data-testid="speed-wpm">
              {liveMetrics().wpm}
            </div>
          </div>
          <div class="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
            <div class="text-xs text-slate-600">Precisão</div>
            <div class="text-2xl font-bold text-slate-900 tabular-nums" data-testid="speed-accuracy">
              {liveMetrics().accuracy}%
            </div>
          </div>
          <div class="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
            <div class="text-xs text-slate-600">Erros</div>
            <div class="text-2xl font-bold text-slate-900 tabular-nums">{liveMetrics().errorChars}</div>
          </div>
        </div>

        <div class="p-5 rounded-xl bg-slate-900 text-slate-100 font-mono text-base leading-relaxed select-none">
          <For each={fullText().split('')}>
            {(ch, idx) => {
              const st = createMemo(() => {
                const t = typedText();
                const i = idx();
                if (i >= t.length) return i === t.length ? 'current' : 'pending';
                return t[i] === ch ? 'correct' : 'wrong';
              });
              return (
                <span
                  class={{
                    'text-emerald-400': st() === 'correct',
                    'bg-red-600 text-white rounded px-0.5': st() === 'wrong',
                    'underline decoration-2 decoration-amber-400 text-white': st() === 'current',
                    'text-slate-400': st() === 'pending',
                  }}
                >
                  {ch}
                </span>
              );
            }}
          </For>
        </div>

        <div>
          <label for="speed-typing-input" class="block text-sm font-semibold text-slate-800 mb-1.5">
            Campo de digitação cronometrada (linhas aleatórias)
          </label>
          <input
            id="speed-typing-input"
            type="text"
            autocomplete="off"
            spellcheck={false}
            disabled={phase() === 'finished'}
            value={typedText()}
            onInput={(e) => handleTyping(e.currentTarget.value)}
            placeholder="Comece a digitar para iniciar o cronômetro..."
            class="w-full px-4 py-3 rounded-lg border border-slate-300 font-mono text-base text-slate-900 bg-white disabled:bg-slate-100"
          />
        </div>

        <div class="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => resetTest()}
            class="px-4 py-2 rounded-lg border border-slate-300 text-sm font-semibold text-slate-800 hover:bg-slate-50"
          >
            Gerar Novas Linhas
          </button>

          <Show when={phase() === 'running'}>
            <button
              type="button"
              onClick={finishTest}
              class="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800"
            >
              Encerrar Agora
            </button>
          </Show>
        </div>
      </div>

      <Show when={samples().length > 0}>
        <section class="bg-white border border-slate-200 rounded-xl p-6 space-y-4" aria-label="Replay visual de ritmo">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 class="text-lg font-bold text-slate-900">Replay Visual de Ritmo</h2>
              <p class="text-xs text-slate-600">
                Pico: {replaySummary().peakWpm} WPM · Média: {replaySummary().avgWpm} WPM · Precisão mínima:{' '}
                {replaySummary().minAccuracy}% (somente métricas agregadas, sem keylog)
              </p>
            </div>
            <div class="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  if (!replaying() && replayIndex() >= samples().length - 1) setReplayIndex(0);
                  setReplaying((r) => !r);
                }}
                class="px-4 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800"
              >
                {replaying() ? 'Pausar Replay' : 'Reproduzir Replay'}
              </button>
            </div>
          </div>

          <div class="h-28 flex items-end gap-1.5 p-3 rounded-lg bg-slate-50 border border-slate-200">
            <For each={samples()}>
              {(sample, idx) => {
                const barHeight = createMemo(() =>
                  Math.max(12, Math.min(100, Math.round((sample.wpm / Math.max(40, replaySummary().peakWpm)) * 100)))
                );
                return (
                  <button
                    type="button"
                    aria-label={`Quadro ${idx() + 1}: ${sample.wpm} WPM, ${sample.accuracy}% precisão`}
                    onClick={() => {
                      setReplaying(false);
                      setReplayIndex(idx());
                    }}
                    style={{ height: `${barHeight()}%` }}
                    class={[
                      'flex-1 min-w-1.5 rounded-t transition-colors',
                      idx() === replayIndex() ? 'bg-emerald-700' : 'bg-slate-300 hover:bg-slate-400',
                    ]}
                  />
                );
              }}
            </For>
          </div>

          <Show when={activeReplaySample()}>
            {(snap) => (
              <div class="text-sm text-slate-700 tabular-nums">
                Quadro selecionado ({(snap().elapsedMs / 1000).toFixed(1)}s):{' '}
                <strong>{snap().wpm} WPM</strong> · {snap().accuracy}% precisão · {snap().correctChars} acertos ·{' '}
                {snap().errorChars} erros
              </div>
            )}
          </Show>
        </section>
      </Show>
    </div>
  );
}
