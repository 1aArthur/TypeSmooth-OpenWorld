export type TowerKind = 'semente' | 'prisma' | 'bastao' | 'orbe';

export type EnemyKind = 'rastejante' | 'blindado' | 'espectro' | 'arauto';

export type GardenDifficulty = 'brisa' | 'padrao' | 'tempestade';

export interface TowerSpec {
  kind: TowerKind;
  name: string;
  role: string;
  costSap: number;
  range: number;
  damage: number;
  cooldownSec: number;
  hotkey: string;
  color: string;
}

export const TOWER_SPECS: Record<TowerKind, TowerSpec> = {
  semente: {
    kind: 'semente',
    name: 'Torre Semente',
    role: 'Disparo rápido de curto alcance',
    costSap: 25,
    range: 195,
    damage: 15,
    cooldownSec: 0.62,
    hotkey: '1',
    color: '#16a34a',
  },
  prisma: {
    kind: 'prisma',
    name: 'Torre Prisma',
    role: 'Feixe preciso de longo alcance',
    costSap: 45,
    range: 295,
    damage: 34,
    cooldownSec: 1.2,
    hotkey: '2',
    color: '#0f766e',
  },
  bastao: {
    kind: 'bastao',
    name: 'Bastão de Seiva',
    role: 'Desacelera sombreados na rota',
    costSap: 40,
    range: 205,
    damage: 13,
    cooldownSec: 0.95,
    hotkey: '3',
    color: '#65a30d',
  },
  orbe: {
    kind: 'orbe',
    name: 'Orbe Solar',
    role: 'Pulso de área para grupos',
    costSap: 65,
    range: 225,
    damage: 28,
    cooldownSec: 1.45,
    hotkey: '4',
    color: '#d97706',
  },
};

export interface GardenStageSpec {
  id: string;
  title: string;
  subtitle: string;
  waves: number;
  startingSap: number;
  rewardXp: number;
  rewardCrystals: number;
}

export const GARDEN_STAGES: readonly GardenStageSpec[] = [
  {
    id: 'jardim-fase-1',
    title: 'Alameda das Sementes',
    subtitle: 'Três trilhas serenas com palavras curtas para cultivar as primeiras torres.',
    waves: 3,
    startingSap: 65,
    rewardXp: 40,
    rewardCrystals: 10,
  },
  {
    id: 'jardim-fase-2',
    title: 'Bosque do Orvalho',
    subtitle: 'Espectros velozes surgem cedo; combine Bastão de Seiva com precisão.',
    waves: 4,
    startingSap: 75,
    rewardXp: 55,
    rewardCrystals: 14,
  },
  {
    id: 'jardim-fase-3',
    title: 'Canteiro dos Ciprestes',
    subtitle: 'Carapaças blindadas exigem upgrades de torre até o Nível 3.',
    waves: 5,
    startingSap: 80,
    rewardXp: 75,
    rewardCrystals: 18,
  },
  {
    id: 'jardim-fase-4',
    title: 'Ponte da Seiva Dourada',
    subtitle: 'Ondas sincronizadas com Arautos nos três caminhos ao mesmo tempo.',
    waves: 5,
    startingSap: 90,
    rewardXp: 95,
    rewardCrystals: 24,
  },
  {
    id: 'jardim-fase-5',
    title: 'Coração da Floresta',
    subtitle: 'Desafio máximo com seis ondas contínuas e palavras compostas.',
    waves: 6,
    startingSap: 100,
    rewardXp: 120,
    rewardCrystals: 30,
  },
];

export const GARDEN_DIFFICULTIES: Record<
  GardenDifficulty,
  { label: string; hpMult: number; speedMult: number; sapMult: number; rewardMult: number }
> = {
  brisa: { label: 'Brisa', hpMult: 0.82, speedMult: 0.8, sapMult: 1.25, rewardMult: 0.85 },
  padrao: { label: 'Padrão', hpMult: 1.0, speedMult: 1.0, sapMult: 1.0, rewardMult: 1.0 },
  tempestade: { label: 'Tempestade', hpMult: 1.24, speedMult: 1.18, sapMult: 0.9, rewardMult: 1.3 },
};

export function getGardenDifficultyMeta(difficulty: GardenDifficulty) {
  return GARDEN_DIFFICULTIES[difficulty];
}

export interface GardenTower {
  id: string;
  kind: TowerKind;
  slotIndex: number;
  x: number;
  y: number;
  level: 1 | 2 | 3;
  cooldownRemaining: number;
  fireFlash: number;
}

export interface GardenEnemy {
  id: string;
  kind: EnemyKind;
  lane: number; // 0, 1, 2
  progress: number; // 0 (spawn) -> 1 (núcleo)
  speed: number; // progress per second
  hp: number;
  maxHp: number;
  word: string;
  typedPrefix: number;
  slowTimer: number;
  hitFlash: number;
  dyingTimer: number | null;
}

export interface GardenSlot {
  index: number;
  x: number;
  y: number;
  lane: number;
}

export interface GardenProjectile {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  color: string;
  ttl: number;
}

export interface GardenState {
  phase: 'title' | 'playing' | 'paused' | 'victory' | 'gameover';
  stageId: string;
  difficulty: GardenDifficulty;
  wave: number;
  maxWaves: number;
  coreHp: number;
  maxCoreHp: number;
  sap: number;
  score: number;
  combo: number;
  wordsDefeated: number;
  typedChars: number;
  correctChars: number;
  errors: number;
  elapsedMs: number;
  selectedTowerKind: TowerKind;
  selectedSlotIndex: number;
  skillCooldown: number;
  towers: GardenTower[];
  enemies: GardenEnemy[];
  projectiles: GardenProjectile[];
  spawnQueue: Array<{ kind: EnemyKind; lane: number; delay: number }>;
  hitstopTimer: number;
  activeTargetId: string | null;
}

export const GARDEN_SLOTS: readonly GardenSlot[] = [
  { index: 0, x: 185, y: 115, lane: 0 },
  { index: 1, x: 370, y: 115, lane: 0 },
  { index: 2, x: 555, y: 115, lane: 0 },
  { index: 3, x: 185, y: 230, lane: 1 },
  { index: 4, x: 370, y: 230, lane: 1 },
  { index: 5, x: 555, y: 230, lane: 1 },
  { index: 6, x: 185, y: 345, lane: 2 },
  { index: 7, x: 370, y: 345, lane: 2 },
  { index: 8, x: 555, y: 345, lane: 2 },
];

const GLYPH_WORDS: Record<EnemyKind, string[]> = {
  rastejante: ['sol', 'luz', 'flor', 'ramo', 'raiz', 'folha', 'gota', 'vento', 'seiva', 'brotar'],
  blindado: ['tronco', 'casca', 'pedra', 'rocha', 'muralha', 'escudo', 'ferro', 'carvalho'],
  espectro: ['bruma', 'sombra', 'nevoa', 'nuvem', 'vulto', 'eco', 'noite', 'orvalho'],
  arauto: ['tempestade', 'horizonte', 'constelacao', 'equilibrio', 'renascimento', 'floresta'],
};

export function laneY(lane: number): number {
  return 115 + lane * 115;
}

export function enemyPosition(enemy: GardenEnemy): { x: number; y: number } {
  const startX = 765;
  const coreX = 72;
  return {
    x: startX - (startX - coreX) * enemy.progress,
    y: laneY(enemy.lane),
  };
}

export function buildWaveQueue(
  wave: number,
  stageIndex = 0,
  difficulty: GardenDifficulty = 'padrao'
): Array<{ kind: EnemyKind; lane: number; delay: number }> {
  const count = 4 + wave * 2 + stageIndex;
  const speedBias = GARDEN_DIFFICULTIES[difficulty].speedMult;
  const items: Array<{ kind: EnemyKind; lane: number; delay: number }> = [];
  for (let i = 0; i < count; i++) {
    let kind: EnemyKind = 'rastejante';
    if ((wave >= 2 || stageIndex >= 1) && i % 4 === 2) kind = 'espectro';
    if ((wave >= 3 || stageIndex >= 2) && i % 5 === 3) kind = 'blindado';
    if ((wave >= 3 || stageIndex >= 3) && i === count - 1) kind = 'arauto';
    items.push({
      kind,
      lane: (i + stageIndex) % 3,
      delay: i === 0 ? 0.55 : Math.max(0.95, (2.2 - wave * 0.14 - stageIndex * 0.1) / speedBias),
    });
  }
  return items;
}

export function createInitialGardenState(
  autostart = false,
  stageId = GARDEN_STAGES[0].id,
  difficulty: GardenDifficulty = 'padrao'
): GardenState {
  const stageIdx = Math.max(0, GARDEN_STAGES.findIndex((s) => s.id === stageId));
  const stage = GARDEN_STAGES[stageIdx] ?? GARDEN_STAGES[0];
  const diff = GARDEN_DIFFICULTIES[difficulty];

  return {
    phase: autostart ? 'playing' : 'title',
    stageId: stage.id,
    difficulty,
    wave: 1,
    maxWaves: stage.waves,
    coreHp: 100,
    maxCoreHp: 100,
    sap: Math.round(stage.startingSap * diff.sapMult),
    score: 0,
    combo: 0,
    wordsDefeated: 0,
    typedChars: 0,
    correctChars: 0,
    errors: 0,
    elapsedMs: 0,
    selectedTowerKind: 'semente',
    selectedSlotIndex: 0,
    skillCooldown: 0,
    towers: [
      {
        id: 't-init',
        kind: 'semente',
        slotIndex: 4,
        x: GARDEN_SLOTS[4].x,
        y: GARDEN_SLOTS[4].y,
        level: 1,
        cooldownRemaining: 0,
        fireFlash: 0,
      },
    ],
    enemies: [],
    projectiles: [],
    spawnQueue: buildWaveQueue(1, stageIdx, difficulty),
    hitstopTimer: 0,
    activeTargetId: null,
  };
}

let nextEntitySeq = 1;

function pickWord(kind: EnemyKind, usedWords: Set<string>): string {
  const list = GLYPH_WORDS[kind];
  for (const w of list) {
    if (!usedWords.has(w)) return w;
  }
  return list[(nextEntitySeq++) % list.length];
}

export function spawnGardenEnemy(state: GardenState, kind: EnemyKind, lane: number): GardenEnemy {
  const stageIdx = Math.max(0, GARDEN_STAGES.findIndex((s) => s.id === state.stageId));
  const diff = GARDEN_DIFFICULTIES[state.difficulty];
  const used = new Set(state.enemies.map((e) => e.word[0]));
  const word = pickWord(kind, used);
  const stats =
    kind === 'blindado'
      ? { hp: 85 + (state.wave + stageIdx) * 10, speed: 0.044 }
      : kind === 'espectro'
        ? { hp: 38 + (state.wave + stageIdx) * 5, speed: 0.086 }
        : kind === 'arauto'
          ? { hp: 145 + (state.wave + stageIdx) * 15, speed: 0.036 }
          : { hp: 42 + (state.wave + stageIdx) * 6, speed: 0.062 };

  const scaledHp = Math.round(stats.hp * diff.hpMult);
  return {
    id: `en-${nextEntitySeq++}`,
    kind,
    lane,
    progress: 0,
    speed: stats.speed * diff.speedMult,
    hp: scaledHp,
    maxHp: scaledHp,
    word,
    typedPrefix: 0,
    slowTimer: 0,
    hitFlash: 0,
    dyingTimer: null,
  };
}

export function getTowerUpgradeCost(tower: GardenTower): number {
  const base = TOWER_SPECS[tower.kind].costSap;
  return tower.level === 1 ? Math.round(base * 0.8) : Math.round(base * 1.25);
}

export function plantTowerOnSlot(
  state: GardenState,
  slotIndex: number,
  kind: TowerKind
): { ok: true; state: GardenState } | { ok: false; reason: string } {
  const slot = GARDEN_SLOTS.find((s) => s.index === slotIndex);
  if (!slot) return { ok: false, reason: 'Canteiro inválido.' };
  if (state.towers.some((t) => t.slotIndex === slotIndex)) {
    return { ok: false, reason: 'Já existe uma torre rúnica neste canteiro. Você pode evoluí-la.' };
  }
  const spec = TOWER_SPECS[kind];
  if (state.sap < spec.costSap) {
    return { ok: false, reason: `Seiva insuficiente (${spec.costSap} necessária).` };
  }
  const newTower: GardenTower = {
    id: `tw-${nextEntitySeq++}`,
    kind,
    slotIndex,
    x: slot.x,
    y: slot.y,
    level: 1,
    cooldownRemaining: 0,
    fireFlash: 0,
  };
  return {
    ok: true,
    state: {
      ...state,
      sap: state.sap - spec.costSap,
      selectedSlotIndex: slotIndex,
      towers: [...state.towers, newTower],
    },
  };
}

export function upgradeTowerOnSlot(
  state: GardenState,
  slotIndex: number
): { ok: true; state: GardenState } | { ok: false; reason: string } {
  const tower = state.towers.find((t) => t.slotIndex === slotIndex);
  if (!tower) return { ok: false, reason: 'Nenhuma torre neste canteiro para evoluir.' };
  if (tower.level >= 3) return { ok: false, reason: 'Esta torre já está no nível máximo (Nv. 3).' };
  const cost = getTowerUpgradeCost(tower);
  if (state.sap < cost) {
    return { ok: false, reason: `Seiva insuficiente para evolução (${cost} necessária).` };
  }
  const nextLevel = (tower.level + 1) as 2 | 3;
  return {
    ok: true,
    state: {
      ...state,
      sap: state.sap - cost,
      towers: state.towers.map((t) =>
        t.id === tower.id ? { ...t, level: nextLevel, fireFlash: 0.25 } : t
      ),
    },
  };
}

export function removeTowerOnSlot(state: GardenState, slotIndex: number): GardenState {
  const tower = state.towers.find((t) => t.slotIndex === slotIndex);
  if (!tower) return state;
  const spec = TOWER_SPECS[tower.kind];
  const invested =
    spec.costSap +
    (tower.level >= 2 ? Math.round(spec.costSap * 0.8) : 0) +
    (tower.level >= 3 ? Math.round(spec.costSap * 1.25) : 0);
  const refund = Math.floor(invested * 0.6);
  return {
    ...state,
    sap: state.sap + refund,
    towers: state.towers.filter((t) => t.id !== tower.id),
  };
}

export function triggerGardenSkill(
  state: GardenState
): { ok: true; state: GardenState } | { ok: false; reason: string } {
  if (state.phase !== 'playing') return { ok: false, reason: 'Inicie a partida para usar a Brisa Purificadora.' };
  if (state.skillCooldown > 0) {
    return {
      ok: false,
      reason: `Brisa Purificadora em recarga (${Math.ceil(state.skillCooldown)}s).`,
    };
  }
  let bonusSap = 0;
  let bonusScore = 0;
  const enemies = state.enemies.map((e) => {
    if (e.dyingTimer !== null) return e;
    const nextHp = e.hp - 30;
    if (nextHp <= 0) {
      bonusSap += 8;
      bonusScore += 60;
      return { ...e, hp: 0, dyingTimer: 0.28, hitFlash: 0.2 };
    }
    return { ...e, hp: nextHp, slowTimer: Math.max(e.slowTimer, 2.5), hitFlash: 0.16 };
  });

  return {
    ok: true,
    state: {
      ...state,
      skillCooldown: 16,
      sap: state.sap + bonusSap,
      score: state.score + bonusScore + 40,
      enemies,
    },
  };
}

export function computeGardenMetrics(state: GardenState): {
  wpm: number;
  accuracy: number;
  errors: number;
} {
  const mins = Math.max(0.05, state.elapsedMs / 60_000);
  const wpm = Math.round(state.correctChars / 5 / mins);
  const accuracy =
    state.typedChars === 0
      ? 100
      : Math.max(0, Math.min(100, Math.round((state.correctChars / state.typedChars) * 100)));
  return { wpm, accuracy, errors: state.errors };
}

export function handleGardenKey(state: GardenState, key: string): {
  state: GardenState;
  event: 'hit' | 'kill' | 'miss' | 'none';
} {
  if (state.phase !== 'playing') return { state, event: 'none' };
  const char = key.toLowerCase();
  if (!/^[a-záéíóúãõâêôç]$/.test(char)) return { state, event: 'none' };

  const alive = state.enemies.filter((e) => e.dyingTimer === null);
  let target = alive.find((e) => e.id === state.activeTargetId);

  if (!target) {
    const candidates = alive
      .filter((e) => e.word[0] === char)
      .sort((a, b) => b.progress - a.progress);
    target = candidates[0];
  }

  if (!target) {
    return {
      state: {
        ...state,
        typedChars: state.typedChars + 1,
        errors: state.errors + 1,
        combo: 0,
      },
      event: 'miss',
    };
  }

  const expected = target.word[target.typedPrefix];
  if (expected !== char) {
    return {
      state: {
        ...state,
        typedChars: state.typedChars + 1,
        errors: state.errors + 1,
        combo: 0,
      },
      event: 'miss',
    };
  }

  const nextPrefix = target.typedPrefix + 1;
  const wordFinished = nextPrefix >= target.word.length;
  const nextCombo = state.combo + 1;
  const comboBonus = Math.min(24, Math.floor(nextCombo / 5) * 4);

  let killed = false;
  const updatedEnemies = state.enemies.map((e) => {
    if (e.id !== target!.id) return e;
    if (!wordFinished) {
      return { ...e, typedPrefix: nextPrefix, hitFlash: 0.12 };
    }
    const nextHp = e.hp - (46 + comboBonus);
    if (nextHp <= 0) {
      killed = true;
      return { ...e, hp: 0, typedPrefix: nextPrefix, hitFlash: 0.18, dyingTimer: 0.3 };
    }
    const used = new Set(state.enemies.map((o) => o.word[0]));
    return {
      ...e,
      hp: nextHp,
      word: pickWord(e.kind, used),
      typedPrefix: 0,
      hitFlash: 0.16,
    };
  });

  return {
    state: {
      ...state,
      enemies: updatedEnemies,
      combo: nextCombo,
      typedChars: state.typedChars + 1,
      correctChars: state.correctChars + 1,
      score: state.score + (killed ? 120 + comboBonus * 2 : 15),
      sap: state.sap + (killed ? 14 : 1),
      wordsDefeated: state.wordsDefeated + (wordFinished ? 1 : 0),
      hitstopTimer: killed ? 0.045 : 0,
      activeTargetId: wordFinished ? null : target.id,
    },
    event: killed ? 'kill' : 'hit',
  };
}

export function stepGardenSimulation(state: GardenState, rawDt: number): GardenState {
  if (state.phase !== 'playing') return state;
  const dt = Math.min(rawDt, 0.05);

  if (state.hitstopTimer > 0) {
    return { ...state, hitstopTimer: Math.max(0, state.hitstopTimer - dt) };
  }

  let sap = state.sap;
  let score = state.score;
  let coreHp = state.coreHp;
  const elapsedMs = state.elapsedMs + dt * 1000;
  const skillCooldown = Math.max(0, state.skillCooldown - dt);
  const spawnQueue = [...state.spawnQueue];
  let enemies = [...state.enemies];
  const projectiles = state.projectiles
    .map((p) => ({ ...p, ttl: p.ttl - dt }))
    .filter((p) => p.ttl > 0);

  if (spawnQueue.length > 0) {
    spawnQueue[0] = { ...spawnQueue[0], delay: spawnQueue[0].delay - dt };
    if (spawnQueue[0].delay <= 0) {
      const next = spawnQueue.shift()!;
      enemies.push(spawnGardenEnemy(state, next.kind, next.lane));
    }
  }

  // Update towers & fire at enemies (scaled by tower level 1..3)
  const towers = state.towers.map((tower) => {
    const spec = TOWER_SPECS[tower.kind];
    const levelRangeBonus = (tower.level - 1) * 20;
    const levelDamageMult = 1 + (tower.level - 1) * 0.35;
    const levelCdMult = tower.level === 3 ? 0.8 : tower.level === 2 ? 0.9 : 1.0;

    let cd = Math.max(0, tower.cooldownRemaining - dt);
    let flash = Math.max(0, tower.fireFlash - dt);

    if (cd <= 0) {
      const alive = enemies.filter((e) => e.dyingTimer === null);
      let best: GardenEnemy | null = null;
      let bestProgress = -1;
      for (const e of alive) {
        const pos = enemyPosition(e);
        const dist = Math.hypot(pos.x - tower.x, pos.y - tower.y);
        if (dist <= spec.range + levelRangeBonus && e.progress > bestProgress) {
          best = e;
          bestProgress = e.progress;
        }
      }
      if (best) {
        const pos = enemyPosition(best);
        cd = spec.cooldownSec * levelCdMult;
        flash = 0.14;
        projectiles.push({
          fromX: tower.x,
          fromY: tower.y,
          toX: pos.x,
          toY: pos.y,
          color: spec.color,
          ttl: 0.14,
        });
        const dmg = Math.round(spec.damage * levelDamageMult);
        enemies = enemies.map((e) => {
          const hitByOrbe =
            tower.kind === 'orbe' &&
            e.dyingTimer === null &&
            Math.hypot(enemyPosition(e).x - pos.x, enemyPosition(e).y - pos.y) < 100;
          if (e.id !== best!.id && !hitByOrbe) return e;
          const nextHp = e.hp - dmg;
          if (nextHp <= 0) {
            sap += 10;
            score += 80;
            return { ...e, hp: 0, dyingTimer: 0.28, hitFlash: 0.15 };
          }
          return {
            ...e,
            hp: nextHp,
            hitFlash: 0.1,
            slowTimer: tower.kind === 'bastao' ? 2.0 : e.slowTimer,
          };
        });
      }
    }

    return { ...tower, cooldownRemaining: cd, fireFlash: flash };
  });

  // Move enemies
  const nextEnemies: GardenEnemy[] = [];
  let activeTargetId = state.activeTargetId;

  for (const e of enemies) {
    if (e.dyingTimer !== null) {
      const rem = e.dyingTimer - dt;
      if (rem > 0) {
        nextEnemies.push({ ...e, dyingTimer: rem, hitFlash: Math.max(0, e.hitFlash - dt) });
      } else if (activeTargetId === e.id) {
        activeTargetId = null;
      }
      continue;
    }

    const slowMult = e.slowTimer > 0 ? 0.55 : 1.0;
    const nextProgress = e.progress + e.speed * slowMult * dt;
    if (nextProgress >= 1.0) {
      const dmg = e.kind === 'arauto' ? 28 : e.kind === 'blindado' ? 20 : 14;
      coreHp = Math.max(0, coreHp - dmg);
      if (activeTargetId === e.id) activeTargetId = null;
      continue;
    }

    nextEnemies.push({
      ...e,
      progress: nextProgress,
      slowTimer: Math.max(0, e.slowTimer - dt),
      hitFlash: Math.max(0, e.hitFlash - dt),
    });
  }

  if (coreHp <= 0) {
    return {
      ...state,
      phase: 'gameover',
      coreHp: 0,
      sap,
      score,
      elapsedMs,
      skillCooldown,
      towers,
      enemies: nextEnemies,
      projectiles,
      spawnQueue,
      activeTargetId: null,
    };
  }

  if (spawnQueue.length === 0 && nextEnemies.length === 0) {
    if (state.wave >= state.maxWaves) {
      return {
        ...state,
        phase: 'victory',
        sap,
        score: score + coreHp * 10,
        elapsedMs,
        skillCooldown,
        towers,
        enemies: [],
        projectiles,
        spawnQueue: [],
        activeTargetId: null,
      };
    }
    const nextWave = state.wave + 1;
    const stageIdx = Math.max(0, GARDEN_STAGES.findIndex((s) => s.id === state.stageId));
    return {
      ...state,
      wave: nextWave,
      sap: sap + 28,
      score: score + 160,
      elapsedMs,
      skillCooldown,
      towers,
      enemies: [],
      projectiles,
      spawnQueue: buildWaveQueue(nextWave, stageIdx, state.difficulty),
      activeTargetId: null,
    };
  }

  return {
    ...state,
    coreHp,
    sap,
    score,
    elapsedMs,
    skillCooldown,
    towers,
    enemies: nextEnemies,
    projectiles,
    spawnQueue,
    activeTargetId,
  };
}
