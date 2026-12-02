export type NurseryDifficulty = 'sereno' | 'padrao' | 'desafio';

export type NurseryUnitKind =
  | 'helianto'
  | 'broto_arqueiro'
  | 'tronco_muralha'
  | 'hortela_boreal'
  | 'lotus_choque';

export type NurseryInvaderKind =
  | 'cupim_casca'
  | 'besouro_ferro'
  | 'esporo_saltador'
  | 'colosso_ferrugem';

export interface NurseryUnitSpec {
  kind: NurseryUnitKind;
  name: string;
  role: string;
  costDew: number;
  maxHp: number;
  cooldownSec: number;
  damage: number;
  hotkey: string;
  accentHex: string;
}

export const NURSERY_UNITS: Record<NurseryUnitKind, NurseryUnitSpec> = {
  helianto: {
    kind: 'helianto',
    name: 'Helianto Coletor',
    role: 'Gera Orvalho Solar continuamente',
    costDew: 45,
    maxHp: 90,
    cooldownSec: 5.5,
    damage: 0,
    hotkey: '1',
    accentHex: '#d97706',
  },
  broto_arqueiro: {
    kind: 'broto_arqueiro',
    name: 'Brotos Arqueiros',
    role: 'Dispara espinhos na trilha inteira',
    costDew: 75,
    maxHp: 110,
    cooldownSec: 1.55,
    damage: 24,
    hotkey: '2',
    accentHex: '#16a34a',
  },
  tronco_muralha: {
    kind: 'tronco_muralha',
    name: 'Tronco Muralha',
    role: 'Barreira lenhosa de alta resistência',
    costDew: 55,
    maxHp: 320,
    cooldownSec: 0,
    damage: 0,
    hotkey: '3',
    accentHex: '#78350f',
  },
  hortela_boreal: {
    kind: 'hortela_boreal',
    name: 'Hortelã Boreal',
    role: 'Disparo refrescante que retarda invasores',
    costDew: 95,
    maxHp: 110,
    cooldownSec: 1.85,
    damage: 18,
    hotkey: '4',
    accentHex: '#0f766e',
  },
  lotus_choque: {
    kind: 'lotus_choque',
    name: 'Lótus de Choque',
    role: 'Pulso de área que atinge trilhas vizinhas',
    costDew: 125,
    maxHp: 130,
    cooldownSec: 2.9,
    damage: 42,
    hotkey: '5',
    accentHex: '#65a30d',
  },
};

export interface NurseryStageSpec {
  id: string;
  title: string;
  subtitle: string;
  waves: number;
  rewardXp: number;
  rewardCrystals: number;
}

export const NURSERY_STAGES: readonly NurseryStageSpec[] = [
  {
    id: 'viveiro-fase-1',
    title: 'Estufa da Nascente',
    subtitle: 'Trilhas calmas com palavras curtas de 3 a 5 letras.',
    waves: 3,
    rewardXp: 55,
    rewardCrystals: 14,
  },
  {
    id: 'viveiro-fase-2',
    title: 'Terraço dos Esporos',
    subtitle: 'Mistura invasores rápidos e carapaças blindadas.',
    waves: 4,
    rewardXp: 80,
    rewardCrystals: 20,
  },
  {
    id: 'viveiro-fase-3',
    title: 'Santuário Matriarca',
    subtitle: 'Ondas intensas com Colosso Ferrugem em múltiplas trilhas.',
    waves: 5,
    rewardXp: 115,
    rewardCrystals: 28,
  },
  {
    id: 'viveiro-fase-4',
    title: 'Corredor das Samambaias',
    subtitle: 'Esporos saltadores avançam em cadência dupla entre as fileiras.',
    waves: 5,
    rewardXp: 130,
    rewardCrystals: 32,
  },
  {
    id: 'viveiro-fase-5',
    title: 'Cúpula de Âmbar',
    subtitle: 'Besouros blindados em sequência; evolua plantas para o Nível 2.',
    waves: 6,
    rewardXp: 150,
    rewardCrystals: 36,
  },
  {
    id: 'viveiro-fase-6',
    title: 'Jardim Celestial da Estufa',
    subtitle: 'Desafio final do viveiro com ondas densas e múltiplos Colossos.',
    waves: 6,
    rewardXp: 175,
    rewardCrystals: 42,
  },
];

export const NURSERY_ROWS = 5;
export const NURSERY_COLS = 9;

export interface NurseryPlant {
  id: string;
  kind: NurseryUnitKind;
  row: number;
  col: number; // 0..8
  level: 1 | 2;
  hp: number;
  maxHp: number;
  cooldownRemaining: number;
  pulseFlash: number;
}

export interface NurseryInvader {
  id: string;
  kind: NurseryInvaderKind;
  row: number;
  colX: number; // 9.2 -> 0.0
  speed: number; // columns per second
  hp: number;
  maxHp: number;
  damagePerSec: number;
  word: string;
  typedPrefix: number;
  chillTimer: number;
  hitFlash: number;
  dyingTimer: number | null;
}

export interface NurseryBolt {
  row: number;
  colX: number;
  speed: number;
  damage: number;
  chills: boolean;
  color: string;
}

export interface NurseryState {
  phase: 'title' | 'playing' | 'paused' | 'victory' | 'gameover';
  stageId: string;
  difficulty: NurseryDifficulty;
  wave: number;
  maxWaves: number;
  greenhouseHp: number;
  maxGreenhouseHp: number;
  dew: number;
  score: number;
  combo: number;
  typedChars: number;
  correctChars: number;
  errors: number;
  elapsedMs: number;
  fertilizeCooldown: number;
  selectedUnit: NurseryUnitKind;
  selectedCell: { row: number; col: number };
  plants: NurseryPlant[];
  invaders: NurseryInvader[];
  bolts: NurseryBolt[];
  spawnQueue: Array<{ kind: NurseryInvaderKind; row: number; delay: number }>;
  activeTargetId: string | null;
  harvestWord: string;
  harvestTyped: number;
  hitstopTimer: number;
}

const STAGE_WORDS: Record<NurseryInvaderKind, string[]> = {
  cupim_casca: ['sol', 'flor', 'folha', 'ramo', 'raiz', 'gota', 'seiva', 'broto', 'musgo', 'terra'],
  besouro_ferro: ['casca', 'tronco', 'ferro', 'pedra', 'muralha', 'escudo', 'carvalho'],
  esporo_saltador: ['vento', 'nuvem', 'salto', 'brisa', 'faixa', 'pulso', 'celula'],
  colosso_ferrugem: ['tempestade', 'primavera', 'equilibrio', 'renascimento', 'fotossintese'],
};

const HARVEST_WORDS = ['orvalho', 'colher', 'amanhecer', 'energia', 'jardim'];

const DIFFICULTY_PARAMS: Record<
  NurseryDifficulty,
  { initialDew: number; hpMult: number; speedMult: number; rewardMult: number; label: string }
> = {
  sereno: { initialDew: 165, hpMult: 0.8, speedMult: 0.78, rewardMult: 0.85, label: 'Sereno' },
  padrao: { initialDew: 125, hpMult: 1.0, speedMult: 1.0, rewardMult: 1.0, label: 'Padrão' },
  desafio: { initialDew: 95, hpMult: 1.25, speedMult: 1.18, rewardMult: 1.3, label: 'Desafio' },
};

export function getDifficultyMeta(difficulty: NurseryDifficulty) {
  return DIFFICULTY_PARAMS[difficulty];
}

let seq = 1;

export function buildNurseryWave(
  stageIndex: number,
  wave: number,
  difficulty: NurseryDifficulty
): Array<{ kind: NurseryInvaderKind; row: number; delay: number }> {
  const count = 4 + wave * 2 + stageIndex;
  const speedBias = DIFFICULTY_PARAMS[difficulty].speedMult;
  const baseDelay = Math.max(1.0, (2.7 - wave * 0.2 - stageIndex * 0.12) / speedBias);
  const queue: Array<{ kind: NurseryInvaderKind; row: number; delay: number }> = [];

  for (let i = 0; i < count; i++) {
    let kind: NurseryInvaderKind = 'cupim_casca';
    if ((wave >= 2 || stageIndex >= 2) && i % 4 === 2) kind = 'esporo_saltador';
    if ((wave >= 2 || stageIndex >= 1) && i % 5 === 3) kind = 'besouro_ferro';
    if ((wave >= 3 || stageIndex >= 4) && i === count - 1) kind = 'colosso_ferrugem';

    queue.push({
      kind,
      row: (i * 2 + wave + stageIndex) % NURSERY_ROWS,
      delay: i === 0 ? 0.7 : baseDelay,
    });
  }
  return queue;
}

function pickUniqueWord(kind: NurseryInvaderKind, activeFirstChars: Set<string>): string {
  const list = STAGE_WORDS[kind];
  for (const word of list) {
    if (!activeFirstChars.has(word[0])) return word;
  }
  return list[(seq++) % list.length];
}

export function createInitialNurseryState(
  stageId = NURSERY_STAGES[0].id,
  difficulty: NurseryDifficulty = 'padrao',
  autostart = false
): NurseryState {
  const stageIdx = Math.max(0, NURSERY_STAGES.findIndex((s) => s.id === stageId));
  const stage = NURSERY_STAGES[stageIdx] ?? NURSERY_STAGES[0];
  const diff = DIFFICULTY_PARAMS[difficulty];

  return {
    phase: autostart ? 'playing' : 'title',
    stageId: stage.id,
    difficulty,
    wave: 1,
    maxWaves: stage.waves,
    greenhouseHp: 100,
    maxGreenhouseHp: 100,
    dew: diff.initialDew,
    score: 0,
    combo: 0,
    typedChars: 0,
    correctChars: 0,
    errors: 0,
    elapsedMs: 0,
    fertilizeCooldown: 0,
    selectedUnit: 'broto_arqueiro',
    selectedCell: { row: 2, col: 1 },
    plants: [
      {
        id: `pl-${seq++}`,
        kind: 'helianto',
        row: 2,
        col: 0,
        level: 1,
        hp: NURSERY_UNITS.helianto.maxHp,
        maxHp: NURSERY_UNITS.helianto.maxHp,
        cooldownRemaining: 2.2,
        pulseFlash: 0,
      },
      {
        id: `pl-${seq++}`,
        kind: 'broto_arqueiro',
        row: 2,
        col: 1,
        level: 1,
        hp: NURSERY_UNITS.broto_arqueiro.maxHp,
        maxHp: NURSERY_UNITS.broto_arqueiro.maxHp,
        cooldownRemaining: 0.6,
        pulseFlash: 0,
      },
    ],
    invaders: [],
    bolts: [],
    spawnQueue: buildNurseryWave(stageIdx, 1, difficulty),
    activeTargetId: null,
    harvestWord: HARVEST_WORDS[0],
    harvestTyped: 0,
    hitstopTimer: 0,
  };
}

export function plantNurseryUnit(
  state: NurseryState,
  row: number,
  col: number,
  kind: NurseryUnitKind
): { ok: true; state: NurseryState } | { ok: false; reason: string } {
  if (row < 0 || row >= NURSERY_ROWS || col < 0 || col >= NURSERY_COLS) {
    return { ok: false, reason: 'Posição fora do viveiro.' };
  }
  if (state.plants.some((p) => p.row === row && p.col === col)) {
    return { ok: false, reason: 'Esta célula já possui uma unidade botânica. Você pode promovê-la para Nv. 2.' };
  }
  const spec = NURSERY_UNITS[kind];
  if (state.dew < spec.costDew) {
    return { ok: false, reason: `Orvalho Solar insuficiente (${spec.costDew} necessário).` };
  }
  const nextPlant: NurseryPlant = {
    id: `pl-${seq++}`,
    kind,
    row,
    col,
    level: 1,
    hp: spec.maxHp,
    maxHp: spec.maxHp,
    cooldownRemaining: spec.cooldownSec * 0.5,
    pulseFlash: 0.2,
  };
  return {
    ok: true,
    state: {
      ...state,
      dew: state.dew - spec.costDew,
      selectedCell: { row, col },
      plants: [...state.plants, nextPlant],
    },
  };
}

export function upgradeNurseryUnit(
  state: NurseryState,
  row: number,
  col: number
): { ok: true; state: NurseryState } | { ok: false; reason: string } {
  const existing = state.plants.find((p) => p.row === row && p.col === col);
  if (!existing) {
    return { ok: false, reason: 'Selecione uma célula com planta para promover.' };
  }
  if (existing.level >= 2) {
    return { ok: false, reason: 'Esta guardiã já alcançou o Nível 2.' };
  }
  const spec = NURSERY_UNITS[existing.kind];
  const upgradeCost = Math.round(spec.costDew * 0.85);
  if (state.dew < upgradeCost) {
    return { ok: false, reason: `Orvalho insuficiente para promoção (${upgradeCost} necessário).` };
  }
  const boostedHp = Math.round(spec.maxHp * 1.45);
  return {
    ok: true,
    state: {
      ...state,
      dew: state.dew - upgradeCost,
      plants: state.plants.map((p) =>
        p.id === existing.id
          ? { ...p, level: 2, maxHp: boostedHp, hp: boostedHp, pulseFlash: 0.28 }
          : p
      ),
    },
  };
}

export function activateNurseryFertilize(
  state: NurseryState
): { ok: true; state: NurseryState } | { ok: false; reason: string } {
  if (state.phase !== 'playing') {
    return { ok: false, reason: 'Inicie a fase para ativar o Fertilizante Solar.' };
  }
  if (state.fertilizeCooldown > 0) {
    return {
      ok: false,
      reason: `Fertilizante Solar em recarga (${Math.ceil(state.fertilizeCooldown)}s).`,
    };
  }
  return {
    ok: true,
    state: {
      ...state,
      dew: state.dew + 18,
      fertilizeCooldown: 20,
      plants: state.plants.map((p) => ({
        ...p,
        hp: Math.min(p.maxHp, p.hp + 45),
        cooldownRemaining: Math.min(p.cooldownRemaining, 0.2),
        pulseFlash: 0.3,
      })),
    },
  };
}

export function removeNurseryUnit(state: NurseryState, row: number, col: number): NurseryState {
  const existing = state.plants.find((p) => p.row === row && p.col === col);
  if (!existing) return state;
  const refund = Math.floor(NURSERY_UNITS[existing.kind].costDew * 0.5);
  return {
    ...state,
    dew: state.dew + refund,
    plants: state.plants.filter((p) => p.id !== existing.id),
  };
}

function spawnInvader(state: NurseryState, kind: NurseryInvaderKind, row: number): NurseryInvader {
  const diff = DIFFICULTY_PARAMS[state.difficulty];
  const stageIdx = Math.max(0, NURSERY_STAGES.findIndex((s) => s.id === state.stageId));
  const firstChars = new Set(state.invaders.map((i) => i.word[0]));
  const word = pickUniqueWord(kind, firstChars);

  const base =
    kind === 'besouro_ferro'
      ? { hp: 115, speed: 0.34, dmg: 22 }
      : kind === 'esporo_saltador'
        ? { hp: 52, speed: 0.62, dmg: 16 }
        : kind === 'colosso_ferrugem'
          ? { hp: 185, speed: 0.28, dmg: 30 }
          : { hp: 56, speed: 0.44, dmg: 14 };

  const scaledHp = Math.round((base.hp + (state.wave + stageIdx) * 10) * diff.hpMult);
  return {
    id: `inv-${seq++}`,
    kind,
    row,
    colX: NURSERY_COLS - 0.15,
    speed: base.speed * diff.speedMult,
    hp: scaledHp,
    maxHp: scaledHp,
    damagePerSec: base.dmg,
    word,
    typedPrefix: 0,
    chillTimer: 0,
    hitFlash: 0,
    dyingTimer: null,
  };
}

export function handleNurseryKey(
  state: NurseryState,
  rawKey: string
): { state: NurseryState; event: 'hit' | 'kill' | 'harvest' | 'miss' | 'none' } {
  if (state.phase !== 'playing') return { state, event: 'none' };
  const char = rawKey.toLowerCase();
  if (!/^[a-záéíóúãõâêôç]$/.test(char)) return { state, event: 'none' };

  const alive = state.invaders.filter((i) => i.dyingTimer === null);
  let target = alive.find((i) => i.id === state.activeTargetId);

  if (!target && state.harvestWord[state.harvestTyped] === char && !alive.some((i) => i.word[0] === char)) {
    const nextHarvestTyped = state.harvestTyped + 1;
    if (nextHarvestTyped >= state.harvestWord.length) {
      const nextWord = HARVEST_WORDS[(HARVEST_WORDS.indexOf(state.harvestWord) + 1) % HARVEST_WORDS.length];
      return {
        state: {
          ...state,
          dew: state.dew + 25,
          score: state.score + 40,
          combo: state.combo + 1,
          typedChars: state.typedChars + 1,
          correctChars: state.correctChars + 1,
          harvestWord: nextWord,
          harvestTyped: 0,
        },
        event: 'harvest',
      };
    }
    return {
      state: {
        ...state,
        combo: state.combo + 1,
        typedChars: state.typedChars + 1,
        correctChars: state.correctChars + 1,
        harvestTyped: nextHarvestTyped,
      },
      event: 'hit',
    };
  }

  if (!target) {
    const candidates = alive
      .filter((i) => i.word[0] === char)
      .sort((a, b) => a.colX - b.colX);
    target = candidates[0];
  }

  if (!target) {
    return {
      state: {
        ...state,
        combo: 0,
        typedChars: state.typedChars + 1,
        errors: state.errors + 1,
      },
      event: 'miss',
    };
  }

  if (target.word[target.typedPrefix] !== char) {
    return {
      state: {
        ...state,
        combo: 0,
        typedChars: state.typedChars + 1,
        errors: state.errors + 1,
      },
      event: 'miss',
    };
  }

  const nextPrefix = target.typedPrefix + 1;
  const wordDone = nextPrefix >= target.word.length;
  const nextCombo = state.combo + 1;
  const bonusDamage = Math.min(28, Math.floor(nextCombo / 4) * 5);

  let killed = false;
  const updatedInvaders = state.invaders.map((inv) => {
    if (inv.id !== target!.id) return inv;
    if (!wordDone) {
      return { ...inv, typedPrefix: nextPrefix, hitFlash: 0.1 };
    }
    const nextHp = inv.hp - (58 + bonusDamage);
    if (nextHp <= 0) {
      killed = true;
      return { ...inv, hp: 0, typedPrefix: nextPrefix, hitFlash: 0.18, dyingTimer: 0.28 };
    }
    const firstChars = new Set(state.invaders.map((o) => o.word[0]));
    return {
      ...inv,
      hp: nextHp,
      word: pickUniqueWord(inv.kind, firstChars),
      typedPrefix: 0,
      hitFlash: 0.14,
    };
  });

  return {
    state: {
      ...state,
      invaders: updatedInvaders,
      combo: nextCombo,
      typedChars: state.typedChars + 1,
      correctChars: state.correctChars + 1,
      dew: state.dew + (killed ? 20 : wordDone ? 8 : 0),
      score: state.score + (killed ? 140 : wordDone ? 65 : 10),
      activeTargetId: wordDone ? null : target.id,
      harvestTyped: 0,
      hitstopTimer: killed ? 0.04 : 0,
    },
    event: killed ? 'kill' : 'hit',
  };
}

export function computeNurseryMetrics(state: NurseryState): {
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

export function stepNurserySimulation(state: NurseryState, rawDt: number): NurseryState {
  if (state.phase !== 'playing') return state;
  const dt = Math.min(rawDt, 0.05);

  if (state.hitstopTimer > 0) {
    return { ...state, hitstopTimer: Math.max(0, state.hitstopTimer - dt) };
  }

  let dew = state.dew;
  let score = state.score;
  let greenhouseHp = state.greenhouseHp;
  const elapsedMs = state.elapsedMs + dt * 1000;
  const fertilizeCooldown = Math.max(0, state.fertilizeCooldown - dt);
  const spawnQueue = [...state.spawnQueue];
  let invaders = [...state.invaders];
  let bolts = [...state.bolts];

  if (spawnQueue.length > 0) {
    spawnQueue[0] = { ...spawnQueue[0], delay: spawnQueue[0].delay - dt };
    if (spawnQueue[0].delay <= 0) {
      const next = spawnQueue.shift()!;
      invaders.push(spawnInvader(state, next.kind, next.row));
    }
  }

  let plants = state.plants.map((plant) => {
    const spec = NURSERY_UNITS[plant.kind];
    const lvlMult = plant.level === 2 ? 1.45 : 1.0;
    let cd = Math.max(0, plant.cooldownRemaining - dt);
    let flash = Math.max(0, plant.pulseFlash - dt);

    if (spec.cooldownSec > 0 && cd <= 0) {
      if (plant.kind === 'helianto') {
        dew += Math.round(18 * lvlMult);
        cd = spec.cooldownSec;
        flash = 0.25;
      } else if (plant.kind === 'lotus_choque') {
        const nearby = invaders.some(
          (inv) =>
            inv.dyingTimer === null &&
            Math.abs(inv.row - plant.row) <= 1 &&
            Math.abs(inv.colX - plant.col) <= 2.2
        );
        if (nearby) {
          cd = spec.cooldownSec;
          flash = 0.25;
          invaders = invaders.map((inv) => {
            if (
              inv.dyingTimer !== null ||
              Math.abs(inv.row - plant.row) > 1 ||
              Math.abs(inv.colX - plant.col) > 2.2
            ) {
              return inv;
            }
            const nextHp = inv.hp - Math.round(spec.damage * lvlMult);
            if (nextHp <= 0) {
              dew += 12;
              score += 90;
              return { ...inv, hp: 0, dyingTimer: 0.25, hitFlash: 0.16 };
            }
            return { ...inv, hp: nextHp, hitFlash: 0.12 };
          });
        }
      } else {
        const enemyInLaneAhead = invaders.some(
          (inv) => inv.dyingTimer === null && inv.row === plant.row && inv.colX >= plant.col
        );
        if (enemyInLaneAhead) {
          cd = spec.cooldownSec * (plant.level === 2 ? 0.85 : 1.0);
          flash = 0.14;
          bolts.push({
            row: plant.row,
            colX: plant.col + 0.35,
            speed: 5.5,
            damage: Math.round(spec.damage * lvlMult),
            chills: plant.kind === 'hortela_boreal',
            color: spec.accentHex,
          });
        }
      }
    }

    return { ...plant, cooldownRemaining: cd, pulseFlash: flash };
  });

  const survivingBolts: NurseryBolt[] = [];
  for (const bolt of bolts) {
    const nextX = bolt.colX + bolt.speed * dt;
    if (nextX > NURSERY_COLS + 0.2) continue;

    let hitIdx = -1;
    let bestCol = Infinity;
    invaders.forEach((inv, idx) => {
      if (inv.dyingTimer === null && inv.row === bolt.row && Math.abs(inv.colX - nextX) < 0.35) {
        if (inv.colX < bestCol) {
          bestCol = inv.colX;
          hitIdx = idx;
        }
      }
    });

    if (hitIdx >= 0) {
      const target = invaders[hitIdx];
      const nextHp = target.hp - bolt.damage;
      if (nextHp <= 0) {
        dew += 12;
        score += 95;
        invaders[hitIdx] = { ...target, hp: 0, dyingTimer: 0.25, hitFlash: 0.15 };
      } else {
        invaders[hitIdx] = {
          ...target,
          hp: nextHp,
          hitFlash: 0.1,
          chillTimer: bolt.chills ? 2.5 : target.chillTimer,
        };
      }
    } else {
      survivingBolts.push({ ...bolt, colX: nextX });
    }
  }
  bolts = survivingBolts;

  const nextInvaders: NurseryInvader[] = [];
  let activeTargetId = state.activeTargetId;

  for (const inv of invaders) {
    if (inv.dyingTimer !== null) {
      const rem = inv.dyingTimer - dt;
      if (rem > 0) {
        nextInvaders.push({ ...inv, dyingTimer: rem, hitFlash: Math.max(0, inv.hitFlash - dt) });
      } else if (activeTargetId === inv.id) {
        activeTargetId = null;
      }
      continue;
    }

    const blockingIdx = plants.findIndex(
      (p) => p.row === inv.row && inv.colX >= p.col - 0.15 && inv.colX <= p.col + 0.45
    );

    if (blockingIdx >= 0) {
      const targetPlant = plants[blockingIdx];
      const remHp = targetPlant.hp - inv.damagePerSec * dt;
      if (remHp <= 0) {
        plants = plants.filter((_, idx) => idx !== blockingIdx);
      } else {
        plants[blockingIdx] = { ...targetPlant, hp: remHp };
      }
      nextInvaders.push({
        ...inv,
        chillTimer: Math.max(0, inv.chillTimer - dt),
        hitFlash: Math.max(0, inv.hitFlash - dt),
      });
      continue;
    }

    const speedMult = inv.chillTimer > 0 ? 0.55 : 1.0;
    const nextColX = inv.colX - inv.speed * speedMult * dt;
    if (nextColX <= 0) {
      greenhouseHp = Math.max(0, greenhouseHp - 25);
      if (activeTargetId === inv.id) activeTargetId = null;
      continue;
    }

    nextInvaders.push({
      ...inv,
      colX: nextColX,
      chillTimer: Math.max(0, inv.chillTimer - dt),
      hitFlash: Math.max(0, inv.hitFlash - dt),
    });
  }

  if (greenhouseHp <= 0) {
    return {
      ...state,
      phase: 'gameover',
      greenhouseHp: 0,
      dew,
      score,
      elapsedMs,
      fertilizeCooldown,
      plants,
      invaders: nextInvaders,
      bolts,
      spawnQueue,
      activeTargetId: null,
    };
  }

  if (spawnQueue.length === 0 && nextInvaders.length === 0) {
    if (state.wave >= state.maxWaves) {
      return {
        ...state,
        phase: 'victory',
        dew,
        score: score + greenhouseHp * 12,
        elapsedMs,
        fertilizeCooldown,
        plants,
        invaders: [],
        bolts: [],
        spawnQueue: [],
        activeTargetId: null,
      };
    }

    const nextWave = state.wave + 1;
    const stageIdx = Math.max(0, NURSERY_STAGES.findIndex((s) => s.id === state.stageId));
    return {
      ...state,
      wave: nextWave,
      dew: dew + 35,
      score: score + 180,
      elapsedMs,
      fertilizeCooldown,
      plants,
      invaders: [],
      bolts: [],
      spawnQueue: buildNurseryWave(stageIdx, nextWave, state.difficulty),
      activeTargetId: null,
    };
  }

  return {
    ...state,
    dew,
    score,
    elapsedMs,
    fertilizeCooldown,
    greenhouseHp,
    plants,
    invaders: nextInvaders,
    bolts,
    spawnQueue,
    activeTargetId,
  };
}
