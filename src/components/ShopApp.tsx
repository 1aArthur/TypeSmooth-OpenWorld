import { For, Show, createMemo, createSignal, onSettled } from 'solid-js';
import { TEAM_COSMETICS_CATALOG } from '../domain/economy.ts';
import type { CosmeticItem } from '../domain/types.ts';
import { ApiClientError } from '../lib/api.ts';
import {
  activateBoostOnServer,
  buyCosmeticOnServer,
  equipCosmeticOnServer,
  mergeServerEconomy,
} from '../lib/economy-api.ts';
import {
  buyCosmeticInState,
  createHydrationSafeState,
  equipCosmeticInState,
  loadLocalState,
  saveLocalState,
  syncWithBackendOrSandbox,
  triggerManualBoost,
  type AppPersistedSandbox,
} from '../lib/store.ts';

function itemSlotLabel(slot: CosmeticItem['slot']): string {
  switch (slot) {
    case 'avatarFrame': return 'MOLDURA';
    case 'nameEffect': return 'EFEITO DE NOME';
    case 'title': return 'TÍTULO DA JORNADA';
    default: return slot.toUpperCase();
  }
}

function itemIsEquipped(item: CosmeticItem, state: AppPersistedSandbox): boolean {
  const equipped = state.economy.equippedCosmetics;
  switch (item.slot) {
    case 'chassis': return equipped.chassisId === item.id;
    case 'paint': return equipped.paintId === item.id;
    case 'wheels': return equipped.wheelsId === item.id;
    case 'avatarFrame': return equipped.avatarFrameId === item.id;
    case 'nameEffect': return equipped.nameEffectId === item.id;
    case 'title': return equipped.titleId === item.id;
  }
}

function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiClientError) return error.message;
  if (error instanceof Error) return error.message;
  return fallback;
}

export default function ShopApp() {
  const [appState, setAppState] = createSignal<AppPersistedSandbox>(createHydrationSafeState());
  const [feedback, setFeedback] = createSignal<string | null>(null);
  const [pendingItem, setPendingItem] = createSignal<string | null>(null);

  onSettled(() => {
    void syncWithBackendOrSandbox()
      .then(({ state }) => setAppState(state))
      .catch(() => setAppState(loadLocalState()));
  });

  const isUnder18 = createMemo(() => appState().profile.ageTier === 'under18');
  const usingServer = createMemo(() => appState().profile.syncMode === 'server');

  function applyServerSnapshot(snapshot: Awaited<ReturnType<typeof buyCosmeticOnServer>>) {
    const current = appState();
    const next = {
      ...current,
      economy: mergeServerEconomy(current.economy, snapshot),
    };
    setAppState(next);
    saveLocalState(next);
  }

  async function refreshAfterServerError() {
    try {
      const result = await syncWithBackendOrSandbox();
      setAppState(result.state);
    } catch {
      // O erro original será exibido; não repita uma mutação automaticamente.
    }
  }

  async function handleBuy(itemId: string) {
    if (pendingItem()) return;
    const item = TEAM_COSMETICS_CATALOG.find((candidate) => candidate.id === itemId);
    if (!item) return;
    setFeedback(null);
    setPendingItem(itemId);
    try {
      if (usingServer()) {
        const snapshot = await buyCosmeticOnServer(itemId, appState().economy.revision);
        applyServerSnapshot(snapshot);
      } else {
        const result = buyCosmeticInState(appState(), itemId);
        if (!result.ok) {
          setFeedback(result.reason);
          return;
        }
        setAppState(result.next);
      }
      setFeedback(`${item.name} adquirido e adicionado ao inventário.`);
    } catch (error) {
      setFeedback(getErrorMessage(error, 'A aquisição não foi confirmada. Nenhum item foi adicionado.'));
      if (usingServer()) await refreshAfterServerError();
    } finally {
      setPendingItem(null);
    }
  }

  async function handleEquip(itemId: string) {
    if (pendingItem()) return;
    const item = TEAM_COSMETICS_CATALOG.find((candidate) => candidate.id === itemId);
    if (!item) return;
    setFeedback(null);
    setPendingItem(itemId);
    try {
      if (usingServer()) {
        const snapshot = await equipCosmeticOnServer(itemId, appState().economy.revision);
        applyServerSnapshot(snapshot);
      } else {
        const result = equipCosmeticInState(appState(), itemId);
        if (!result.ok) {
          setFeedback(result.reason);
          return;
        }
        setAppState(result.next);
      }
      setFeedback(item.slot === 'chassis' || item.slot === 'paint' || item.slot === 'wheels'
        ? `${item.name} equipado no veículo da Corrida.`
        : `${item.name} equipado no perfil.`);
    } catch (error) {
      setFeedback(getErrorMessage(error, 'O equipamento não foi confirmado pelo servidor.'));
      if (usingServer()) await refreshAfterServerError();
    } finally {
      setPendingItem(null);
    }
  }

  async function handleBoost() {
    if (pendingItem()) return;
    setFeedback(null);
    setPendingItem('boost');
    try {
      if (usingServer()) {
        const snapshot = await activateBoostOnServer(appState().economy.revision);
        applyServerSnapshot(snapshot);
      } else {
        const result = triggerManualBoost(appState());
        if (!result.ok) {
          setFeedback(result.reason);
          return;
        }
        setAppState(result.next);
      }
      setFeedback('Boost manual 5× ativado (30 min · 1 energia a cada 12 min · máximo +2).');
    } catch (error) {
      setFeedback(getErrorMessage(error, 'O boost não foi confirmado.'));
      if (usingServer()) await refreshAfterServerError();
    } finally {
      setPendingItem(null);
    }
  }

  return (
    <div class="space-y-6">
      <section class="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <h2 class="text-xl font-bold text-slate-900">Energia, Boosters e Cristais</h2>
            <p class="mt-1 text-xs text-slate-600">Cristais são moeda virtual sem valor monetário. Sem pagamento real, compras avulsas ou loot box.</p>
          </div>
          <button
            type="button"
            disabled={!!pendingItem()}
            onClick={() => void handleBoost()}
            class="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-50"
          >
            {pendingItem() === 'boost' ? 'Ativando…' : 'Ativar Boost Manual 5×'}
          </button>
        </div>

        <div class="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div class="rounded-lg border border-slate-200 bg-slate-50 p-4">
            <div class="text-xs text-slate-600">Energia (1/hora até teto 20)</div>
            <div class="mt-1 text-2xl font-bold tabular-nums text-slate-900">{appState().economy.energy} / {appState().economy.maxEnergy}</div>
            <div class="mt-1 text-xs text-slate-500">Boost 5×: 30 min, +1 a cada 12 min (máx. +2), sem acúmulo.</div>
          </div>
          <div class="rounded-lg border border-slate-200 bg-slate-50 p-4">
            <div class="text-xs text-slate-600">Saldo de Cristais</div>
            <div class="mt-1 text-2xl font-bold tabular-nums text-slate-900">{appState().economy.crystals}</div>
            <div class="mt-1 text-xs text-slate-500">{usingServer() ? 'Saldo oficial sincronizado' : 'Saldo de demonstração local (separado da conta autenticada)'}</div>
          </div>
          <div class="rounded-lg border border-slate-200 bg-slate-50 p-4">
            <div class="text-xs text-slate-600">Filas FIFO Independentes</div>
            <div class="mt-1 text-sm font-semibold tabular-nums text-slate-900">XP na fila: {appState().economy.xpBoosterQueue.length} · Cristais na fila: {appState().economy.crystalBoosterQueue.length}</div>
            <div class="mt-1 text-xs text-slate-500">Sem multiplicação empilhada; aplicado apenas em ganhos positivos validados.</div>
          </div>
        </div>
      </section>

      <section class="space-y-4 rounded-xl border border-slate-200 bg-white p-6">
        <div>
          <h2 class="text-xl font-bold text-slate-900">Catálogo Determinístico da Equipe</h2>
          <p class="mt-1 text-xs text-slate-600">Veículos e identidade de perfil feitos pela equipe TypeSmooth (zero UGC). Custos e efeitos aparecem antes da ação.</p>
        </div>

        <Show when={isUnder18()}>
          <div class="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900" role="status">
            Compras desabilitadas para contas menores de 18 anos até avaliação jurídica; a personalização gratuita do ícone continua disponível.
          </div>
        </Show>

        <Show when={feedback()}>
          {(message) => <p class="rounded-lg border border-slate-200 bg-slate-100 px-4 py-2 text-sm text-slate-800" role="status">{message()}</p>}
        </Show>

        <div class="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          <For each={[...TEAM_COSMETICS_CATALOG]}>
            {(item) => {
              const owned = createMemo(() => appState().economy.ownedCosmeticIds.includes(item.id));
              const equipped = createMemo(() => itemIsEquipped(item, appState()));
              const isPending = createMemo(() => pendingItem() === item.id);
              return (
                <article class="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4">
                  <div>
                    <div class="flex items-center justify-between gap-2">
                      <span class="text-[10px] font-bold tracking-wide text-slate-500">{itemSlotLabel(item.slot)} · {item.authorTeam}</span>
                      <span class="h-4 w-4 shrink-0 rounded-full border border-slate-300" style={{ 'background-color': item.colorHex }} aria-hidden="true" />
                    </div>
                    <h3 class="mt-2 text-base font-bold text-slate-900">{item.name}</h3>
                    <p class="mt-1 text-xs text-slate-600">{item.description}</p>
                    <p class="mt-2 text-xs text-slate-700"><strong>Efeito:</strong> {item.effectLabel}</p>
                    <Show when={item.journeyClearsRequired}>
                      <p class="mt-2 rounded-md bg-indigo-50 px-2 py-1 text-xs font-semibold text-indigo-900">Desbloqueio: {item.journeyClearsRequired} níveis concluídos da Jornada</p>
                    </Show>
                    <p class="mt-2 text-xs font-semibold tabular-nums text-slate-900">Custo: {item.costCrystals} cristais</p>
                  </div>

                  <div class="mt-4 border-t border-slate-100 pt-3">
                    <Show when={owned()} fallback={
                      <button
                        type="button"
                        disabled={isUnder18() || !!pendingItem()}
                        onClick={() => void handleBuy(item.id)}
                        class="w-full rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:bg-slate-300"
                      >
                        {isUnder18() ? 'Bloqueado (under18)' : isPending() ? 'Processando…' : `Adquirir (${item.costCrystals} cristais)`}
                      </button>
                    }>
                      <button
                        type="button"
                        disabled={equipped() || !!pendingItem()}
                        onClick={() => void handleEquip(item.id)}
                        class="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:border-emerald-200 disabled:bg-emerald-50 disabled:text-emerald-800"
                      >
                        {equipped() ? 'Equipado' : isPending() ? 'Equipando…' : 'Equipar'}
                      </button>
                    </Show>
                  </div>
                </article>
              );
            }}
          </For>
        </div>
      </section>
    </div>
  );
}
