import { For, Show, createMemo, createSignal, onSettled } from 'solid-js';
import { TEAM_COSMETICS_CATALOG } from '../domain/economy.ts';
import {
  buyCosmeticInState,
  createHydrationSafeState,
  equipCosmeticInState,
  loadLocalState,
  triggerManualBoost,
  type AppPersistedSandbox,
} from '../lib/store.ts';

export default function ShopApp() {
  const [appState, setAppState] = createSignal<AppPersistedSandbox>(createHydrationSafeState());
  const [feedback, setFeedback] = createSignal<string | null>(null);

  onSettled(() => {
    setAppState(loadLocalState());
  });

  const isUnder18 = createMemo(() => appState().profile.ageTier === 'under18');

  function handleBuy(itemId: string) {
    const res = buyCosmeticInState(appState(), itemId);
    if (!res.ok) {
      setFeedback(res.reason);
      return;
    }
    setAppState(res.next);
    setFeedback('Cosmético adquirido no inventário com sucesso.');
  }

  function handleEquip(itemId: string) {
    const res = equipCosmeticInState(appState(), itemId);
    if (!res.ok) {
      setFeedback(res.reason);
      return;
    }
    setAppState(res.next);
    setFeedback('Item equipado no veículo da Corrida.');
  }

  function handleBoost() {
    const res = triggerManualBoost(appState());
    if (!res.ok) {
      setFeedback(res.reason);
      return;
    }
    setAppState(res.next);
    setFeedback('Boost manual 5× ativado (30 min · 1 energia a cada 12 min · máximo +2).');
  }

  return (
    <div class="space-y-6">
      <section class="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <h2 class="text-xl font-bold text-slate-900">Energia, Boosters e Cristais</h2>
            <p class="text-xs text-slate-600 mt-1">
              Cristais são moeda virtual sem valor monetário. Sem pagamento real e sem loot box.
            </p>
          </div>
          <button
            type="button"
            onClick={handleBoost}
            class="px-4 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800"
          >
            Ativar Boost Manual 5×
          </button>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div class="p-4 rounded-lg bg-slate-50 border border-slate-200">
            <div class="text-xs text-slate-600">Energia (1/hora até teto 20)</div>
            <div class="text-2xl font-bold text-slate-900 tabular-nums mt-1">
              {appState().economy.energy} / {appState().economy.maxEnergy}
            </div>
            <div class="text-xs text-slate-500 mt-1">
              Boost 5×: 30 min, +1 a cada 12 min (máx. +2), sem acúmulo.
            </div>
          </div>

          <div class="p-4 rounded-lg bg-slate-50 border border-slate-200">
            <div class="text-xs text-slate-600">Saldo de Cristais</div>
            <div class="text-2xl font-bold text-slate-900 tabular-nums mt-1">
              {appState().economy.crystals}
            </div>
            <div class="text-xs text-slate-500 mt-1">
              {appState().profile.syncMode === 'server'
                ? 'Saldo oficial sincronizado'
                : 'Saldo de demonstração local (separado da conta autenticada)'}
            </div>
          </div>

          <div class="p-4 rounded-lg bg-slate-50 border border-slate-200">
            <div class="text-xs text-slate-600">Filas FIFO Independentes</div>
            <div class="text-sm font-semibold text-slate-900 mt-1 tabular-nums">
              XP na fila: {appState().economy.xpBoosterQueue.length} · Cristais na fila:{' '}
              {appState().economy.crystalBoosterQueue.length}
            </div>
            <div class="text-xs text-slate-500 mt-1">
              Sem multiplicação empilhada; aplicado apenas em ganhos positivos validados.
            </div>
          </div>
        </div>
      </section>

      <section class="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 class="text-xl font-bold text-slate-900">Catálogo Determinístico da Equipe</h2>
            <p class="text-xs text-slate-600 mt-0.5">
              Todos os cosméticos são feitos pela equipe TypeSmooth (zero UGC). Item, custo e efeito exibidos antes da ação.
            </p>
          </div>
        </div>

        <Show when={isUnder18()}>
          <div class="p-4 rounded-lg bg-amber-50 border border-amber-300 text-sm text-amber-900" role="status">
            Compras desabilitadas para contas menores de 18 anos (under18) até avaliação jurídica da política.
          </div>
        </Show>

        <Show when={feedback()}>
          {(msg) => (
            <p class="text-sm text-slate-800 bg-slate-100 border border-slate-200 rounded-lg px-4 py-2" role="status">
              {msg()}
            </p>
          )}
        </Show>

        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <For each={[...TEAM_COSMETICS_CATALOG]}>
            {(item) => {
              const owned = createMemo(() => appState().economy.ownedCosmeticIds.includes(item.id));
              const equipped = createMemo(() => {
                const eq = appState().economy.equippedCosmetics;
                return eq.chassisId === item.id || eq.paintId === item.id || eq.wheelsId === item.id;
              });

              return (
                <article class="border border-slate-200 rounded-xl p-4 flex flex-col justify-between bg-white">
                  <div>
                    <div class="flex items-center justify-between gap-2">
                      <span class="text-xs text-slate-500">{item.slot.toUpperCase()} · {item.authorTeam}</span>
                      <span
                        class="w-4 h-4 rounded-full border border-slate-300 shrink-0"
                        style={{ 'background-color': item.colorHex }}
                        aria-hidden="true"
                      />
                    </div>
                    <h3 class="text-base font-bold text-slate-900 mt-1">{item.name}</h3>
                    <p class="text-xs text-slate-600 mt-1">{item.description}</p>
                    <p class="text-xs text-slate-700 mt-2">
                      <strong>Efeito:</strong> {item.effectLabel}
                    </p>
                    <p class="text-xs text-slate-900 font-semibold mt-1 tabular-nums">
                      Custo: {item.costCrystals} cristais
                    </p>
                  </div>

                  <div class="mt-4 pt-3 border-t border-slate-100">
                    <Show
                      when={owned()}
                      fallback={
                        <button
                          type="button"
                          disabled={isUnder18()}
                          onClick={() => handleBuy(item.id)}
                          class="w-full px-3 py-2 rounded-lg bg-emerald-700 disabled:bg-slate-300 text-white text-xs font-semibold hover:bg-emerald-800"
                        >
                          {isUnder18() ? 'Bloqueado (under18)' : `Adquirir (${item.costCrystals} cristais)`}
                        </button>
                      }
                    >
                      <button
                        type="button"
                        disabled={equipped()}
                        onClick={() => handleEquip(item.id)}
                        class="w-full px-3 py-2 rounded-lg border border-slate-300 disabled:bg-emerald-50 disabled:text-emerald-800 disabled:border-emerald-200 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                      >
                        {equipped() ? 'Equipado' : 'Equipar'}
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
