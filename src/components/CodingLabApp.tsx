import { For, Show, createMemo, createSignal, onCleanup, onSettled } from 'solid-js';
import { canJoinPrivateRoom, canJoinPublicMatchmaking } from '../domain/privacy.ts';
import { CODING_CHALLENGES, type CodingChallenge } from '../domain/studio.ts';
import { evaluateTypingProgress } from '../domain/typing.ts';
import { playErrorBuzz, playKeyClick, playVictoryFanfare } from '../lib/audio.ts';
import {
  createHydrationSafeState,
  loadLocalState,
  saveLocalState,
  type AppPersistedSandbox,
} from '../lib/store.ts';

type LanguageFilter = 'Todas' | 'HTML' | 'CSS' | 'JavaScript' | 'Rust' | 'TypeScript' | 'SQL' | 'Astro' | 'Python';

const challengeFileExtensions: Record<CodingChallenge['language'], string> = {
  HTML: 'html',
  CSS: 'css',
  JavaScript: 'js',
  Rust: 'rs',
  TypeScript: 'ts',
  SQL: 'sql',
  Astro: 'astro',
  Python: 'py',
};

interface SimulatedPeer {
  id: string;
  name: string;
  isBot: boolean;
  targetWpm: number;
  currentProgress: number; // 0..100
  wpm: number;
}

export default function CodingLabApp() {
  const [appState, setAppState] = createSignal<AppPersistedSandbox>(createHydrationSafeState());
  const [selectedId, setSelectedId] = createSignal<string>(CODING_CHALLENGES[0].id);
  const [activeLang, setActiveLang] = createSignal<LanguageFilter>('Todas');
  const [roomMode, setRoomMode] = createSignal<'solo' | 'private_friends' | 'public'>('solo');
  const [typed, setTyped] = createSignal<string>('');
  const [startedAtMs, setStartedAtMs] = createSignal<number | null>(null);
  const [elapsedMs, setElapsedMs] = createSignal<number>(0);
  const [errors, setErrors] = createSignal<number>(0);
  const [soundMuted, setSoundMuted] = createSignal<boolean>(false);
  const [autoIndent, setAutoIndent] = createSignal<boolean>(true);
  const [showCompletion, setShowCompletion] = createSignal<boolean>(false);
  const [peers, setPeers] = createSignal<SimulatedPeer[]>([]);

  let textareaRef: HTMLTextAreaElement | undefined;
  let timerInterval: ReturnType<typeof setInterval> | null = null;
  let peerInterval: ReturnType<typeof setInterval> | null = null;

  onSettled(() => {
    setAppState(loadLocalState());
    const savedSound = localStorage.getItem('typesmooth_sound_muted');
    if (savedSound !== null) setSoundMuted(savedSound === 'true');
    initPeers('solo');
  });

  onCleanup(() => {
    clearTimers();
  });

  function clearTimers() {
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
    if (peerInterval) {
      clearInterval(peerInterval);
      peerInterval = null;
    }
  }

  const challenge = createMemo(
    () => CODING_CHALLENGES.find((c) => c.id === selectedId()) ?? CODING_CHALLENGES[0]
  );

  const filteredChallenges = createMemo(() => {
    const lang = activeLang();
    if (lang === 'Todas') return CODING_CHALLENGES;
    return CODING_CHALLENGES.filter((c) => c.language === lang);
  });

  const roomAccess = createMemo(() => {
    const tier = appState().profile.ageTier;
    if (roomMode() === 'solo') return { allowed: true };
    if (roomMode() === 'public') {
      return canJoinPublicMatchmaking(tier)
        ? { allowed: true }
        : {
            allowed: false,
            reason:
              'Para menores de 18 anos (under18), o CodingLab permite apenas prática solo ou salas privadas entre amizades aceitas.',
          };
    }
    return canJoinPrivateRoom(tier, ['friend-sofia'], appState().relations);
  });

  const metrics = createMemo(() => {
    const elapsed = startedAtMs() ? Math.max(500, elapsedMs()) : 0;
    return evaluateTypingProgress(challenge().code, typed(), elapsed, errors());
  });

  // Inicializa competidores simulados de acordo com o modo da sala
  function initPeers(mode: 'solo' | 'private_friends' | 'public') {
    if (mode === 'solo') {
      setPeers([]);
      return;
    }

    if (mode === 'private_friends') {
      setPeers([
        {
          id: 'friend-sofia',
          name: 'Sofia (Amiga Simulada)',
          isBot: true,
          targetWpm: 54,
          currentProgress: 0,
          wpm: 54,
        },
      ]);
      return;
    }

    if (mode === 'public') {
      setPeers([
        {
          id: 'bot-rusty',
          name: 'RustyDev [Bot Simulado]',
          isBot: true,
          targetWpm: 65,
          currentProgress: 0,
          wpm: 65,
        },
        {
          id: 'bot-typo',
          name: 'ScriptCoder [Bot Simulado]',
          isBot: true,
          targetWpm: 46,
          currentProgress: 0,
          wpm: 46,
        },
      ]);
    }
  }

  function startPeerSimulation() {
    if (peerInterval) clearInterval(peerInterval);
    peerInterval = setInterval(() => {
      setPeers((prev) =>
        prev.map((p) => {
          if (p.currentProgress >= 100) return p;
          const step = (p.targetWpm / 60) * 0.45 * (0.8 + Math.random() * 0.4);
          const totalChars = challenge().code.length;
          const progressInc = (step / totalChars) * 100;
          const nextProg = Math.min(100, Math.round(p.currentProgress + progressInc));
          return {
            ...p,
            currentProgress: nextProg,
            wpm: Math.round(p.targetWpm + (Math.random() * 6 - 3)),
          };
        })
      );
    }, 400);
  }

  function startTimerIfNeeded() {
    if (startedAtMs() === null) {
      const now = Date.now();
      setStartedAtMs(now);
      if (timerInterval) clearInterval(timerInterval);
      timerInterval = setInterval(() => {
        setElapsedMs(Date.now() - now);
      }, 100);
      if (peers().length > 0) {
        startPeerSimulation();
      }
    }
  }

  function completeChallenge() {
    clearTimers();
    setShowCompletion(true);
    playVictoryFanfare(soundMuted());

    // Concede recompensa no sandbox local
    const cur = appState();
    const updated = {
      ...cur,
      economy: {
        ...cur.economy,
        crystals: cur.economy.crystals + 5,
      },
      rpgProgress: {
        ...cur.rpgProgress,
        xpTotal: cur.rpgProgress.xpTotal + 25,
      },
    };
    setAppState(updated);
    saveLocalState(updated);
  }

  function selectChallenge(c: CodingChallenge) {
    setSelectedId(c.id);
    resetTyping();
  }

  function switchRoomMode(mode: 'solo' | 'private_friends' | 'public') {
    setRoomMode(mode);
    initPeers(mode);
    resetTyping();
  }

  function resetTyping() {
    clearTimers();
    setTyped('');
    setStartedAtMs(null);
    setElapsedMs(0);
    setErrors(0);
    setShowCompletion(false);
    initPeers(roomMode());
    if (textareaRef) textareaRef.focus();
  }

  function toggleSound() {
    const next = !soundMuted();
    setSoundMuted(next);
    localStorage.setItem('typesmooth_sound_muted', String(next));
  }

  function handleKeyDown(e: KeyboardEvent) {
    if (metrics().completed) return;

    // Tratamento essencial do Tab no código: não perder foco e avançar indentação
    if (e.key === 'Tab') {
      e.preventDefault();
      startTimerIfNeeded();
      const current = typed();
      const target = challenge().code;
      const idx = current.length;

      // Se o código alvo tem espaços de indentação na posição atual, avança-os
      if (target.slice(idx, idx + 4) === '    ') {
        const next = current + '    ';
        setTyped(next);
        playKeyClick(soundMuted());
        checkFinish(next, target);
        return;
      } else if (target.slice(idx, idx + 2) === '  ') {
        const next = current + '  ';
        setTyped(next);
        playKeyClick(soundMuted());
        checkFinish(next, target);
        return;
      } else {
        // Insere 4 espaços padrão
        const next = current + '    ';
        if (target.slice(idx, idx + 4) !== '    ') {
          setErrors((err) => err + 1);
          playErrorBuzz(soundMuted());
        } else {
          playKeyClick(soundMuted());
        }
        setTyped(next);
        checkFinish(next, target);
        return;
      }
    }

    // Tratamento de Enter com auto-indentação inteligente
    if (e.key === 'Enter' && autoIndent()) {
      startTimerIfNeeded();
      const current = typed();
      const target = challenge().code;
      const idx = current.length;

      // Se o próximo caractere do alvo é \n seguido de espaços, insere a quebra e os espaços automaticamente
      if (target[idx] === '\n') {
        e.preventDefault();
        let add = '\n';
        let lookAhead = idx + 1;
        while (lookAhead < target.length && target[lookAhead] === ' ') {
          add += ' ';
          lookAhead++;
        }
        const next = current + add;
        setTyped(next);
        playKeyClick(soundMuted());
        checkFinish(next, target);
        return;
      }
    }
  }

  function checkFinish(val: string, target: string) {
    if (val.length >= target.length && val === target) {
      completeChallenge();
    }
  }

  function handleCodeInput(val: string) {
    if (metrics().completed) return;
    const prev = typed();
    const target = challenge().code;

    startTimerIfNeeded();

    if (val.length > prev.length) {
      const idx = val.length - 1;
      const expectedChar = target[idx];
      const typedChar = val[idx];

      if (typedChar === expectedChar) {
        playKeyClick(soundMuted(), Math.min(10, val.length % 12));
      } else {
        setErrors((e) => e + 1);
        playErrorBuzz(soundMuted());
      }
    }

    setTyped(val);
    checkFinish(val, target);
  }

  function nextChallenge() {
    const list = filteredChallenges();
    const curIdx = list.findIndex((c) => c.id === selectedId());
    const nextIdx = (curIdx + 1) % list.length;
    selectChallenge(list[nextIdx]);
  }

  // Prepara quebra de linhas para exibição nítida com realce de sintaxe e caret
  const codeLines = createMemo(() => {
    return challenge().code.split('\n');
  });

  return (
    <div class="space-y-6 animate-page-enter">
      {/* Barra de Seleção de Idioma e Desafios */}
      <div class="botanical-card rounded-2xl p-5 space-y-4">
        <div class="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-[#a7d6b5]/60 pb-4">
          <div class="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Filtro por linguagem de programação">
            <For each={['Todas', 'HTML', 'CSS', 'JavaScript', 'Python', 'Rust', 'TypeScript', 'SQL', 'Astro'] as LanguageFilter[]}>
              {(lang) => {
                const count = createMemo(() =>
                  lang === 'Todas'
                    ? CODING_CHALLENGES.length
                    : CODING_CHALLENGES.filter((c) => c.language === lang).length
                );
                return (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeLang() === lang ? 'true' : 'false'}
                    onClick={() => setActiveLang(lang)}
                    class={[
                      'px-3 py-1.5 rounded-lg text-xs font-semibold btn-smooth flex items-center gap-1.5',
                      activeLang() === lang
                        ? 'bg-[#1c6b3f] text-white shadow-[0_2px_0_#104226]'
                        : 'bg-[#e5f6ea] text-[#1c6b3f] hover:bg-[#d2ebd8]',
                    ]}
                  >
                    <span>{lang}</span>
                    <span class="text-[10px] px-1.5 py-0.2 rounded-full bg-black/15 font-mono">{count()}</span>
                  </button>
                );
              }}
            </For>
          </div>

          <div class="flex items-center gap-2" role="group" aria-label="Modo de prática do CodingLab">
            <button
              type="button"
              onClick={() => switchRoomMode('solo')}
              class={[
                'px-3 py-1.5 rounded-lg text-xs font-semibold border btn-smooth',
                roomMode() === 'solo'
                  ? 'bg-[#112d1e] text-white border-[#112d1e]'
                  : 'bg-white text-[#28533b] border-[#a7d6b5] hover:bg-[#eaf7ee]',
              ]}
            >
              Solo
            </button>
            <button
              type="button"
              onClick={() => switchRoomMode('private_friends')}
              class={[
                'px-3 py-1.5 rounded-lg text-xs font-semibold border btn-smooth',
                roomMode() === 'private_friends'
                  ? 'bg-[#1c6b3f] text-white border-[#1c6b3f]'
                  : 'bg-white text-[#28533b] border-[#a7d6b5] hover:bg-[#eaf7ee]',
              ]}
            >
              Sala Privada (Amigos)
            </button>
            <button
              type="button"
              onClick={() => switchRoomMode('public')}
              class={[
                'px-3 py-1.5 rounded-lg text-xs font-semibold border btn-smooth',
                roomMode() === 'public'
                  ? 'bg-[#112d1e] text-white border-[#112d1e]'
                  : 'bg-white text-[#28533b] border-[#a7d6b5] hover:bg-[#eaf7ee]',
              ]}
            >
              Sala Pública
            </button>
          </div>
        </div>

        {/* Grade de Desafios da Linguagem */}
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5 max-h-96 overflow-y-auto p-1">
          <For each={filteredChallenges()}>
            {(item) => {
              const isSelected = createMemo(() => selectedId() === item.id);
              const diffColor = createMemo(() => {
                if (item.difficulty === 'iniciante') return 'bg-emerald-100 text-emerald-800';
                if (item.difficulty === 'intermediario') return 'bg-amber-100 text-amber-800';
                return 'bg-purple-100 text-purple-800';
              });

              return (
                <button
                  type="button"
                  onClick={() => selectChallenge(item)}
                  class={[
                    'p-3 rounded-xl text-left border btn-smooth flex flex-col justify-between transition-all',
                    isSelected()
                      ? 'bg-[#eaf7ee] border-[#1c6b3f] shadow-[0_2px_0_#1c6b3f]'
                      : 'bg-[#fcfffd] border-[#a7d6b5] hover:bg-[#f3faf5]',
                  ]}
                >
                  <div>
                    <div class="flex items-center justify-between gap-1 mb-1">
                      <span class="text-[10px] font-bold font-mono px-1.5 py-0.5 rounded bg-[#1c6b3f] text-white">
                        {item.language}
                      </span>
                      <span class={['text-[9px] font-semibold uppercase px-1.5 py-0.5 rounded', diffColor()]}>
                        {item.difficulty}
                      </span>
                    </div>
                    <div class="text-xs font-bold text-[#112d1e] line-clamp-1">{item.title}</div>
                    <div class="text-[11px] text-[#28533b] line-clamp-1 mt-0.5">{item.description}</div>
                  </div>
                  <div class="text-[10px] text-[#28533b]/80 font-mono mt-2">
                    {item.code.split('\n').length} linhas · {item.code.length} chars
                  </div>
                </button>
              );
            }}
          </For>
        </div>
      </div>

      {/* Área Principal de Digitação Técnica */}
      <Show
        when={roomAccess().allowed}
        fallback={
          <div class="botanical-card p-6 rounded-2xl bg-amber-50 border-amber-300 text-amber-900" role="alert">
            <h3 class="font-bold text-base mb-1">Acesso Restrito por Política de Segurança</h3>
            <p class="text-sm">{roomAccess().reason}</p>
          </div>
        }
      >
        <div class="botanical-card rounded-2xl p-5 sm:p-6 space-y-5">
          {/* Cabeçalho do Editor de Código */}
          <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-[#a7d6b5]/60 pb-4">
            <div>
              <div class="flex items-center gap-2">
                <span class="px-2 py-0.5 rounded-md bg-[#1c6b3f] text-white text-xs font-bold font-mono">
                  {challenge().language}
                </span>
                <span class="text-xs font-semibold text-[#28533b]">
                  {challenge().code.split('\n').length} linhas · {challenge().code.length} caracteres
                </span>
              </div>
              <h2 class="text-xl font-bold text-[#112d1e] mt-1">{challenge().title}</h2>
              <p class="text-xs text-[#28533b] mt-0.5">{challenge().description}</p>
            </div>

            <div class="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleSound}
                title={soundMuted() ? 'Ativar som mecânico' : 'Silenciar som'}
                class="px-2.5 py-1.5 rounded-lg border border-[#a7d6b5] bg-white text-xs font-semibold text-[#1c6b3f] hover:bg-[#eaf7ee] btn-smooth flex items-center gap-1.5"
              >
                <span>{soundMuted() ? '🔇 Mudo' : '🔊 Som'}</span>
              </button>

              <button
                type="button"
                onClick={() => setAutoIndent((a) => !a)}
                title="Ativar/desativar auto-indentação ao teclar Enter"
                class={[
                  'px-2.5 py-1.5 rounded-lg border text-xs font-semibold btn-smooth',
                  autoIndent()
                    ? 'bg-[#e5f6ea] border-[#1c6b3f] text-[#1c6b3f]'
                    : 'bg-white border-[#a7d6b5] text-slate-600',
                ]}
              >
                Auto-Indent {autoIndent() ? '✓' : '✗'}
              </button>

              <button
                type="button"
                onClick={resetTyping}
                class="px-3 py-1.5 rounded-lg bg-[#eaf7ee] border border-[#a7d6b5] text-xs font-bold text-[#112d1e] hover:bg-[#d8f0df] btn-smooth"
              >
                Reiniciar
              </button>
            </div>
          </div>

          {/* Painel Competitivo de Amigos / Bots em Salas Multiusuário */}
          <Show when={peers().length > 0}>
            <div class="p-3.5 rounded-xl bg-[#eaf7ee] border border-[#a7d6b5] space-y-2">
              <div class="flex items-center justify-between text-xs font-bold text-[#1c6b3f]">
                <span>Competidores na Sala</span>
                <span>Ritmo ao Vivo</span>
              </div>
              <div class="space-y-1.5">
                <For each={peers()}>
                  {(peer) => (
                    <div class="flex items-center gap-3 text-xs">
                      <span class="w-36 truncate font-medium text-[#112d1e]">{peer.name}</span>
                      <div class="flex-1 h-2 rounded-full bg-white border border-[#a7d6b5] overflow-hidden">
                        <div
                          class="h-full bg-[#1c6b3f] progress-smooth"
                          style={{ width: `${peer.currentProgress}%` }}
                        />
                      </div>
                      <span class="w-20 text-right font-mono font-bold text-[#1c6b3f] tabular-nums">
                        {peer.currentProgress}% · {peer.wpm} WPM
                      </span>
                    </div>
                  )}
                </For>
              </div>
            </div>
          </Show>

          {/* Terminal Interativo com Visualização Linha a Linha e Caret Blinking */}
          <div
            onClick={() => textareaRef?.focus()}
            class="relative rounded-2xl bg-[#0d2015] border-2 border-[#1c6b3f] shadow-[0_4px_0_#0a1810] p-4 sm:p-5 font-mono text-sm sm:text-base leading-relaxed cursor-text overflow-hidden select-none"
          >
            {/* Barra superior de terminal estilo Unix */}
            <div class="flex items-center justify-between pb-3 mb-3 border-b border-[#184227] text-xs text-[#6ab985]">
              <div class="flex items-center gap-2">
                <span class="w-3 h-3 rounded-full bg-[#e05252] inline-block"></span>
                <span class="w-3 h-3 rounded-full bg-[#e5b83b] inline-block"></span>
                <span class="w-3 h-3 rounded-full bg-[#48bb78] inline-block"></span>
                <span class="ml-2 font-mono text-[11px] text-[#8fd2a3]">{challenge().language.toLowerCase()}_challenge.{challengeFileExtensions[challenge().language]}</span>
              </div>
              <span class="text-[11px] text-[#6ab985] font-mono">
                {typed().length} / {challenge().code.length} caracteres
              </span>
            </div>

            {/* Código com Realce de Caracteres Digitados */}
            <div class="overflow-x-auto whitespace-pre font-mono">
              <For each={codeLines()}>
                {(line, lineIdx) => {
                  // Calcula o offset do início desta linha no código total
                  const lineStartOffset = createMemo(() => {
                    const lines = codeLines();
                    let offset = 0;
                    for (let i = 0; i < lineIdx(); i++) {
                      offset += lines[i].length + 1; // +1 para o \n
                    }
                    return offset;
                  });

                  return (
                    <div class="flex items-start gap-4">
                      {/* Número da Linha */}
                      <span class="w-6 text-right select-none text-[#3e7250] text-xs pt-0.5">
                        {lineIdx() + 1}
                      </span>

                      {/* Caracteres da Linha */}
                      <div class="flex-1 flex flex-wrap">
                        <For each={line.split('')}>
                          {(targetChar, charIdx) => {
                            const globalIdx = () => lineStartOffset() + charIdx();
                            const isPast = () => globalIdx() < typed().length;
                            const isCurrent = () => globalIdx() === typed().length;
                            const isCorrect = () => isPast() && typed()[globalIdx()] === targetChar;
                            const isError = () => isPast() && typed()[globalIdx()] !== targetChar;

                            return (
                              <span
                                class={[
                                  'relative',
                                  isCorrect()
                                    ? 'text-[#5ce08c] font-semibold'
                                    : isError()
                                      ? 'text-white bg-[#dc2626] rounded-xs px-0.5'
                                      : 'text-[#7da88d]',
                                  isCurrent() ? 'bg-[#1c6b3f] text-white rounded-xs ring-2 ring-[#5ce08c]' : '',
                                ]}
                              >
                                {targetChar === ' ' ? '\u00A0' : targetChar}
                              </span>
                            );
                          }}
                        </For>

                        {/* Indicador de quebra de linha quando o cursor está no fim da linha */}
                        <Show when={lineStartOffset() + line.length === typed().length}>
                          <span class="text-[#5ce08c] animate-pulse ml-0.5 font-bold">↵</span>
                        </Show>
                      </div>
                    </div>
                  );
                }}
              </For>
            </div>

            {/* Textarea Invisível e Sincronizado para Capturar Digitação sem Quebrar Foco */}
            <textarea
              ref={textareaRef}
              id="codinglab-hidden-input"
              rows={1}
              autocomplete="off"
              autocapitalize="off"
              spellcheck={false}
              value={typed()}
              onInput={(e) => handleCodeInput(e.currentTarget.value)}
              onKeyDown={handleKeyDown}
              class="absolute inset-0 w-full h-full opacity-0 cursor-text resize-none"
              aria-label="Área de digitação de código"
            />
          </div>

          <p class="text-[11px] text-[#28533b] flex items-center justify-between">
            <span>
              💡 Dica: tecle <kbd class="px-1.5 py-0.5 rounded bg-[#e5f6ea] border border-[#a7d6b5] font-mono text-[10px]">Tab</kbd> para avançar indentação. <kbd class="px-1.5 py-0.5 rounded bg-[#e5f6ea] border border-[#a7d6b5] font-mono text-[10px]">Enter</kbd> preserva espaços automaticamente.
            </span>
            <span class="font-mono text-[10px] text-slate-500">Zero keylog · Apenas métricas agregadas</span>
          </p>

          {/* Painel de Métricas e Feedback ao Vivo */}
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
            <div class="p-3 rounded-xl bg-[#eaf7ee] border border-[#a7d6b5] text-center">
              <div class="text-[11px] font-semibold text-[#28533b] uppercase tracking-wider">Velocidade</div>
              <div class="text-2xl font-bold font-mono text-[#112d1e] mt-0.5 tabular-nums">
                {metrics().wpm} <span class="text-xs font-sans text-[#28533b]">WPM</span>
              </div>
            </div>

            <div class="p-3 rounded-xl bg-[#eaf7ee] border border-[#a7d6b5] text-center">
              <div class="text-[11px] font-semibold text-[#28533b] uppercase tracking-wider">Precisão</div>
              <div class="text-2xl font-bold font-mono text-[#112d1e] mt-0.5 tabular-nums">
                {metrics().accuracy}%
              </div>
            </div>

            <div class="p-3 rounded-xl bg-[#eaf7ee] border border-[#a7d6b5] text-center">
              <div class="text-[11px] font-semibold text-[#28533b] uppercase tracking-wider">Erros</div>
              <div class="text-2xl font-bold font-mono text-[#112d1e] mt-0.5 tabular-nums">
                {metrics().errorChars}
              </div>
            </div>

            <div class="p-3 rounded-xl bg-[#eaf7ee] border border-[#a7d6b5] text-center">
              <div class="text-[11px] font-semibold text-[#28533b] uppercase tracking-wider">Tempo</div>
              <div class="text-2xl font-bold font-mono text-[#112d1e] mt-0.5 tabular-nums">
                {(elapsedMs() / 1000).toFixed(1)}s
              </div>
            </div>
          </div>
        </div>
      </Show>

      {/* Modal / Card de Celebração de Conclusão */}
      <Show when={showCompletion()}>
        <div class="botanical-card rounded-2xl p-6 bg-[#fcfffd] border-2 border-[#1c6b3f] shadow-[0_6px_0_#1c6b3f] space-y-4 text-center animate-card-enter">
          <div class="inline-flex items-center justify-center w-14 h-14 rounded-full bg-[#e5f6ea] border-2 border-[#1c6b3f] text-2xl mx-auto shadow-sm">
            🏆
          </div>
          <div>
            <span class="text-xs font-bold uppercase tracking-wider text-[#1c6b3f]">Desafio Concluído!</span>
            <h3 class="text-2xl font-bold text-[#112d1e] mt-1">Excelente fluência em {challenge().language}!</h3>
            <p class="text-sm text-[#28533b] mt-1 max-w-md mx-auto">
              Você digitou {challenge().code.length} caracteres em {(elapsedMs() / 1000).toFixed(1)} segundos com {metrics().accuracy}% de precisão.
            </p>
          </div>

          <div class="inline-flex items-center gap-3 px-4 py-2 rounded-xl bg-[#eaf7ee] border border-[#a7d6b5] text-xs font-semibold text-[#1c6b3f]">
            <span>+25 XP de Programação</span>
            <span>·</span>
            <span>+5 Cristais Virtuais</span>
          </div>

          <div class="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={nextChallenge}
              class="px-5 py-2.5 rounded-xl bg-[#1c6b3f] text-white text-sm font-bold shadow-[0_2px_0_#104226] hover:bg-[#145330] btn-smooth"
            >
              Próximo Desafio →
            </button>
            <button
              type="button"
              onClick={resetTyping}
              class="px-5 py-2.5 rounded-xl border border-[#a7d6b5] bg-white text-[#112d1e] text-sm font-semibold hover:bg-[#eaf7ee] btn-smooth"
            >
              Praticar Novamente
            </button>
          </div>
        </div>
      </Show>
    </div>
  );
}
