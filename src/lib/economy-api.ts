import type { EconomyState } from '../domain/types.ts';
import { apiRequest, type ServerSnapshot } from './api.ts';

export type ServerEconomySnapshot = ServerSnapshot['economy'];

export function buyCosmeticOnServer(
  itemId: string,
  expectedRevision: number
): Promise<ServerEconomySnapshot> {
  return apiRequest('/economy/purchase', {
    method: 'POST',
    body: { itemId, expectedRevision },
  });
}

export function equipCosmeticOnServer(
  itemId: string,
  expectedRevision: number
): Promise<ServerEconomySnapshot> {
  return apiRequest('/economy/equip', {
    method: 'POST',
    body: { itemId, expectedRevision },
  });
}

export function activateBoostOnServer(expectedRevision: number): Promise<ServerEconomySnapshot> {
  return apiRequest('/economy/boost', {
    method: 'POST',
    body: { expectedRevision },
  });
}

export function mergeServerEconomy(
  current: EconomyState,
  snapshot: ServerEconomySnapshot
): EconomyState {
  return {
    ...current,
    crystals: snapshot.crystals,
    xp: snapshot.xp,
    energy: snapshot.energy,
    maxEnergy: snapshot.maxEnergy,
    manualBoostActiveUntilMs: snapshot.manualBoostActiveUntilMs,
    manualBoostGeneratedCount: snapshot.manualBoostGeneratedCount,
    ownedCosmeticIds: snapshot.ownedCosmeticIds,
    equippedCosmetics: {
      ...current.equippedCosmetics,
      ...snapshot.equippedCosmetics,
    },
    revision: snapshot.revision,
  };
}
