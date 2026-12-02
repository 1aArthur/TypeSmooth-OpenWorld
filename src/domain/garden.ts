export type TowerKind = 'semente' | 'prisma' | 'bastao' | 'orbe';

export type EnemyKind = 'rastejante' | 'blindado' | 'espectro' | 'arauto';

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
    range: 190,
    damage: 14,
    cooldownSec: 0.65,
    hotkey: '1',
    color: '#059669',
  },
  prisma: {
    kind: 'prisma',
    name: 'Torre Prisma',
    role: 'Feixe preciso de longo alcance',
    costSap: 45,
    range: 280,
    damage: 32,
    cooldownSec: 1.25,
    hotkey: '2',
    color: '#1d4ed8',
  },
  bastao: {
    kind: 'bastao',
    name: 'Bastão de Seiva',
    role: 'Desacelera sombreados na rota',
    costSap: 40,
    range: 200,
    damage: 12,
    cooldownSec: 1.0,
    hotkey: '3',
    color: '#0891b2',
  },
  orbe: {
    kind: 'orbe',
    name: 'Orbe Solar',
    role: 'Pulso de área para grupos',
    costSap: 65,
    range: 220,
    damage: 26,
    cooldownSec: 1.5,
    hotkey: '4',
    color: '#d97706',
  },
};

export interface GardenTower {
  id: string;
  kind: TowerKind;
  slotIndex: number;
  x: number;
  y: number;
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
  wave: number;
  maxWaves: number;
  coreHp: number;
  maxCoreHp: number;
  sap: number;
  score: number;
  combo: number;
  wordsDefeated: number;
  errors: number;
  selectedTowerKind: TowerKind;
  towers: GardenTower[];
  enemies: GardenEnemy[];
  projectiles: GardenProjectile[];
  spawnQueue: Array<{ kind: EnemyKind; lane: number; delay: number }>;
  hitstopTimer: number;
  activeTargetId: string | null;
}

export const GARDEN_SLOTS: readonly GardenSlot[] = [
  { index: 0, x: 220, y: 115, lane: 0 },
  { index: 1, x: 460, y: 115, lane: 0 },
  { index: 2, x: 220, y: 230, lane: 1 },
  { index: 3, x: 460, y: 230, lane: 1 },
  { index: 4, x: 220, y: 345, lane: 2 },
  { index: 5, x: 460, y: 345, lane: 2 },
];

const GLYPH_WORDS: Record<EnemyKind, string[]> = {
  rastejante: ['sol', 'luz', 'flor', 'ramo', 'raiz', 'folha', 'gota', 'vento', 'seiva', 'brotar'],
  blindado: ['tronco', 'casca', 'pedra', 'rocha', 'muralha', 'escudo', 'ferro', 'carvalho'],
  espectro: ['bruma', 'sombra', 'nevoa', 'vento', 'nuvem', 'vulto', 'eco', 'noite'],
  arauto: ['tempestade', 'horizonte', 'constelacao', 'equilibrio', 'renascimento'],
};

export function laneY(lane: number): number {
  return 115 + lane * 115;
}

export function enemyPosition(enemy: GardenEnemy): { x: number; y: number } {
  const startX = 760;
  const coreX = 72;
  return {
    x: startX - (startX - coreX) * enemy.progress,
    y: laneY(enemy.lane),
  };
}

export function buildWaveQueue(wave: number): Array<{ kind: EnemyKind; lane: number; delay: number }> {
  const count = 4 + wave * 2;
  const items: Array<{ kind: EnemyKind; lane: number; delay: number }> = [];
  for (let i = 0; i < count; i++) {
    let kind: EnemyKind = 'rastejante';
    if (wave >= 2 && i % 4 === 2) kind = 'espectro';
    if (wave >= 3 && i % 5 === 3) kind = 'blindado';
    if (wave >= 4 && i === count - 1) kind = 'arauto';
    items.push({
      kind,
      lane: i % 3,
      delay: i === 0 ? 0.6 : Math.max(1.1, 2.2 - wave * 0.16),
    });
  }
  return items;
}

export function createInitialGardenState(autostart = false): GardenState {
  return {
    phase: autostart ? 'playing' : 'title',
    wave: 1,
    maxWaves: 5,
    coreHp: 100,
    maxCoreHp: 100,
    sap: 60,
    score: 0,
    combo: 0,
    wordsDefeated: 0,
    errors: 0,
    selectedTowerKind: 'semente',
    towers: [
      {
        id: 't-init',
        kind: 'semente',
        slotIndex: 2,
        x: GARDEN_SLOTS[2].x,
        y: GARDEN_SLOTS[2].y,
        cooldownRemaining: 0,
        fireFlash: 0,
      },
    ],
    enemies: [],
    projectiles: [],
    spawnQueue: buildWaveQueue(1),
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
  const used = new Set(state.enemies.map((e) => e.word[0]));
  const word = pickWord(kind, used);
  const stats =
    kind === 'blindado'
      ? { hp: 85 + state.wave * 10, speed: 0.045 }
      : kind === 'espectro'
        ? { hp: 38 + state.wave * 5, speed: 0.088 }
        : kind === 'arauto'
          ? { hp: 140 + state.wave * 15, speed: 0.036 }
          : { hp: 42 + state.wave * 6, speed: 0.064 };

  return {
    id: `en-${nextEntitySeq++}`,
    kind,
    lane,
    progress: 0,
    speed: stats.speed,
    hp: stats.hp,
    maxHp: stats.hp,
    word,
    typedPrefix: 0,
    slowTimer: 0,
    hitFlash: 0,
    dyingTimer: null,
  };
}

export function plantTowerOnSlot(
  state: GardenState,
  slotIndex: number,
  kind: TowerKind
): { ok: true; state: GardenState } | { ok: false; reason: string } {
  const slot = GARDEN_SLOTS.find((s) => s.index === slotIndex);
  if (!slot) return { ok: false, reason: 'Canteiro inválido.' };
  if (state.towers.some((t) => t.slotIndex === slotIndex)) {
    return { ok: false, reason: 'Já existe uma torre rúnica neste canteiro.' };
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
    cooldownRemaining: 0,
    fireFlash: 0,
  };
  return {
    ok: true,
    state: {
      ...state,
      sap: state.sap - spec.costSap,
      towers: [...state.towers, newTower],
    },
  };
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
    // Pick closest-to-core enemy whose first letter matches
    const candidates = alive
      .filter((e) => e.word[0] === char)
      .sort((a, b) => b.progress - a.progress);
    target = candidates[0];
  }

  if (!target) {
    return {
      state: { ...state, errors: state.errors + 1, combo: 0 },
      event: 'miss',
    };
  }

  const expected = target.word[target.typedPrefix];
  if (expected !== char) {
    return {
      state: { ...state, errors: state.errors + 1, combo: 0 },
      event: 'miss',
    };
  }

  const nextPrefix = target.typedPrefix + 1;
  const wordFinished = nextPrefix >= target.word.length;
  const nextCombo = state.combo + 1;
  const comboBonus = Math.min(20, Math.floor(nextCombo / 5) * 4);

  let killed = false;
  const updatedEnemies = state.enemies.map((e) => {
    if (e.id !== target!.id) return e;
    if (!wordFinished) {
      return { ...e, typedPrefix: nextPrefix, hitFlash: 0.12 };
    }
    const nextHp = e.hp - (45 + comboBonus);
    if (nextHp <= 0) {
      killed = true;
      return { ...e, hp: 0, typedPrefix: nextPrefix, hitFlash: 0.18, dyingTimer: 0.3 };
    }
    // Blindado/Arauto survives first word and receives a fresh word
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
  const spawnQueue = [...state.spawnQueue];
  let enemies = [...state.enemies];
  let projectiles = state.projectiles
    .map((p) => ({ ...p, ttl: p.ttl - dt }))
    .filter((p) => p.ttl > 0);

  if (spawnQueue.length > 0) {
    spawnQueue[0] = { ...spawnQueue[0], delay: spawnQueue[0].delay - dt };
    if (spawnQueue[0].delay <= 0) {
      const next = spawnQueue.shift()!;
      enemies.push(spawnGardenEnemy(state, next.kind, next.lane));
    }
  }

  // Update towers & fire at enemies
  const towers = state.towers.map((tower) => {
    const spec = TOWER_SPECS[tower.kind];
    let cd = Math.max(0, tower.cooldownRemaining - dt);
    let flash = Math.max(0, tower.fireFlash - dt);

    if (cd <= 0) {
      const alive = enemies.filter((e) => e.dyingTimer === null);
      let best: GardenEnemy | null = null;
      let bestProgress = -1;
      for (const e of alive) {
        const pos = enemyPosition(e);
        const dist = Math.hypot(pos.x - tower.x, pos.y - tower.y);
        if (dist <= spec.range && e.progress > bestProgress) {
          best = e;
          bestProgress = e.progress;
        }
      }
      if (best) {
        const pos = enemyPosition(best);
        cd = spec.cooldownSec;
        flash = 0.14;
        projectiles.push({
          fromX: tower.x,
          fromY: tower.y,
          toX: pos.x,
          toY: pos.y,
          color: spec.color,
          ttl: 0.14,
        });
        enemies = enemies.map((e) => {
          const hitByOrbe =
            tower.kind === 'orbe' &&
            e.dyingTimer === null &&
            Math.hypot(enemyPosition(e).x - pos.x, enemyPosition(e).y - pos.y) < 95;
          if (e.id !== best!.id && !hitByOrbe) return e;
          const nextHp = e.hp - spec.damage;
          if (nextHp <= 0) {
            sap += 10;
            score += 80;
            return { ...e, hp: 0, dyingTimer: 0.28, hitFlash: 0.15 };
          }
          return {
            ...e,
            hp: nextHp,
            hitFlash: 0.1,
            slowTimer: tower.kind === 'bastao' ? 1.8 : e.slowTimer,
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
      towers,
      enemies: nextEnemies,
      projectiles,
      spawnQueue,
      activeTargetId: null,
    };
  }

  // Wave clear check
  if (spawnQueue.length === 0 && nextEnemies.length === 0) {
    if (state.wave >= state.maxWaves) {
      return {
        ...state,
        phase: 'victory',
        sap,
        score: score + coreHp * 10,
        towers,
        enemies: [],
        projectiles,
        spawnQueue: [],
        activeTargetId: null,
      };
    }
    const nextWave = state.wave + 1;
    return {
      ...state,
      wave: nextWave,
      sap: sap + 25,
      score: score + 150,
      towers,
      enemies: [],
      projectiles,
      spawnQueue: buildWaveQueue(nextWave),
      activeTargetId: null,
    };
  }

  return {
    ...state,
    coreHp,
    sap,
    score,
    towers,
    enemies: nextEnemies,
    projectiles,
    spawnQueue,
    activeTargetId,
  };
}
