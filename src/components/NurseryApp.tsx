import { For, Show, createMemo, createSignal, onSettled } from 'solid-js';
import {
  NURSERY_COLS,
  NURSERY_ROWS,
  NURSERY_STAGES,
  NURSERY_UNITS,
  computeNurseryMetrics,
  createInitialNurseryState,
  getDifficultyMeta,
  handleNurseryKey,
  plantNurseryUnit,
  removeNurseryUnit,
  stepNurserySimulation,
  type NurseryDifficulty,
  type NurseryState,
  type NurseryUnitKind,
} from '../domain/nursery.ts';
import {
  createHydrationSafeState,
  recordGameSessionResult,
  syncWithBackendOrSandbox,
  type AppPersistedSandbox,
} from '../lib/store.ts';
import DailyMissionTracker from './DailyMissionTracker.tsx';
import { AppIcon } from './Icons.tsx';

const UNIT_ORDER: NurseryUnitKind[] = [
  'helianto',
  'broto_arqueiro',
  'tronco_muralha',
  'hortela_boreal',
  'lotus_choque',
];

const DIFFICULTIES: NurseryDifficulty[] = ['sereno', 'padrao', 'desafio'];

function playSynthTone(freq: number, duration: number, type: OscillatorType, muted: boolean) {
  if (muted || typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    gain.gain.setValueAtTime(0.055, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
    window.setTimeout(() => void ctx.close(), Math.ceil(duration * 1000) + 40);
  } catch {
    // ignore audio autoplay restrictions
  }
}

export default function NurseryApp() {
  const [sandbox, setSandbox] = createSignal<AppPersistedSandbox>(createHydrationSafeState());
  const [selectedStageId, setSelectedStageId] = createSignal<string>(NURSERY_STAGES[0].id);
  const [difficulty, setDifficulty] = createSignal<NurseryDifficulty>('padrao');
  const [game, setGame] = createSignal<NurseryState>(
    createInitialNurseryState(NURSERY_STAGES[0].id, 'padrao', false)
  );
  const [muted, setMuted] = createSignal<boolean>(true);
  const [feedback, setFeedback] = createSignal<string | null>(null);
  const [recordedOutcome, setRecordedOutcome] = createSignal<{
    xp: number;
    crystals: number;
  } | null>(null);

  let canvasEl: HTMLCanvasElement | undefined;
  let sessionSavedForRun = false;

  const metrics = createMemo(() => computeNurseryMetrics(game()));
  const currentStage = createMemo(
    () => NURSERY_STAGES.find((s) => s.id === game().stageId) ?? NURSERY_STAGES[0]
  );

  function syncBodyState(phase: NurseryState['phase']) {
    if (typeof document === 'undefined') return;
    document.body.dataset.state = phase === 'victory' ? 'gameover' : phase;
  }

  function startRun(overrideStageId?: string, overrideDiff?: NurseryDifficulty) {
    const stId = overrideStageId ?? selectedStageId();
    const diff = overrideDiff ?? difficulty();
    const next = createInitialNurseryState(stId, diff, true);
    sessionSavedForRun = false;
    setRecordedOutcome(null);
    setFeedback(null);
    setGame(next);
    syncBodyState(next.phase);
    playSynthTone(460, 0.12, 'triangle', muted());
  }

  function togglePause() {
    const cur = game();
    if (cur.phase === 'playing') {
      setGame({ ...cur, phase: 'paused' });
      syncBodyState('paused');
    } else if (cur.phase === 'paused') {
      setGame({ ...cur, phase: 'playing' });
      syncBodyState('playing');
    }
  }

  function selectUnit(kind: NurseryUnitKind) {
    setGame((g) => ({ ...g, selectedUnit: kind }));
  }

  function tryPlantAt(row: number, col: number) {
    const cur = game();
    if (cur.phase !== 'playing') return;
    const res = plantNurseryUnit(cur, row, col, cur.selectedUnit);
    if (!res.ok) {
      setFeedback(res.reason);
      playSynthTone(190, 0.08, 'sawtooth', muted());
      return;
    }
    setGame(res.state);
    setFeedback(`${NURSERY_UNITS[cur.selectedUnit].name} plantada na trilha ${row + 1}, coluna ${col + 1}.`);
    playSynthTone(540, 0.09, 'triangle', muted());
  }

  function tryRemoveAt(row: number, col: number) {
    const cur = game();
    if (cur.phase !== 'playing') return;
    const next = removeNurseryUnit(cur, row, col);
    if (next !== cur) {
      setGame(next);
      setFeedback('Unidade removida com reembolso de 50% de Orvalho Solar.');
      playSynthTone(310, 0.08, 'sine', muted());
    }
  }

  function persistEndIfNeeded(nextState: NurseryState) {
    if (sessionSavedForRun) return;
    if (nextState.phase !== 'victory' && nextState.phase !== 'gameover') return;
    sessionSavedForRun = true;
    const m = computeNurseryMetrics(nextState);
    const stage = NURSERY_STAGES.find((s) => s.id === nextState.stageId) ?? NURSERY_STAGES[0];
    const diffMult = getDifficultyMeta(nextState.difficulty).rewardMult;
    const won = nextState.phase === 'victory';
    const rewardXp = won ? Math.round(stage.rewardXp * diffMult) : 0;
    const rewardCrystals = won ? Math.round(stage.rewardCrystals * diffMult) : 0;

    const saved = recordGameSessionResult(sandbox(), {
      gameKey: 'nursery',
      stageOrChapterId: stage.id,
      difficulty: nextState.difficulty,
      outcome: won ? 'victory' : 'gameover',
      score: nextState.score,
      wpm: m.wpm,
      accuracy: m.accuracy,
      errors: m.errors,
      rewardXp,
      rewardCrystals,
    });
    setSandbox(saved.next);
    setRecordedOutcome({ xp: saved.grantedXp, crystals: saved.grantedCrystals });
    if (won) playSynthTone(760, 0.22, 'triangle', muted());
    else playSynthTone(160, 0.25, 'sawtooth', muted());
  }

  function drawCanvas(state: NurseryState) {
    const canvas = canvasEl;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const leftPad = 84;
    const topPad = 48;
    const boardW = w - leftPad - 20;
    const boardH = h - topPad - 24;
    const cellW = boardW / NURSERY_COLS;
    const cellH = boardH / NURSERY_ROWS;

    ctx.clearRect(0, 0, w, h);

    // Greenhouse sunlit backdrop
    const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
    bgGrad.addColorStop(0, '#0f2419');
    bgGrad.addColorStop(1, '#142d21');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // Top solar harvest bar inside canvas
    ctx.fillStyle = '#0b1912';
    ctx.fillRect(0, 0, w, 40);
    ctx.strokeStyle = '#264d3b';
    ctx.beginPath();
    ctx.moveTo(0, 40);
    ctx.lineTo(w, 40);
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.font = '600 12px sans-serif';
    ctx.fillStyle = '#a7f3d0';
    ctx.fillText('COLHEITA DE ORVALHO (+25):', 16, 25);

    const hTyped = state.harvestWord.slice(0, state.harvestTyped);
    const hRest = state.harvestWord.slice(state.harvestTyped);
    ctx.font = 'bold 14px monospace';
    ctx.fillStyle = '#facc15';
    ctx.fillText(hTyped, 198, 25);
    const hTypedW = ctx.measureText(hTyped).width;
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(hRest, 198 + hTypedW, 25);

    ctx.textAlign = 'right';
    ctx.font = '600 12px sans-serif';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('Setas movem o cursor · Enter planta · Clique para cultivar', w - 16, 25);

    // Left Greenhouse Sanctuary barrier
    ctx.fillStyle = state.greenhouseHp > 40 ? '#065f46' : '#991b1b';
    ctx.fillRect(14, topPad, 54, boardH);
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 2;
    ctx.strokeRect(14, topPad, 54, boardH);
    ctx.save();
    ctx.translate(41, topPad + boardH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ecfdf5';
    ctx.font = 'bold 13px sans-serif';
    ctx.fillText(`ESTUFA ${state.greenhouseHp}%`, 0, 5);
    ctx.restore();

    // 5x9 Garden Grid
    for (let r = 0; r < NURSERY_ROWS; r++) {
      for (let c = 0; c < NURSERY_COLS; c++) {
        const x = leftPad + c * cellW;
        const y = topPad + r * cellH;
        const isAlt = (r + c) % 2 === 0;
        ctx.fillStyle = isAlt ? '#1c3d2d' : '#183527';
        ctx.fillRect(x + 1, y + 1, cellW - 2, cellH - 2);

        if (state.selectedCell.row === r && state.selectedCell.col === c) {
          ctx.strokeStyle = '#fbbf24';
          ctx.lineWidth = 2;
          ctx.strokeRect(x + 3, y + 3, cellW - 6, cellH - 6);
        }
      }
    }

    // Botanical defender units
    for (const plant of state.plants) {
      const spec = NURSERY_UNITS[plant.kind];
      const cx = leftPad + (plant.col + 0.5) * cellW;
      const cy = topPad + (plant.row + 0.5) * cellH;

      ctx.save();
      ctx.fillStyle = plant.pulseFlash > 0 ? '#fef08a' : spec.accentHex;
      if (plant.kind === 'helianto') {
        // Golden sunburst petals
        for (let a = 0; a < 8; a++) {
          const ang = (a * Math.PI) / 4;
          ctx.beginPath();
          ctx.arc(cx + Math.cos(ang) * 14, cy + Math.sin(ang) * 14, 7, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = '#92400e';
        ctx.beginPath();
        ctx.arc(cx, cy, 11, 0, Math.PI * 2);
        ctx.fill();
      } else if (plant.kind === 'tronco_muralha') {
        ctx.fillStyle = '#78350f';
        ctx.fillRect(cx - 16, cy - 20, 32, 40);
        ctx.strokeStyle = '#d97706';
        ctx.lineWidth = 2;
        ctx.strokeRect(cx - 16, cy - 20, 32, 40);
      } else if (plant.kind === 'lotus_choque') {
        ctx.beginPath();
        ctx.arc(cx, cy, 18, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ddd6fe';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx, cy, 24, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        // Shooter / Boreal sprout
        ctx.beginPath();
        ctx.arc(cx - 3, cy, 16, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = plant.kind === 'hortela_boreal' ? '#bae6fd' : '#86efac';
        ctx.fillRect(cx + 6, cy - 6, 16, 12);
      }

      // Plant HP micro bar
      const hpRatio = Math.max(0, plant.hp / plant.maxHp);
      ctx.fillStyle = '#09150f';
      ctx.fillRect(cx - 18, cy + 22, 36, 4);
      ctx.fillStyle = hpRatio > 0.4 ? '#34d399' : '#f87171';
      ctx.fillRect(cx - 18, cy + 22, 36 * hpRatio, 4);
      ctx.restore();
    }

    // Bolts
    for (const bolt of state.bolts) {
      const bx = leftPad + bolt.colX * cellW;
      const by = topPad + (bolt.row + 0.5) * cellH;
      ctx.fillStyle = bolt.chills ? '#38bdf8' : '#a3e635';
      ctx.beginPath();
      ctx.arc(bx, by, 6, 0, Math.PI * 2);
      ctx.fill();
    }

    // Original Invaders + typing word badges
    for (const inv of state.invaders) {
      const ix = leftPad + inv.colX * cellW;
      const iy = topPad + (inv.row + 0.5) * cellH;
      const radius =
        inv.kind === 'colosso_ferrugem' ? 22 : inv.kind === 'besouro_ferro' ? 18 : 14;

      ctx.save();
      if (inv.dyingTimer !== null) {
        ctx.globalAlpha = Math.max(0.15, inv.dyingTimer / 0.28);
      }

      ctx.fillStyle =
        inv.hitFlash > 0
          ? '#ffffff'
          : inv.chillTimer > 0
            ? '#38bdf8'
            : inv.kind === 'colosso_ferrugem'
              ? '#b91c1c'
              : inv.kind === 'besouro_ferro'
                ? '#475569'
                : inv.kind === 'esporo_saltador'
                  ? '#c026d3'
                  : '#d97706';

      ctx.beginPath();
      ctx.arc(ix, iy, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Enemy HP strip
      if (inv.dyingTimer === null) {
        const hpRatio = Math.max(0, inv.hp / inv.maxHp);
        ctx.fillStyle = '#090d16';
        ctx.fillRect(ix - 18, iy + radius + 4, 36, 4);
        ctx.fillStyle = '#fb7185';
        ctx.fillRect(ix - 18, iy + radius + 4, 36 * hpRatio, 4);

        // Word tag above invader
        ctx.font = 'bold 13px monospace';
        const fullW = ctx.measureText(inv.word).width;
        const badgeW = fullW + 14;
        const bx = Math.min(w - badgeW - 6, Math.max(leftPad, ix - badgeW / 2));
        const by = iy - radius - 26;

        ctx.fillStyle = state.activeTargetId === inv.id ? '#1e3a8a' : '#090d16';
        ctx.fillRect(bx, by, badgeW, 20);
        ctx.strokeStyle = state.activeTargetId === inv.id ? '#60a5fa' : '#334155';
        ctx.lineWidth = 1.2;
        ctx.strokeRect(bx, by, badgeW, 20);

        const typed = inv.word.slice(0, inv.typedPrefix);
        const rest = inv.word.slice(inv.typedPrefix);
        ctx.textAlign = 'left';
        ctx.fillStyle = '#34d399';
        ctx.fillText(typed, bx + 7, by + 14);
        const typedW = ctx.measureText(typed).width;
        ctx.fillStyle = '#f8fafc';
        ctx.fillText(rest, bx + 7 + typedW, by + 14);
      }

      ctx.restore();
    }
  }

  onSettled(() => {
    let active = true;
    void syncWithBackendOrSandbox().then((res) => {
      if (active) setSandbox(res.state);
    });

    const params = new URLSearchParams(window.location.search);
    const autostart = params.get('autostart') === '1';
    const initGame = createInitialNurseryState(selectedStageId(), difficulty(), autostart);
    setGame(initGame);
    syncBodyState(initGame.phase);
    drawCanvas(initGame);

    let lastTs = performance.now();
    let rafId = 0;

    const tick = (ts: number) => {
      const dt = (ts - lastTs) / 1000;
      lastTs = ts;
      const cur = game();
      if (cur.phase === 'playing') {
        const next = stepNurserySimulation(cur, dt);
        setGame(next);
        if (next.phase !== cur.phase) {
          syncBodyState(next.phase);
          persistEndIfNeeded(next);
        }
        drawCanvas(next);
      } else {
        drawCanvas(cur);
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      const cur = game();
      if (cur.phase === 'title' && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        startRun();
        return;
      }
      if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
        if (cur.phase === 'playing' || cur.phase === 'paused') {
          e.preventDefault();
          togglePause();
          return;
        }
      }
      if (e.key === 'm' || e.key === 'M') {
        setMuted((m) => !m);
        return;
      }
      if (['1', '2', '3', '4', '5'].includes(e.key)) {
        selectUnit(UNIT_ORDER[Number(e.key) - 1]);
        return;
      }
      if (cur.phase === 'playing') {
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault();
          const dRow = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
          const dCol = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
          setGame((g) => ({
            ...g,
            selectedCell: {
              row: Math.max(0, Math.min(NURSERY_ROWS - 1, g.selectedCell.row + dRow)),
              col: Math.max(0, Math.min(NURSERY_COLS - 1, g.selectedCell.col + dCol)),
            },
          }));
          return;
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          tryPlantAt(cur.selectedCell.row, cur.selectedCell.col);
          return;
        }
        if (e.key === 'Backspace' || e.key === 'Delete') {
          e.preventDefault();
          tryRemoveAt(cur.selectedCell.row, cur.selectedCell.col);
          return;
        }
        if (e.key.length === 1) {
          const res = handleNurseryKey(cur, e.key);
          if (res.event !== 'none') {
            e.preventDefault();
            setGame(res.state);
            if (res.event === 'kill') playSynthTone(690, 0.12, 'triangle', muted());
            else if (res.event === 'harvest') playSynthTone(820, 0.14, 'sine', muted());
            else if (res.event === 'hit') playSynthTone(470, 0.05, 'triangle', muted());
            else playSynthTone(210, 0.08, 'sawtooth', muted());
          }
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      active = false;
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKeyDown);
    };
  });

  function onCanvasClick(e: MouseEvent) {
    if (!canvasEl || game().phase !== 'playing') return;
    const rect = canvasEl.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * canvasEl.width;
    const y = ((e.clientY - rect.top) / rect.height) * canvasEl.height;

    const leftPad = 84;
    const topPad = 48;
    const boardW = canvasEl.width - leftPad - 20;
    const boardH = canvasEl.height - topPad - 24;
    const cellW = boardW / NURSERY_COLS;
    const cellH = boardH / NURSERY_ROWS;

    const col = Math.floor((x - leftPad) / cellW);
    const row = Math.floor((y - topPad) / cellH);
    if (row >= 0 && row < NURSERY_ROWS && col >= 0 && col < NURSERY_COLS) {
      tryPlantAt(row, col);
    }
  }

  return (
    <div class="space-y-4">
      <DailyMissionTracker isPlaying={() => game().phase === 'playing'} />
      <div class="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div class="flex flex-wrap items-center gap-6 tabular-nums">
          <div class="flex items-center gap-2.5">
            <span class="p-2 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200">
              <AppIcon name="shield-leaf" class="w-4 h-4" />
            </span>
            <div>
              <div class="text-xs text-slate-500">Estufa Vital</div>
              <div class="text-lg font-bold text-slate-900">
                {game().greenhouseHp} / {game().maxGreenhouseHp}%
              </div>
            </div>
          </div>

          <div class="flex items-center gap-2.5">
            <span class="p-2 rounded-lg bg-amber-50 text-amber-700 border border-amber-200">
              <AppIcon name="sun" class="w-4 h-4" />
            </span>
            <div>
              <div class="text-xs text-slate-500">Orvalho Solar</div>
              <div class="text-lg font-bold text-amber-700">{game().dew}</div>
            </div>
          </div>

          <div class="flex items-center gap-2.5">
            <span class="p-2 rounded-lg bg-slate-100 text-slate-700 border border-slate-200">
              <AppIcon name="sprout" class="w-4 h-4" />
            </span>
            <div>
              <div class="text-xs text-slate-500">Onda · Fase</div>
              <div class="text-lg font-bold text-slate-900">
                {game().wave}/{game().maxWaves}
              </div>
            </div>
          </div>

          <div class="flex items-center gap-2.5">
            <span class="p-2 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200">
              <AppIcon name="gauge" class="w-4 h-4" />
            </span>
            <div>
              <div class="text-xs text-slate-500">WPM · Precisão</div>
              <div class="text-lg font-bold text-slate-900">
                {metrics().wpm} WPM · {metrics().accuracy}%
              </div>
            </div>
          </div>

          <div>
            <div class="text-xs text-slate-500">Combo · Pontos</div>
            <div class="text-lg font-bold text-slate-900">
              {game().combo}× · {game().score}
            </div>
          </div>
        </div>

        <div class="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <AppIcon name={muted() ? 'mute' : 'volume'} class="w-3.5 h-3.5" />
            {muted() ? 'Som Off [M]' : 'Som On [M]'}
          </button>

          <Show when={game().phase === 'playing' || game().phase === 'paused'}>
            <button
              type="button"
              onClick={togglePause}
              class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <AppIcon name={game().phase === 'paused' ? 'play' : 'pause'} class="w-3.5 h-3.5" />
              {game().phase === 'paused' ? 'Retomar [P]' : 'Pausar [P]'}
            </button>
          </Show>

          <button
            type="button"
            onClick={() => startRun()}
            class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 whitespace-nowrap"
          >
            <AppIcon name="restart" class="w-3.5 h-3.5" />
            Reiniciar
          </button>
        </div>
      </div>

      <div class="relative bg-emerald-950 border border-slate-200 rounded-xl overflow-hidden">
        <canvas
          ref={(el) => {
            canvasEl = el;
          }}
          onClick={onCanvasClick}
          width={860}
          height={470}
          data-testid="nursery-canvas"
          class="w-full h-auto block cursor-crosshair"
        />

        <Show when={game().phase === 'title'}>
          <div class="absolute inset-0 bg-emerald-950/92 flex flex-col items-center justify-center p-6 text-center text-white">
            <div class="inline-flex items-center gap-2 text-emerald-300 text-xs font-semibold uppercase tracking-wider mb-2">
              <AppIcon name="shield-leaf" class="w-4 h-4" />
              Defesa de Trilhas Original · Modo Solo
            </div>
            <h2 class="text-3xl font-bold">Guardiões do Viveiro</h2>
            <p class="text-sm text-emerald-100/90 max-w-lg mt-2">
              Cultive cinco guardiãs botânicas nas trilhas da estufa e digite os nomes dos invasores para disparar rajadas precisas e colher Orvalho Solar.
            </p>

            <div class="mt-4 flex flex-wrap items-center justify-center gap-2">
              <For each={NURSERY_STAGES}>
                {(st) => (
                  <button
                    type="button"
                    onClick={() => setSelectedStageId(st.id)}
                    class={[
                      'px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors',
                      selectedStageId() === st.id
                        ? 'bg-emerald-600 text-white border-emerald-400'
                        : 'bg-emerald-900/70 text-emerald-100 border-emerald-700 hover:bg-emerald-800',
                    ]}
                  >
                    {st.title}
                  </button>
                )}
              </For>
            </div>

            <div class="mt-2.5 flex flex-wrap items-center justify-center gap-2">
              <For each={DIFFICULTIES}>
                {(d) => (
                  <button
                    type="button"
                    onClick={() => setDifficulty(d)}
                    class={[
                      'px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors',
                      difficulty() === d
                        ? 'bg-amber-500 text-slate-950 border-amber-300'
                        : 'bg-emerald-900/70 text-emerald-100 border-emerald-700 hover:bg-emerald-800',
                    ]}
                  >
                    {getDifficultyMeta(d).label}
                  </button>
                )}
              </For>
            </div>

            <button
              type="button"
              data-start="true"
              onClick={() => startRun()}
              class="mt-6 inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-sm font-bold transition-colors"
            >
              <AppIcon name="play" class="w-4 h-4" />
              Iniciar Cultivo
            </button>
            <p class="text-xs text-emerald-200/80 mt-3">
              Enter inicia · Teclas 1–5 escolhem plantas · Clique ou Setas+Enter cultivam
            </p>
          </div>
        </Show>

        <Show when={game().phase === 'paused'}>
          <div class="absolute inset-0 bg-slate-950/88 flex flex-col items-center justify-center p-6 text-center text-white">
            <h2 class="text-2xl font-bold">Viveiro Pausado</h2>
            <p class="text-xs text-slate-300 mt-1">
              {currentStage().title} · Onda {game().wave}/{game().maxWaves}
            </p>
            <div class="mt-5 flex items-center gap-3">
              <button
                type="button"
                onClick={togglePause}
                class="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold"
              >
                <AppIcon name="play" class="w-4 h-4" />
                Retomar
              </button>
              <button
                type="button"
                onClick={() => startRun()}
                class="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg border border-slate-500 text-slate-200 text-sm font-semibold hover:bg-slate-800"
              >
                <AppIcon name="restart" class="w-4 h-4" />
                Recomeçar
              </button>
            </div>
          </div>
        </Show>

        <Show when={game().phase === 'victory' || game().phase === 'gameover'}>
          <div class="absolute inset-0 bg-slate-950/92 flex flex-col items-center justify-center p-6 text-center text-white">
            <AppIcon
              name={game().phase === 'victory' ? 'trophy' : 'shield-leaf'}
              class="w-10 h-10 text-emerald-400 mb-2"
            />
            <h2 class="text-3xl font-bold">
              {game().phase === 'victory' ? 'Viveiro Protegido!' : 'Estufa Rompida'}
            </h2>
            <p class="text-sm text-slate-300 mt-2 tabular-nums">
              {currentStage().title} · {game().score} pts · {metrics().wpm} WPM · {metrics().accuracy}% precisão ·{' '}
              {metrics().errors} erros
            </p>
            <Show when={recordedOutcome()}>
              {(rec) => (
                <p class="text-xs text-emerald-300 mt-2 tabular-nums">
                  +{rec().xp} XP · +{rec().crystals} Cristais registrados (métricas agregadas sem keylogs)
                </p>
              )}
            </Show>
            <button
              type="button"
              data-start="true"
              onClick={() => startRun()}
              class="mt-6 inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-sm font-bold"
            >
              <AppIcon name="restart" class="w-4 h-4" />
              Jogar Novamente
            </button>
          </div>
        </Show>
      </div>

      <div class="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="flex flex-wrap items-center gap-2" role="group" aria-label="Unidades botânicas">
            <For each={UNIT_ORDER}>
              {(kind) => {
                const spec = NURSERY_UNITS[kind];
                return (
                  <button
                    type="button"
                    onClick={() => selectUnit(kind)}
                    class={[
                      'px-3 py-2 rounded-lg border text-left text-xs transition-colors',
                      game().selectedUnit === kind
                        ? 'bg-emerald-900 text-white border-emerald-900'
                        : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-50',
                    ]}
                  >
                    <div class="font-bold flex items-center gap-1.5">
                      <AppIcon name="sprout" class="w-3.5 h-3.5" />
                      [{spec.hotkey}] {spec.name} · {spec.costDew} Orvalho
                    </div>
                    <div class="opacity-80 mt-0.5">{spec.role}</div>
                  </button>
                );
              }}
            </For>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <select
              aria-label="Escolher fase do viveiro"
              value={selectedStageId()}
              onChange={(e) => {
                const nextId = e.currentTarget.value;
                setSelectedStageId(nextId);
                startRun(nextId, difficulty());
              }}
              class="px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 bg-white"
            >
              <For each={NURSERY_STAGES}>
                {(st) => <option value={st.id}>{st.title}</option>}
              </For>
            </select>

            <select
              aria-label="Escolher dificuldade do viveiro"
              value={difficulty()}
              onChange={(e) => {
                const nextDiff = e.currentTarget.value as NurseryDifficulty;
                setDifficulty(nextDiff);
                startRun(selectedStageId(), nextDiff);
              }}
              class="px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 bg-white"
            >
              <For each={DIFFICULTIES}>
                {(d) => <option value={d}>{getDifficultyMeta(d).label}</option>}
              </For>
            </select>
          </div>
        </div>

        <Show when={feedback()}>
          {(msg) => (
            <p class="text-xs text-slate-700" role="status">
              {msg()}
            </p>
          )}
        </Show>

        <p class="text-xs text-slate-500">
          Obra original solo em grade 5×9. Nenhum texto digitado é armazenado; apenas WPM, erros, precisão e pontuação agregados são sincronizados.
        </p>
      </div>
    </div>
  );
}
