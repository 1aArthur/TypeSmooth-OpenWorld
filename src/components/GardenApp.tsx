import { For, Show, createMemo, createSignal, onSettled } from 'solid-js';
import {
  GARDEN_SLOTS,
  TOWER_SPECS,
  createInitialGardenState,
  enemyPosition,
  handleGardenKey,
  laneY,
  plantTowerOnSlot,
  stepGardenSimulation,
  type GardenState,
  type TowerKind,
} from '../domain/garden.ts';
import { AppIcon, KeycapIcon } from './Icons.tsx';

const TOWER_KINDS: TowerKind[] = ['semente', 'prisma', 'bastao', 'orbe'];

function playTone(freq: number, duration: number, muted: boolean) {
  if (muted || typeof window === 'undefined') return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
    window.setTimeout(() => void ctx.close(), Math.ceil(duration * 1000) + 50);
  } catch {
    // ignore audio autoplay restrictions
  }
}

export default function GardenApp() {
  const [game, setGame] = createSignal<GardenState>(createInitialGardenState(false));
  const [muted, setMuted] = createSignal<boolean>(true);
  const [feedback, setFeedback] = createSignal<string | null>(null);
  let canvasEl: HTMLCanvasElement | undefined;

  const bodyState = createMemo(() => {
    const p = game().phase;
    if (p === 'victory') return 'gameover';
    return p;
  });

  function syncBodyState(phase: GardenState['phase']) {
    if (typeof document === 'undefined') return;
    document.body.dataset.state = phase === 'victory' ? 'gameover' : phase;
  }

  function startRun() {
    const next = createInitialGardenState(true);
    setGame(next);
    setFeedback(null);
    syncBodyState(next.phase);
  }

  function togglePause() {
    const cur = game();
    if (cur.phase === 'playing') {
      const next = { ...cur, phase: 'paused' as const };
      setGame(next);
      syncBodyState('paused');
    } else if (cur.phase === 'paused') {
      const next = { ...cur, phase: 'playing' as const };
      setGame(next);
      syncBodyState('playing');
    }
  }

  function selectTower(kind: TowerKind) {
    setGame((g) => ({ ...g, selectedTowerKind: kind }));
  }

  function tryPlant(slotIndex: number) {
    const cur = game();
    if (cur.phase !== 'playing') return;
    const res = plantTowerOnSlot(cur, slotIndex, cur.selectedTowerKind);
    if (!res.ok) {
      setFeedback(res.reason);
      return;
    }
    setGame(res.state);
    setFeedback(`Torre plantada no canteiro ${slotIndex + 1}.`);
    playTone(520, 0.1, muted());
  }

  function drawCanvas(state: GardenState) {
    const canvas = canvasEl;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Sunlit botanical slate/moss background
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, w, h);

    // 3 lanes
    for (let lane = 0; lane < 3; lane++) {
      const y = laneY(lane);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(70, y - 24, w - 90, 48);
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1;
      ctx.strokeRect(70, y - 24, w - 90, 48);
    }

    // Núcleo Botânico (left)
    ctx.fillStyle = state.coreHp > 35 ? '#059669' : '#dc2626';
    ctx.beginPath();
    ctx.arc(54, 230, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('NÚCLEO', 54, 226);
    ctx.fillText(`${state.coreHp}`, 54, 244);

    // Planting slots & towers
    for (const slot of GARDEN_SLOTS) {
      const tower = state.towers.find((t) => t.slotIndex === slot.index);
      if (!tower) {
        ctx.strokeStyle = '#64748b';
        ctx.setLineDash([4, 4]);
        ctx.strokeRect(slot.x - 18, slot.y - 54, 36, 26);
        ctx.setLineDash([]);
        ctx.fillStyle = '#94a3b8';
        ctx.font = '11px sans-serif';
        ctx.fillText(`C${slot.index + 1}`, slot.x, slot.y - 37);
      } else {
        const spec = TOWER_SPECS[tower.kind];
        ctx.fillStyle = tower.fireFlash > 0 ? '#ffffff' : spec.color;
        ctx.beginPath();
        ctx.arc(slot.x, slot.y - 40, 15, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 11px sans-serif';
        ctx.fillText(spec.hotkey, slot.x, slot.y - 36);
      }
    }

    // Projectiles
    for (const p of state.projectiles) {
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(p.fromX, p.fromY - 40);
      ctx.lineTo(p.toX, p.toY);
      ctx.stroke();
    }

    // Enemies
    for (const e of state.enemies) {
      const pos = enemyPosition(e);
      const radius = e.kind === 'arauto' ? 22 : e.kind === 'blindado' ? 18 : 14;
      ctx.save();
      if (e.dyingTimer !== null) {
        ctx.globalAlpha = Math.max(0.15, e.dyingTimer / 0.3);
      }
      ctx.fillStyle =
        e.hitFlash > 0
          ? '#ffffff'
          : e.kind === 'blindado'
            ? '#f59e0b'
            : e.kind === 'espectro'
              ? '#38bdf8'
              : e.kind === 'arauto'
                ? '#e11d48'
                : '#cbd5e1';
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, radius, 0, Math.PI * 2);
      ctx.fill();

      // Word label
      if (e.dyingTimer === null) {
        const typed = e.word.slice(0, e.typedPrefix);
        const rest = e.word.slice(e.typedPrefix);
        ctx.font = 'bold 14px monospace';
        const totalW = ctx.measureText(e.word).width + 14;
        ctx.fillStyle = '#020617';
        ctx.fillRect(pos.x - totalW / 2, pos.y - radius - 26, totalW, 20);

        ctx.textAlign = 'left';
        const startX = pos.x - ctx.measureText(e.word).width / 2;
        ctx.fillStyle = '#34d399';
        ctx.fillText(typed, startX, pos.y - radius - 11);
        const typedW = ctx.measureText(typed).width;
        ctx.fillStyle = '#f8fafc';
        ctx.fillText(rest, startX + typedW, pos.y - radius - 11);
      }
      ctx.restore();
    }
  }

  onSettled(() => {
    const params = new URLSearchParams(window.location.search);
    const autostart = params.get('autostart') === '1';
    const initial = createInitialGardenState(autostart);
    setGame(initial);
    syncBodyState(initial.phase);
    drawCanvas(initial);

    let lastTs = performance.now();
    let rafId = 0;

    const frame = (ts: number) => {
      const rawDt = (ts - lastTs) / 1000;
      lastTs = ts;
      const cur = game();
      if (cur.phase === 'playing') {
        const next = stepGardenSimulation(cur, rawDt);
        setGame(next);
        if (next.phase !== cur.phase) syncBodyState(next.phase);
        drawCanvas(next);
      } else {
        drawCanvas(cur);
      }
      rafId = window.requestAnimationFrame(frame);
    };
    rafId = window.requestAnimationFrame(frame);

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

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
      if (['1', '2', '3', '4'].includes(e.key)) {
        const idx = Number(e.key) - 1;
        selectTower(TOWER_KINDS[idx]);
        return;
      }
      if (cur.phase === 'playing' && e.key.length === 1) {
        const res = handleGardenKey(cur, e.key);
        if (res.event !== 'none') {
          e.preventDefault();
          setGame(res.state);
          if (res.event === 'kill') playTone(680, 0.11, muted());
          else if (res.event === 'hit') playTone(440, 0.05, muted());
          else playTone(210, 0.08, muted());
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKeyDown);
    };
  });

  function onCanvasClick(e: MouseEvent) {
    if (!canvasEl || game().phase !== 'playing') return;
    const rect = canvasEl.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * canvasEl.width;
    const y = ((e.clientY - rect.top) / rect.height) * canvasEl.height;
    for (const slot of GARDEN_SLOTS) {
      if (Math.abs(x - slot.x) <= 26 && Math.abs(y - (slot.y - 40)) <= 24) {
        tryPlant(slot.index);
        break;
      }
    }
  }

  return (
    <div class="space-y-4" data-garden-phase={bodyState()}>
      <div class="botanical-card rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div class="flex flex-wrap items-center gap-6 tabular-nums">
          <div class="flex items-center gap-2.5">
            <KeycapIcon name="sprout" size="sm" />
            <div>
              <div class="text-xs text-[#28533b]">Núcleo Botânico</div>
              <div class="text-xl font-bold text-[#112d1e]">{game().coreHp} / {game().maxCoreHp} HP</div>
            </div>
          </div>
          <div>
            <div class="text-xs text-[#28533b]">Onda</div>
            <div class="text-xl font-bold text-[#112d1e]">{game().wave} / {game().maxWaves}</div>
          </div>
          <div>
            <div class="text-xs text-[#28533b]">Seiva</div>
            <div class="text-xl font-bold text-[#1c6b3f]">{game().sap}</div>
          </div>
          <div>
            <div class="text-xs text-[#28533b]">Combo · Pontos</div>
            <div class="text-xl font-bold text-[#112d1e]">{game().combo}× · {game().score}</div>
          </div>
        </div>

        <div class="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#a7d6b5] bg-white text-xs font-semibold text-[#1e4d33] hover:bg-[#e2f3e6]"
          >
            <AppIcon name={muted() ? 'mute' : 'volume'} class="w-3.5 h-3.5" />
            {muted() ? 'Som Desligado [M]' : 'Som Ligado [M]'}
          </button>
          <Show when={game().phase === 'playing' || game().phase === 'paused'}>
            <button
              type="button"
              onClick={togglePause}
              class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#a7d6b5] bg-white text-xs font-semibold text-[#1e4d33] hover:bg-[#e2f3e6]"
            >
              <AppIcon name={game().phase === 'paused' ? 'play' : 'pause'} class="w-3.5 h-3.5" />
              {game().phase === 'paused' ? 'Retomar [P]' : 'Pausar [P]'}
            </button>
          </Show>
          <button
            type="button"
            onClick={startRun}
            class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1c6b3f] text-white text-xs font-semibold hover:bg-[#145330]"
          >
            <AppIcon name="restart" class="w-3.5 h-3.5" />
            Reiniciar
          </button>
        </div>
      </div>

      <div class="relative bg-slate-950 border border-slate-200 rounded-xl overflow-hidden">
        <canvas
          ref={(el) => {
            canvasEl = el;
          }}
          onClick={onCanvasClick}
          width={820}
          height={460}
          data-testid="garden-canvas"
          class="w-full h-auto block cursor-crosshair"
        />

        <Show when={game().phase === 'title'}>
          <div class="absolute inset-0 bg-slate-950/90 flex flex-col items-center justify-center p-6 text-center text-white">
            <h2 class="text-3xl font-bold">Jardim de Glifos</h2>
            <p class="text-sm text-slate-300 max-w-md mt-2">
              Defenda o Núcleo Botânico contra quatro arquétipos de sombreados digitando os glifos exibidos e plantando torres rúnicas com seiva.
            </p>
            <button
              type="button"
              data-start="true"
              onClick={startRun}
              class="mt-6 px-6 py-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold"
            >
              Iniciar Defesa
            </button>
            <p class="text-xs text-slate-400 mt-4">
              Digite diretamente no teclado · Teclas 1–4 escolhem torres · P pausa · Energia não debitada
            </p>
          </div>
        </Show>

        <Show when={game().phase === 'paused'}>
          <div class="absolute inset-0 bg-slate-950/85 flex flex-col items-center justify-center p-6 text-center text-white">
            <h2 class="text-2xl font-bold">Partida Pausada</h2>
            <div class="mt-5 flex items-center gap-3">
              <button
                type="button"
                onClick={togglePause}
                class="px-5 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold"
              >
                Retomar
              </button>
              <button
                type="button"
                onClick={startRun}
                class="px-5 py-2.5 rounded-lg border border-slate-500 text-slate-200 text-sm font-semibold hover:bg-slate-800"
              >
                Recomeçar
              </button>
            </div>
          </div>
        </Show>

        <Show when={game().phase === 'gameover' || game().phase === 'victory'}>
          <div class="absolute inset-0 bg-slate-950/90 flex flex-col items-center justify-center p-6 text-center text-white">
            <h2 class="text-3xl font-bold">
              {game().phase === 'victory' ? 'Jardim Protegido!' : 'Núcleo Drenado'}
            </h2>
            <p class="text-sm text-slate-300 mt-2 tabular-nums">
              Onda {game().wave}/{game().maxWaves} · {game().wordsDefeated} glifos derrotados · {game().score} pontos · {game().errors} erros
            </p>
            <button
              type="button"
              data-start="true"
              onClick={startRun}
              class="mt-6 px-6 py-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold"
            >
              Jogar Novamente
            </button>
          </div>
        </Show>
      </div>

      <div class="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="flex flex-wrap items-center gap-2" role="group" aria-label="Selecionar torre rúnica">
            <For each={TOWER_KINDS}>
              {(kind) => {
                const spec = TOWER_SPECS[kind];
                return (
                  <button
                    type="button"
                    onClick={() => selectTower(kind)}
                    class={[
                      'px-3 py-2 rounded-lg border text-left text-xs transition-colors',
                      game().selectedTowerKind === kind
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-50',
                    ]}
                  >
                    <div class="font-bold">
                      [{spec.hotkey}] {spec.name} · {spec.costSap} seiva
                    </div>
                    <div class="opacity-80 mt-0.5">{spec.role}</div>
                  </button>
                );
              }}
            </For>
          </div>

          <div class="flex flex-wrap items-center gap-1.5" role="group" aria-label="Plantar torre por teclado">
            <For each={[...GARDEN_SLOTS]}>
              {(slot) => (
                <button
                  type="button"
                  onClick={() => tryPlant(slot.index)}
                  class="px-2.5 py-1.5 rounded border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Canteiro {slot.index + 1}
                </button>
              )}
            </For>
          </div>
        </div>

        <Show when={feedback()}>
          {(msg) => <p class="text-xs text-slate-700" role="status">{msg()}</p>}
        </Show>

        <p class="text-xs text-slate-500">
          Modo solo original. Energia do servidor não é debitada até existir contrato de sessão idempotente aprovado.
        </p>
      </div>
    </div>
  );
}
