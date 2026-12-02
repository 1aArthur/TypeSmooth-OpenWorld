import type { AgeTier, BoosterItem, CosmeticItem, EconomyState } from './types.ts';

export const ENERGY_CAP = 20;
export const REGEN_INTERVAL_MS = 60 * 60 * 1000; // 1 energy per hour
export const MANUAL_BOOST_DURATION_MS = 30 * 60 * 1000; // 30 minutes
export const MANUAL_BOOST_TICK_MS = 12 * 60 * 1000; // 1 energy every 12 minutes
export const MANUAL_BOOST_MAX_ENERGY = 2; // max +2 per boost activation

export const TEAM_COSMETICS_CATALOG: readonly CosmeticItem[] = [
  {
    id: 'chassis-brisa',
    slot: 'chassis',
    name: 'Chassi Brisa',
    description: 'Carroceria aerodinâmica leve desenhada pela equipe TypeSmooth.',
    effectLabel: 'Visual exclusivo de carroceria (sem vantagem competitiva)',
    costCrystals: 0,
    colorHex: '#1d4ed8',
    authorTeam: 'Equipe TypeSmooth',
  },
  {
    id: 'chassis-cometa',
    slot: 'chassis',
    name: 'Chassi Cometa',
    description: 'Linhas angulares inspiradas em protótipos solares.',
    effectLabel: 'Visual exclusivo de carroceria (sem vantagem competitiva)',
    costCrystals: 120,
    colorHex: '#0f766e',
    authorTeam: 'Equipe TypeSmooth',
  },
  {
    id: 'chassis-horizonte',
    slot: 'chassis',
    name: 'Chassi Horizonte',
    description: 'Modelo clássico de resistência para pistas longas.',
    effectLabel: 'Visual exclusivo de carroceria (sem vantagem competitiva)',
    costCrystals: 240,
    colorHex: '#b45309',
    authorTeam: 'Equipe TypeSmooth',
  },
  {
    id: 'paint-cobalto',
    slot: 'paint',
    name: 'Pintura Cobalto Real',
    description: 'Acabamento acetinado azul profundo.',
    effectLabel: 'Cor oficial na pista e pré-visualização 3D',
    costCrystals: 0,
    colorHex: '#1d4ed8',
    authorTeam: 'Equipe TypeSmooth',
  },
  {
    id: 'paint-esmeralda',
    slot: 'paint',
    name: 'Pintura Folha Viva',
    description: 'Verde mineral inspirado no Jardim de Glifos.',
    effectLabel: 'Cor oficial na pista e pré-visualização 3D',
    costCrystals: 80,
    colorHex: '#059669',
    authorTeam: 'Equipe TypeSmooth',
  },
  {
    id: 'paint-ocre',
    slot: 'paint',
    name: 'Pintura Âmbar Solar',
    description: 'Tom quente metálico criado pela equipe de arte.',
    effectLabel: 'Cor oficial na pista e pré-visualização 3D',
    costCrystals: 110,
    colorHex: '#d97706',
    authorTeam: 'Equipe TypeSmooth',
  },
  {
    id: 'wheels-padrao',
    slot: 'wheels',
    name: 'Rodas Cadência',
    description: 'Conjunto equilibrado de treino.',
    effectLabel: 'Visual de rodas no modo Corrida',
    costCrystals: 0,
    colorHex: '#334155',
    authorTeam: 'Equipe TypeSmooth',
  },
  {
    id: 'wheels-turbina',
    slot: 'wheels',
    name: 'Rodas Turbina Prata',
    description: 'Aros fresados para pistas de alta velocidade.',
    effectLabel: 'Visual de rodas no modo Corrida',
    costCrystals: 150,
    colorHex: '#64748b',
    authorTeam: 'Equipe TypeSmooth',
  },
];

export function createInitialEconomyState(nowMs: number): EconomyState {
  return {
    crystals: 100,
    xp: 0,
    energy: 14,
    maxEnergy: ENERGY_CAP,
    lastEnergyRegenAtMs: nowMs,
    manualBoostActiveUntilMs: null,
    manualBoostGeneratedCount: 0,
    manualBoostLastTickAtMs: null,
    xpBoosterQueue: [
      {
        id: 'xp-iniciante-1',
        kind: 'xp',
        multiplier: 1.5,
        remainingSeconds: 900,
        sourceLabel: 'Recompensa determinística de boas-vindas',
      },
    ],
    crystalBoosterQueue: [],
    ownedCosmeticIds: ['chassis-brisa', 'paint-cobalto', 'wheels-padrao'],
    equippedCosmetics: {
      chassisId: 'chassis-brisa',
      paintId: 'paint-cobalto',
      wheelsId: 'wheels-padrao',
    },
    revision: 1,
  };
}

/**
 * Computes energy regeneration (1/hour up to cap 20) + manual 5x boost (1 per 12 min, max +2, 30 min window).
 * Never exceeds cap 20.
 */
export function settleEnergy(state: EconomyState, nowMs: number): EconomyState {
  let energy = Math.min(ENERGY_CAP, Math.max(0, state.energy));
  let lastRegen = state.lastEnergyRegenAtMs;

  if (nowMs > lastRegen) {
    const elapsed = nowMs - lastRegen;
    const hours = Math.floor(elapsed / REGEN_INTERVAL_MS);
    if (hours > 0) {
      energy = Math.min(ENERGY_CAP, energy + hours);
      lastRegen = lastRegen + hours * REGEN_INTERVAL_MS;
    }
  }

  let boostUntil = state.manualBoostActiveUntilMs;
  let boostGenerated = state.manualBoostGeneratedCount;
  let boostLastTick = state.manualBoostLastTickAtMs;

  if (boostUntil !== null && boostLastTick !== null) {
    const effectiveNow = Math.min(nowMs, boostUntil);
    if (effectiveNow > boostLastTick && boostGenerated < MANUAL_BOOST_MAX_ENERGY && energy < ENERGY_CAP) {
      const ticks = Math.floor((effectiveNow - boostLastTick) / MANUAL_BOOST_TICK_MS);
      if (ticks > 0) {
        const remainingQuota = MANUAL_BOOST_MAX_ENERGY - boostGenerated;
        const roomToCap = ENERGY_CAP - energy;
        const gained = Math.min(ticks, remainingQuota, roomToCap);
        energy += gained;
        boostGenerated += gained;
        boostLastTick = boostLastTick + ticks * MANUAL_BOOST_TICK_MS;
      }
    }
    if (nowMs >= boostUntil || boostGenerated >= MANUAL_BOOST_MAX_ENERGY) {
      if (nowMs >= boostUntil) {
        boostUntil = null;
        boostLastTick = null;
        boostGenerated = 0;
      }
    }
  }

  return {
    ...state,
    energy,
    lastEnergyRegenAtMs: lastRegen,
    manualBoostActiveUntilMs: boostUntil,
    manualBoostGeneratedCount: boostGenerated,
    manualBoostLastTickAtMs: boostLastTick,
  };
}

export function activateManual5xBoost(
  state: EconomyState,
  nowMs: number
): { ok: true; state: EconomyState } | { ok: false; reason: string } {
  const settled = settleEnergy(state, nowMs);
  if (settled.energy >= ENERGY_CAP) {
    return {
      ok: false,
      reason: 'Energia no teto (20/20). O boost manual 5× não é estendido quando cheio.',
    };
  }
  if (settled.manualBoostActiveUntilMs !== null && settled.manualBoostActiveUntilMs > nowMs) {
    return {
      ok: false,
      reason: 'Boost manual 5× já está ativo e não acumula.',
    };
  }
  return {
    ok: true,
    state: {
      ...settled,
      manualBoostActiveUntilMs: nowMs + MANUAL_BOOST_DURATION_MS,
      manualBoostGeneratedCount: 0,
      manualBoostLastTickAtMs: nowMs,
      revision: settled.revision + 1,
    },
  };
}

/**
 * Independent FIFO queues for XP & Crystal boosters.
 * Never stacks multipliers; only the active head (index 0) of each queue applies,
 * and strictly to positive validated gains.
 */
export function applyValidatedReward(
  state: EconomyState,
  baseXp: number,
  baseCrystals: number
): {
  state: EconomyState;
  grantedXp: number;
  grantedCrystals: number;
} {
  const validXp = Math.max(0, Math.floor(baseXp));
  const validCrystals = Math.max(0, Math.floor(baseCrystals));

  const activeXpBooster = state.xpBoosterQueue[0];
  const activeCrystalBooster = state.crystalBoosterQueue[0];

  const grantedXp =
    validXp > 0 && activeXpBooster
      ? Math.round(validXp * activeXpBooster.multiplier)
      : validXp;

  const grantedCrystals =
    validCrystals > 0 && activeCrystalBooster
      ? Math.round(validCrystals * activeCrystalBooster.multiplier)
      : validCrystals;

  return {
    state: {
      ...state,
      xp: state.xp + grantedXp,
      crystals: state.crystals + grantedCrystals,
      revision: state.revision + 1,
    },
    grantedXp,
    grantedCrystals,
  };
}

export function enqueueBooster(
  queue: BoosterItem[],
  item: BoosterItem
): BoosterItem[] {
  return [...queue, item];
}

export function purchaseCosmetic(
  state: EconomyState,
  itemId: string,
  ageTier: AgeTier
): { ok: true; state: EconomyState; item: CosmeticItem } | { ok: false; reason: string } {
  if (ageTier === 'under18') {
    return {
      ok: false,
      reason: 'Compras na loja estão desabilitadas para contas menores de 18 anos até avaliação jurídica.',
    };
  }

  const item = TEAM_COSMETICS_CATALOG.find((c) => c.id === itemId);
  if (!item) {
    return { ok: false, reason: 'Item cosmético não encontrado no catálogo determinístico.' };
  }
  if (state.ownedCosmeticIds.includes(item.id)) {
    return { ok: false, reason: 'Você já possui este item cosmético.' };
  }
  if (state.crystals < item.costCrystals) {
    return { ok: false, reason: 'Cristais insuficientes para esta aquisição.' };
  }

  return {
    ok: true,
    item,
    state: {
      ...state,
      crystals: state.crystals - item.costCrystals,
      ownedCosmeticIds: [...state.ownedCosmeticIds, item.id],
      revision: state.revision + 1,
    },
  };
}

export function equipCosmetic(
  state: EconomyState,
  itemId: string
): { ok: true; state: EconomyState } | { ok: false; reason: string } {
  if (!state.ownedCosmeticIds.includes(itemId)) {
    return { ok: false, reason: 'Item não pertence ao inventário da conta.' };
  }
  const item = TEAM_COSMETICS_CATALOG.find((c) => c.id === itemId);
  if (!item) {
    return { ok: false, reason: 'Item inválido.' };
  }
  const nextEquipped = { ...state.equippedCosmetics };
  if (item.slot === 'chassis') nextEquipped.chassisId = item.id;
  if (item.slot === 'paint') nextEquipped.paintId = item.id;
  if (item.slot === 'wheels') nextEquipped.wheelsId = item.id;

  return {
    ok: true,
    state: {
      ...state,
      equippedCosmetics: nextEquipped,
      revision: state.revision + 1,
    },
  };
}

/**
 * Policy invariant: Garden & minigames do NOT debit server energy until an idempotent
 * session contract and scope approval exist.
 */
export function debitGardenOrMinigameEnergy(state: EconomyState): EconomyState {
  return state;
}
