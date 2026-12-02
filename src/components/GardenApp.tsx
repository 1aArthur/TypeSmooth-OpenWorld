import { For, Show, createMemo, createSignal, onCleanup, onSettled } from 'solid-js';
import {
  GARDEN_DIFFICULTIES,
  GARDEN_SLOTS,
  GARDEN_STAGES,
  TOWER_SPECS,
  computeGardenMetrics,
  createInitialGardenState,
  enemyPosition,
  getTowerUpgradeCost,
  handleGardenKey,
  laneY,
  plantTowerOnSlot,
  removeTowerOnSlot,
  stepGardenSimulation,
  triggerGardenSkill,
  upgradeTowerOnSlot,
  type GardenDifficulty,
  type GardenSlot,
  type GardenStageSpec,
  type GardenState,
  type GardenTower,
  type TowerKind,
} from '../domain/garden.ts';
import {
  playDewHarvest,
  playErrorBuzz,
  playKillChime,
  playTowerShot,
  playVictoryFanfare,
} from '../lib/audio.ts';
import {
  createHydrationSafeState,
  loadLocalState,
  saveLocalState,
  type AppPersistedSandbox,
} from '../lib/store.ts';
import DailyMissionTracker from './DailyMissionTracker.tsx';
import { AppIcon, KeycapIcon } from './Icons.tsx';

const TOWER_KINDS: TowerKind[] = ['semente', 'prisma', 'bastao', 'orbe'];

export default function GardenApp() {
  const [appState, setAppState] = createSignal<AppPersistedSandbox>(createHydrationSafeState());
  const [selectedStageId, setSelectedStageId] = createSignal<string>(GARDEN_STAGES[0].id);
  const [difficulty, setDifficulty] = createSignal<GardenDifficulty>('padrao');
  const [game, setGame] = createSignal<GardenState>(createInitialGardenState(false, GARDEN_STAGES[0].id, 'padrao'));
  const [muted, setMuted] = createSignal<boolean>(false);
  const [feedback, setFeedback] = createSignal<string | null>(null);
  const [selectedSlot, setSelectedSlot] = createSignal<GardenSlot | null>(null);

  let canvasEl: HTMLCanvasElement | undefined;
  let rafId = 0;
  let lastTs = performance.now();

  onSettled(() => {
    const loaded = loadLocalState();
    setAppState(loaded);
    const savedMuted = localStorage.getItem('typesmooth_sound_muted');
    if (savedMuted !== null) setMuted(savedMuted === 'true');

    const params = new URLSearchParams(window.location.search);
    const autostart = params.get('autostart') === '1';
    const initial = createInitialGardenState(autostart, selectedStageId(), difficulty());
    setGame(initial);
    syncBodyState(initial.phase);
    drawCanvas(initial);

    // Loop de renderização fluida da simulação a 60fps
    const frame = (ts: number) => {
      const rawDt = Math.min(0.08, (ts - lastTs) / 1000);
      lastTs = ts;
      const cur = game();

      if (cur.phase === 'playing') {
        const next = stepGardenSimulation(cur, rawDt);
        setGame(next);

        // Se houver transição de fase
        if (next.phase !== cur.phase) {
          syncBodyState(next.phase);
          if (next.phase === 'victory') {
            playVictoryFanfare(muted());
            onVictory(next);
          } else if (next.phase === 'gameover') {
            playErrorBuzz(muted());
          }
        }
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

      // Enter ou Espaço na tela de título inicia a partida
      if (cur.phase === 'title' && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        startRun();
        return;
      }

      // Atalho de pausa
      if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
        if (cur.phase === 'playing' || cur.phase === 'paused') {
          e.preventDefault();
          togglePause();
          return;
        }
      }

      // Atalho de som
      if (e.key === 'm' || e.key === 'M') {
        toggleSound();
        return;
      }

      // Atalhos de seleção de torre 1-4
      if (['1', '2', '3', '4'].includes(e.key)) {
        const idx = Number(e.key) - 1;
        selectTower(TOWER_KINDS[idx]);
        return;
      }

      // Atalho de habilidade especial (Brisa Purificadora: B ou Espaço em jogo)
      if (cur.phase === 'playing' && (e.key === 'b' || e.key === 'B' || e.key === ' ')) {
        e.preventDefault();
        triggerSkill();
        return;
      }

      // Atalho de evolução da torre selecionada (tecla U)
      if (cur.phase === 'playing' && (e.key === 'u' || e.key === 'U')) {
        const slot = selectedSlot();
        if (slot) {
          e.preventDefault();
          upgradeSlot(slot.index);
          return;
        }
      }

      // Digitação direta de glifos em jogo
      if (cur.phase === 'playing' && e.key.length === 1) {
        const res = handleGardenKey(cur, e.key);
        if (res.event !== 'none') {
          e.preventDefault();
          setGame(res.state);

          if (res.event === 'kill') {
            playKillChime(muted());
            playDewHarvest(muted());
          } else if (res.event === 'hit') {
            playTowerShot(muted());
          } else {
            playErrorBuzz(muted());
          }
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
  });

  onCleanup(() => {
    if (rafId) window.cancelAnimationFrame(rafId);
  });

  const stage = createMemo(() => {
    return GARDEN_STAGES.find((s) => s.id === selectedStageId()) ?? GARDEN_STAGES[0];
  });

  const selectedSlotTower = createMemo(() => {
    const slot = selectedSlot();
    if (!slot) return null;
    return game().towers.find((t) => t.slotIndex === slot.index) ?? null;
  });

  function syncBodyState(phase: GardenState['phase']) {
    if (typeof document === 'undefined') return;
    document.body.dataset.state = phase === 'victory' ? 'gameover' : phase;
  }

  function toggleSound() {
    const next = !muted();
    setMuted(next);
    localStorage.setItem('typesmooth_sound_muted', String(next));
  }

  function startRun() {
    const next = createInitialGardenState(true, selectedStageId(), difficulty());
    setGame(next);
    setFeedback(null);
    setSelectedSlot(null);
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

  function selectStage(s: GardenStageSpec) {
    setSelectedStageId(s.id);
    const next = createInitialGardenState(false, s.id, difficulty());
    setGame(next);
    setFeedback(null);
    setSelectedSlot(null);
  }

  function selectDifficulty(d: GardenDifficulty) {
    setDifficulty(d);
    const next = createInitialGardenState(false, selectedStageId(), d);
    setGame(next);
    setFeedback(null);
  }

  function selectTower(kind: TowerKind) {
    setGame((g) => ({ ...g, selectedTowerKind: kind }));
  }

  function tryPlant(slotIndex: number) {
    const cur = game();
    if (cur.phase !== 'playing') return;

    // Se já existe torre, seleciona para exibir opções de evolução/remoção
    const existing = cur.towers.find((t) => t.slotIndex === slotIndex);
    if (existing) {
      setSelectedSlot(GARDEN_SLOTS[slotIndex]);
      setFeedback(`Torre selecionada no Canteiro ${slotIndex + 1} (Nv. ${existing.level}).`);
      return;
    }

    const res = plantTowerOnSlot(cur, slotIndex, cur.selectedTowerKind);
    if (!res.ok) {
      setFeedback(res.reason);
      playErrorBuzz(muted());
      return;
    }
    setGame(res.state);
    setSelectedSlot(GARDEN_SLOTS[slotIndex]);
    setFeedback(`Torre ${TOWER_SPECS[cur.selectedTowerKind].name} plantada com sucesso!`);
    playTowerShot(muted());
  }

  function upgradeSlot(slotIndex: number) {
    const cur = game();
    if (cur.phase !== 'playing') return;
    const res = upgradeTowerOnSlot(cur, slotIndex);
    if (!res.ok) {
      setFeedback(res.reason);
      playErrorBuzz(muted());
      return;
    }
    setGame(res.state);
    const tower = res.state.towers.find((t) => t.slotIndex === slotIndex);
    setFeedback(`Torre evoluída para Nível ${tower?.level ?? 2}! Mais alcance e cadência.`);
    playDewHarvest(muted());
  }

  function removeSlot(slotIndex: number) {
    const cur = game();
    if (cur.phase !== 'playing') return;
    const next = removeTowerOnSlot(cur, slotIndex);
    setGame(next);
    setSelectedSlot(null);
    setFeedback(`Torre removida do Canteiro ${slotIndex + 1}. Parte da seiva foi reembolsada.`);
  }

  function triggerSkill() {
    const cur = game();
    const res = triggerGardenSkill(cur);
    if (!res.ok) {
      setFeedback(res.reason);
      return;
    }
    setGame(res.state);
    setFeedback('Brisa Purificadora ativada! Sombreados sofreram dano e lentidão.');
    playDewHarvest(muted());
  }

  function onVictory(state: GardenState) {
    const stg = stage();
    const cur = appState();
    const metrics = computeGardenMetrics(state);

    const prevBest = cur.gardenProgress?.bestScoreByStage[stg.id] ?? 0;
    const newBest = Math.max(prevBest, state.score);

    const completed = new Set(cur.gardenProgress?.completedStages ?? []);
    completed.add(stg.id);

    const updated: AppPersistedSandbox = {
      ...cur,
      economy: {
        ...cur.economy,
        crystals: cur.economy.crystals + stg.rewardCrystals,
      },
      profile: {
        ...cur.profile,
        revision: cur.profile.revision + 1,
      },
      gardenProgress: {
        completedStages: Array.from(completed),
        bestScoreByStage: {
          ...cur.gardenProgress?.bestScoreByStage,
          [stg.id]: newBest,
        },
        highestStageIndex: Math.max(cur.gardenProgress?.highestStageIndex ?? 0, GARDEN_STAGES.findIndex((s) => s.id === stg.id) + 1),
      },
      gameMetricsHistory: [
        {
          id: `gard-${Date.now()}`,
          gameKey: 'garden',
          stageOrChapterId: stg.id,
          difficulty: state.difficulty,
          outcome: 'victory',
          score: state.score,
          wpm: metrics.wpm,
          accuracy: metrics.accuracy,
          errors: metrics.errors,
          xpEarned: stg.rewardXp,
          crystalsEarned: stg.rewardCrystals,
          recordedAt: new Date().toISOString(),
        },
        ...(cur.gameMetricsHistory ?? []).slice(0, 19),
      ],
    };

    setAppState(updated);
    saveLocalState(updated);
  }

  // Desenho rico e nítido do campo de batalha botânico no Canvas
  function drawCanvas(state: GardenState) {
    const canvas = canvasEl;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Fundo do solo botânico escuro de alto contraste
    const bgGrad = ctx.createLinearGradient(0, 0, w, h);
    bgGrad.addColorStop(0, '#0a1d13');
    bgGrad.addColorStop(1, '#06130b');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // Linhas de grade e trilhas botânicas de pedra suave
    for (let lane = 0; lane < 3; lane++) {
      const y = laneY(lane);

      // Leito da trilha
      const laneGrad = ctx.createLinearGradient(70, y - 28, 70, y + 28);
      laneGrad.addColorStop(0, '#102d1e');
      laneGrad.addColorStop(0.5, '#153825');
      laneGrad.addColorStop(1, '#102d1e');
      ctx.fillStyle = laneGrad;
      ctx.fillRect(70, y - 28, w - 85, 56);

      // Bordas da trilha
      ctx.strokeStyle = '#1d4832';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(70, y - 28, w - 85, 56);

      // Traçado central luminoso da trilha
      ctx.strokeStyle = 'rgba(72, 187, 120, 0.12)';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 8]);
      ctx.beginPath();
      ctx.moveTo(80, y);
      ctx.lineTo(w - 20, y);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Núcleo Botânico (Lado Esquerdo)
    const coreHpPct = state.coreHp / state.maxCoreHp;
    const coreColor = coreHpPct > 0.4 ? '#1c6b3f' : '#dc2626';

    // Aura pulsante ao redor do núcleo
    ctx.fillStyle = coreHpPct > 0.4 ? 'rgba(72, 187, 120, 0.16)' : 'rgba(239, 68, 68, 0.2)';
    ctx.beginPath();
    ctx.arc(54, 230, 46, 0, Math.PI * 2);
    ctx.fill();

    // Esfera do Núcleo
    const coreGrad = ctx.createRadialGradient(50, 224, 6, 54, 230, 36);
    coreGrad.addColorStop(0, '#a7e2b9');
    coreGrad.addColorStop(0.6, coreColor);
    coreGrad.addColorStop(1, '#092113');
    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.arc(54, 230, 36, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('NÚCLEO', 54, 224);
    ctx.font = 'bold 15px "JetBrains Mono", monospace';
    ctx.fillText(`${state.coreHp}`, 54, 242);

    // Canteiros e Torres Plantadas
    const selected = selectedSlot();
    for (const slot of GARDEN_SLOTS) {
      const tower = state.towers.find((t) => t.slotIndex === slot.index);
      const isSlotActive = selected?.index === slot.index;

      // Anel de alcance se o slot ou torre estiver selecionado
      if (isSlotActive) {
        const spec = tower ? TOWER_SPECS[tower.kind] : TOWER_SPECS[state.selectedTowerKind];
        const range = spec.range * (tower?.level === 3 ? 1.35 : tower?.level === 2 ? 1.18 : 1.0);
        ctx.strokeStyle = 'rgba(167, 226, 185, 0.35)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.arc(slot.x, slot.y - 40, range, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      if (!tower) {
        // Canteiro vazio pronto para plantio
        ctx.fillStyle = isSlotActive ? 'rgba(72, 187, 120, 0.18)' : 'rgba(255, 255, 255, 0.04)';
        ctx.fillRect(slot.x - 22, slot.y - 56, 44, 32);

        ctx.strokeStyle = isSlotActive ? '#67bd85' : '#2b523c';
        ctx.lineWidth = isSlotActive ? 2 : 1;
        ctx.setLineDash([4, 4]);
        ctx.strokeRect(slot.x - 22, slot.y - 56, 44, 32);
        ctx.setLineDash([]);

        ctx.fillStyle = isSlotActive ? '#a7e2b9' : '#57836b';
        ctx.font = 'bold 11px font-mono';
        ctx.textAlign = 'center';
        ctx.fillText(`C${slot.index + 1}`, slot.x, slot.y - 36);
      } else {
        const spec = TOWER_SPECS[tower.kind];
        const towerX = slot.x;
        const towerY = slot.y - 40;

        // Base da torre com sombra
        ctx.fillStyle = '#061a0f';
        ctx.beginPath();
        ctx.ellipse(towerX, towerY + 12, 18, 6, 0, 0, Math.PI * 2);
        ctx.fill();

        // Corpo da torre
        ctx.fillStyle = tower.fireFlash > 0 ? '#ffffff' : spec.color;
        ctx.beginPath();
        ctx.arc(towerX, towerY, 17, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = isSlotActive ? '#ffffff' : '#0c2e1c';
        ctx.lineWidth = isSlotActive ? 2.5 : 1.5;
        ctx.stroke();

        // Hotkey e estrelas de nível (★, ★★, ★★★)
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(spec.hotkey, towerX, towerY + 4);

        // Estrelas de nível em cima
        const stars = tower.level === 3 ? '★★★' : tower.level === 2 ? '★★' : '★';
        ctx.fillStyle = tower.level >= 2 ? '#fcd34d' : '#8fd2a3';
        ctx.font = 'bold 9px sans-serif';
        ctx.fillText(stars, towerX, towerY - 21);
      }
    }

    // Projéteis e raios de disparo
    for (const p of state.projectiles) {
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(p.fromX, p.fromY - 40);
      ctx.lineTo(p.toX, p.toY);
      ctx.stroke();

      // Brilho na ponta do projétil
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(p.toX, p.toY, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Sombreados / Inimigos
    for (const e of state.enemies) {
      const pos = enemyPosition(e);
      const isBoss = e.kind === 'arauto';
      const isShielded = e.kind === 'blindado';
      const isSpecter = e.kind === 'espectro';
      const radius = isBoss ? 26 : isShielded ? 20 : 16;

      ctx.save();
      if (e.dyingTimer !== null) {
        ctx.globalAlpha = Math.max(0.1, e.dyingTimer / 0.3);
      }

      // Sombra projetada no chão
      ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
      ctx.beginPath();
      ctx.ellipse(pos.x, pos.y + radius + 2, radius * 0.9, 6, 0, 0, Math.PI * 2);
      ctx.fill();

      // Aura de status de lentidão
      if (e.slowTimer > 0) {
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, radius + 4, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Corpo do Sombreado
      ctx.fillStyle =
        e.hitFlash > 0
          ? '#ffffff'
          : isShielded
            ? '#d97706'
            : isSpecter
              ? '#0284c7'
              : isBoss
                ? '#e11d48'
                : '#334155';
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = isBoss ? '#fbbf24' : '#1e293b';
      ctx.lineWidth = isBoss ? 3 : 1.5;
      ctx.stroke();

      // Card de Digitação de Glifos acima do Sombreado
      if (e.dyingTimer === null) {
        const typedPart = e.word.slice(0, e.typedPrefix);
        const restPart = e.word.slice(e.typedPrefix);

        ctx.font = 'bold 15px "JetBrains Mono", monospace';
        const totalW = ctx.measureText(e.word).width + 16;

        // Fundo nítido do card de palavra
        ctx.fillStyle = isBoss ? '#4c0519' : '#05130b';
        ctx.fillRect(pos.x - totalW / 2, pos.y - radius - 28, totalW, 22);

        ctx.strokeStyle = e.typedPrefix > 0 ? '#48bb78' : isBoss ? '#f43f5e' : '#2b523c';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(pos.x - totalW / 2, pos.y - radius - 28, totalW, 22);

        // Letras já digitadas (Verde Brilhante) e restantes (Brancas nítidas)
        ctx.textAlign = 'left';
        const startX = pos.x - ctx.measureText(e.word).width / 2;

        ctx.fillStyle = '#48bb78';
        ctx.fillText(typedPart, startX, pos.y - radius - 12);

        const typedW = ctx.measureText(typedPart).width;
        ctx.fillStyle = '#ffffff';
        ctx.fillText(restPart, startX + typedW, pos.y - radius - 12);
      }

      ctx.restore();
    }
  }

  return (
    <div class="space-y-6 animate-page-enter">
      <DailyMissionTracker isPlaying={() => game().phase === 'playing'} />
      {/* Seletor de Fases e Dificuldade */}
      <div class="botanical-card rounded-2xl p-5 space-y-4">
        <div class="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-[#a7d6b5]/60 pb-4">
          <div>
            <h2 class="text-xl font-bold text-[#112d1e] flex items-center gap-2">
              <KeycapIcon name="sprout" size="sm" />
              <span>Jardim de Glifos · 5 Fases de Defesa Rúnica</span>
            </h2>
            <p class="text-xs text-[#28533b] mt-0.5">
              Defenda o Núcleo Botânico digitando glifos exibidos e plantando/evoluindo torres com seiva.
            </p>
          </div>

          <div class="flex items-center gap-2" role="group" aria-label="Dificuldade da defesa">
            <span class="text-xs font-bold text-[#28533b]">Dificuldade:</span>
            <For each={['brisa', 'padrao', 'tempestade'] as GardenDifficulty[]}>
              {(d) => (
                <button
                  type="button"
                  onClick={() => selectDifficulty(d)}
                  class={[
                    'px-3 py-1.5 rounded-lg text-xs font-semibold btn-smooth capitalize',
                    difficulty() === d
                      ? 'bg-[#1c6b3f] text-white shadow-[0_2px_0_#104226]'
                      : 'bg-[#e5f6ea] text-[#1c6b3f] hover:bg-[#d2ebd8]',
                  ]}
                >
                  {d}
                </button>
              )}
            </For>
          </div>
        </div>

        {/* Grade das 5 Fases */}
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <For each={GARDEN_STAGES}>
            {(s, idx) => {
              const isSelected = createMemo(() => selectedStageId() === s.id);
              const isCleared = createMemo(() => appState().gardenProgress?.completedStages?.includes(s.id));
              const bestScore = createMemo(() => appState().gardenProgress?.bestScoreByStage?.[s.id] ?? 0);

              return (
                <button
                  type="button"
                  onClick={() => selectStage(s)}
                  class={[
                    'p-3.5 rounded-xl text-left border btn-smooth flex flex-col justify-between transition-all',
                    isSelected()
                      ? 'bg-[#eaf7ee] border-[#1c6b3f] shadow-[0_3px_0_#1c6b3f]'
                      : 'bg-[#fcfffd] border-[#a7d6b5] hover:bg-[#f3faf5]',
                  ]}
                >
                  <div>
                    <div class="flex items-center justify-between text-[11px] font-bold text-[#1c6b3f] mb-1">
                      <span>Fase {idx() + 1}</span>
                      <span class="text-xs">{isCleared() ? '⭐ Concluída' : '⭕ Livre'}</span>
                    </div>
                    <div class="text-xs font-bold text-[#112d1e] line-clamp-1">{s.title}</div>
                    <div class="text-[11px] text-[#28533b] line-clamp-2 mt-1 leading-snug">{s.subtitle}</div>
                  </div>

                  <div class="mt-3 pt-2 border-t border-[#a7d6b5]/50 flex items-center justify-between text-[10px] text-[#28533b] font-mono">
                    <span>{s.waves} ondas</span>
                    <Show when={bestScore() > 0}>
                      <span class="font-bold text-[#1c6b3f]">{bestScore()} pts</span>
                    </Show>
                  </div>
                </button>
              );
            }}
          </For>
        </div>
      </div>

      {/* Painel do Jogo e Informações de Batalha */}
      <div class="botanical-card rounded-2xl p-5 space-y-4">
        {/* HUD de Status */}
        <div class="flex flex-wrap items-center justify-between gap-4 border-b border-[#a7d6b5]/60 pb-3">
          <div class="flex flex-wrap items-center gap-6 tabular-nums">
            <div class="flex items-center gap-2">
              <span class="w-3 h-3 rounded-full bg-[#1c6b3f] animate-pulse"></span>
              <div>
                <div class="text-[11px] font-bold text-[#28533b] uppercase tracking-wider">Núcleo</div>
                <div class="text-lg font-bold text-[#112d1e]">{game().coreHp} / {game().maxCoreHp} HP</div>
              </div>
            </div>

            <div>
              <div class="text-[11px] font-bold text-[#28533b] uppercase tracking-wider">Onda</div>
              <div class="text-lg font-bold text-[#112d1e]">{game().wave} / {game().maxWaves}</div>
            </div>

            <div>
              <div class="text-[11px] font-bold text-[#28533b] uppercase tracking-wider">Seiva</div>
              <div class="text-lg font-bold text-[#1c6b3f]">{game().sap} 💧</div>
            </div>

            <div>
              <div class="text-[11px] font-bold text-[#28533b] uppercase tracking-wider">Combo · Pontos</div>
              <div class="text-lg font-bold text-[#112d1e]">{game().combo}× · {game().score}</div>
            </div>
          </div>

          <div class="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleSound}
              class="px-3 py-1.5 rounded-lg border border-[#a7d6b5] bg-white text-xs font-semibold text-[#1c6b3f] hover:bg-[#eaf7ee] btn-smooth flex items-center gap-1.5"
            >
              <span>{muted() ? '🔇 Som Desligado' : '🔊 Som Ligado'}</span>
            </button>

            <Show when={game().phase === 'playing' || game().phase === 'paused'}>
              <button
                type="button"
                onClick={togglePause}
                class="px-3 py-1.5 rounded-lg border border-[#a7d6b5] bg-white text-xs font-semibold text-[#1c6b3f] hover:bg-[#eaf7ee] btn-smooth"
              >
                {game().phase === 'paused' ? '▶ Retomar [P]' : '⏸ Pausar [P]'}
              </button>
            </Show>

            <button
              type="button"
              onClick={startRun}
              class="px-4 py-1.5 rounded-lg bg-[#1c6b3f] text-white text-xs font-bold hover:bg-[#145330] btn-smooth shadow-[0_2px_0_#104226]"
            >
              {game().phase === 'title' ? 'Iniciar Partida' : 'Reiniciar [R]'}
            </button>
          </div>
        </div>

        {/* Canvas da Batalha de Glifos */}
        <div class="relative bg-slate-950 border-2 border-[#1c6b3f] rounded-2xl overflow-hidden shadow-[0_4px_0_#0a1810]">
          <canvas
            ref={(el) => {
              canvasEl = el;
            }}
            onClick={(e) => {
              if (!canvasEl || game().phase !== 'playing') return;
              const rect = canvasEl.getBoundingClientRect();
              const x = ((e.clientX - rect.left) / rect.width) * canvasEl.width;
              const y = ((e.clientY - rect.top) / rect.height) * canvasEl.height;
              for (const slot of GARDEN_SLOTS) {
                if (Math.abs(x - slot.x) <= 28 && Math.abs(y - (slot.y - 40)) <= 28) {
                  tryPlant(slot.index);
                  break;
                }
              }
            }}
            width={820}
            height={460}
            data-testid="garden-canvas"
            class="w-full h-auto block cursor-crosshair"
          />

          {/* Tela de Título */}
          <Show when={game().phase === 'title'}>
            <div class="absolute inset-0 bg-slate-950/85 backdrop-blur-xs flex flex-col items-center justify-center p-6 text-center text-white">
              <span class="text-xs font-bold font-mono uppercase tracking-widest text-[#8fd2a3]">Fase: {stage().title}</span>
              <h2 class="text-3xl sm:text-4xl font-bold mt-1">Jardim de Glifos</h2>
              <p class="text-sm text-slate-300 max-w-lg mt-2">
                Defenda o Núcleo Botânico digitando as palavras rúnicas dos sombreados. Plante torres com seiva e use habilidades de vento para conter as ondas.
              </p>
              <button
                type="button"
                data-start="true"
                onClick={startRun}
                class="mt-6 px-7 py-3 rounded-xl bg-[#1c6b3f] hover:bg-[#145330] text-white text-base font-bold btn-smooth shadow-[0_3px_0_#104226]"
              >
                Começar Defesa [Enter]
              </button>
              <p class="text-xs text-slate-400 mt-4">
                Digite diretamente no teclado · Teclas 1–4 escolhem torres · B ativa Brisa Purificadora · P pausa
              </p>
            </div>
          </Show>

          {/* Tela de Pausa */}
          <Show when={game().phase === 'paused'}>
            <div class="absolute inset-0 bg-slate-950/85 flex flex-col items-center justify-center p-6 text-center text-white">
              <h2 class="text-2xl font-bold">Defesa Pausada</h2>
              <div class="mt-5 flex items-center gap-3">
                <button
                  type="button"
                  onClick={togglePause}
                  class="px-5 py-2.5 rounded-xl bg-[#1c6b3f] hover:bg-[#145330] text-white text-sm font-bold btn-smooth"
                >
                  Retomar [P]
                </button>
                <button
                  type="button"
                  onClick={startRun}
                  class="px-5 py-2.5 rounded-xl border border-slate-600 text-slate-200 text-sm font-semibold hover:bg-slate-800 btn-smooth"
                >
                  Recomeçar
                </button>
              </div>
            </div>
          </Show>

          {/* Tela de Vitória ou Game Over */}
          <Show when={game().phase === 'gameover' || game().phase === 'victory'}>
            <div class="absolute inset-0 bg-slate-950/90 backdrop-blur-xs flex flex-col items-center justify-center p-6 text-center text-white animate-card-enter">
              <div class="inline-flex items-center justify-center w-16 h-16 rounded-full bg-[#1c6b3f]/30 border-2 border-[#1c6b3f] text-3xl mb-2">
                {game().phase === 'victory' ? '🏆' : '🍂'}
              </div>
              <h2 class="text-3xl font-bold">
                {game().phase === 'victory' ? 'Jardim Protegido com Sucesso!' : 'O Núcleo Foi Drenado'}
              </h2>
              <p class="text-sm text-slate-300 mt-2 max-w-md tabular-nums">
                Fase {stage().title} · Onda {game().wave}/{game().maxWaves} · {game().wordsDefeated} glifos derrotados · {game().score} pontos
              </p>

              <Show when={game().phase === 'victory'}>
                <div class="inline-flex items-center gap-3 px-4 py-2 rounded-xl bg-[#1c6b3f]/30 border border-[#8fd2a3] text-xs font-semibold text-[#a7e2b9] mt-3">
                  <span>+{stage().rewardXp} XP</span>
                  <span>·</span>
                  <span>+{stage().rewardCrystals} Cristais</span>
                </div>
              </Show>

              <button
                type="button"
                data-start="true"
                onClick={startRun}
                class="mt-6 px-6 py-2.5 rounded-xl bg-[#1c6b3f] hover:bg-[#145330] text-white text-sm font-bold btn-smooth"
              >
                Jogar Novamente
              </button>
            </div>
          </Show>
        </div>

        {/* Barra de Ações: Torres, Habilidades e Painel de Evolução */}
        <div class="space-y-3 pt-2">
          <div class="flex flex-wrap items-center justify-between gap-3">
            {/* Escolha de Torre */}
            <div class="flex flex-wrap items-center gap-2" role="group" aria-label="Selecionar torre para plantar">
              <span class="text-xs font-bold text-[#28533b] mr-1">Plantar:</span>
              <For each={TOWER_KINDS}>
                {(kind) => {
                  const spec = TOWER_SPECS[kind];
                  const isSelected = createMemo(() => game().selectedTowerKind === kind);
                  return (
                    <button
                      type="button"
                      onClick={() => selectTower(kind)}
                      class={[
                        'px-3 py-2 rounded-xl border text-left text-xs btn-smooth',
                        isSelected()
                          ? 'bg-[#1c6b3f] text-white border-[#1c6b3f] shadow-[0_2px_0_#104226]'
                          : 'bg-[#fcfffd] text-[#112d1e] border-[#a7d6b5] hover:bg-[#eaf7ee]',
                      ]}
                    >
                      <div class="font-bold flex items-center gap-1.5">
                        <span class="w-2.5 h-2.5 rounded-full inline-block" style={{ 'background-color': spec.color }}></span>
                        <span>[{spec.hotkey}] {spec.name}</span>
                        <span class="opacity-80">· {spec.costSap}💧</span>
                      </div>
                      <div class="text-[10px] opacity-85 mt-0.5">{spec.role}</div>
                    </button>
                  );
                }}
              </For>
            </div>

            {/* Habilidade Especial: Brisa Purificadora */}
            <button
              type="button"
              disabled={game().phase !== 'playing' || game().skillCooldown > 0}
              onClick={triggerSkill}
              class="px-4 py-2.5 rounded-xl bg-[#278552] disabled:bg-slate-300 disabled:text-slate-600 text-white text-xs font-bold hover:bg-[#1c6b3f] btn-smooth flex items-center gap-2 shadow-[0_2px_0_#104226]"
            >
              <span>💨 Brisa Purificadora [B]</span>
              <Show when={game().skillCooldown > 0}>
                <span class="font-mono text-[10px]">({Math.ceil(game().skillCooldown)}s)</span>
              </Show>
            </button>
          </div>

          {/* Painel de Torre Selecionada (Evolução / Remoção) */}
          <Show when={selectedSlotTower()}>
            {(tower) => {
              const spec = TOWER_SPECS[tower().kind];
              const upgradeCost = getTowerUpgradeCost(tower());
              const canUpgrade = tower().level < 3 && game().sap >= upgradeCost;

              return (
                <div class="p-4 rounded-xl bg-[#eaf7ee] border-2 border-[#1c6b3f] flex flex-wrap items-center justify-between gap-4 animate-card-enter">
                  <div class="flex items-center gap-3">
                    <span class="w-10 h-10 rounded-xl bg-[#1c6b3f] text-white font-bold flex items-center justify-center text-sm">
                      {spec.hotkey}
                    </span>
                    <div>
                      <div class="text-sm font-bold text-[#112d1e]">
                        {spec.name} · Canteiro {(selectedSlot()?.index ?? 0) + 1}
                      </div>
                      <div class="text-xs text-[#28533b]">
                        Nível {tower().level} ({tower().level === 3 ? '★★★ Máximo' : tower().level === 2 ? '★★ Avançado' : '★ Básico'}) · {spec.role}
                      </div>
                    </div>
                  </div>

                  <div class="flex items-center gap-2">
                    <Show when={tower().level < 3}>
                      <button
                        type="button"
                        disabled={!canUpgrade}
                        onClick={() => upgradeSlot(tower().slotIndex)}
                        class="px-4 py-2 rounded-xl bg-[#1c6b3f] disabled:bg-slate-300 text-white text-xs font-bold btn-smooth shadow-[0_2px_0_#104226]"
                      >
                        Evoluir para Nv. {tower().level + 1} ({upgradeCost} Seiva) [U]
                      </button>
                    </Show>

                    <button
                      type="button"
                      onClick={() => removeSlot(tower().slotIndex)}
                      class="px-3.5 py-2 rounded-xl border border-red-300 bg-white text-red-700 text-xs font-semibold hover:bg-red-50 btn-smooth"
                    >
                      Remover (Reembolso Seiva)
                    </button>
                  </div>
                </div>
              );
            }}
          </Show>

          {/* Notificação de Feedback */}
          <Show when={feedback()}>
            {(msg) => (
              <p class="text-xs font-semibold text-[#1c6b3f] bg-[#eaf7ee] border border-[#a7d6b5] rounded-lg p-2.5" role="status">
                {msg()}
              </p>
            )}
          </Show>
        </div>
      </div>
    </div>
  );
}
