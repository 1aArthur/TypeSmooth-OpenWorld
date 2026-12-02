import { Show, createMemo, createSignal, onSettled } from 'solid-js';
import { JOURNEY_LEVELS } from '../domain/journey.ts';
import {
  createHydrationSafeState,
  syncWithBackendOrSandbox,
  triggerManualBoost,
  type AppPersistedSandbox,
} from '../lib/store.ts';

export default function HubOverview() {
  const [state, setState] = createSignal<AppPersistedSandbox>(createHydrationSafeState());
  const [statusMessage, setStatusMessage] = createSignal<string>('Verificando sessão sincronizada...');
  const [loading, setLoading] = createSignal<boolean>(true);
  const [boostFeedback, setBoostFeedback] = createSignal<string | null>(null);

  onSettled(() => {
    let active = true;
    void syncWithBackendOrSandbox().then((res) => {
      if (!active) return;
      setState(res.state);
      setStatusMessage(res.backendMessage);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  });

  const completedCount = createMemo(() => Object.keys(state().journeyCompletions).length);
  const activeXpBooster = createMemo(() => state().economy.xpBoosterQueue[0] ?? null);
  const activeCrystalBooster = createMemo(() => state().economy.crystalBoosterQueue[0] ?? null);

  function handleActivateBoost() {
    const res = triggerManualBoost(state());
    if (!res.ok) {
      setBoostFeedback(res.reason);
      return;
    }
    setState(res.next);
    setBoostFeedback('Boost manual 5× ativado por 30 minutos (1 energia a cada 12 min, máximo +2).');
  }

  return (
    <section aria-labelledby="resumo-conta-titulo" class="space-y-6">
      <div class="bg-white border border-slate-200 rounded-xl p-6">
        <div class="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-slate-100 pb-5">
          <div>
            <h2 id="resumo-conta-titulo" class="text-xl font-bold text-slate-900">
              Painel da Conta e Progresso
            </h2>
            <p class="text-sm text-slate-600 mt-1">
              <span>{state().profile.displayName}</span>
              <span aria-hidden="true"> · </span>
              <span>
                Faixa etária: {state().profile.ageTier === 'under18' ? 'Menor de 18 anos' : 'Adulto'} (autodeclarada, não verificada)
              </span>
              <span aria-hidden="true"> · </span>
              <span>
                {state().profile.syncMode === 'server'
                  ? 'Conta autenticada via Google OAuth'
                  : 'Estado local de demonstração (separado do saldo oficial)'}
              </span>
            </p>
          </div>

          <div class="flex flex-wrap items-center gap-3">
            <a
              href="/api/auth/google/start"
              class="px-4 py-2 text-sm font-semibold rounded-lg border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              Entrar com Google
            </a>
            <a
              href="/jornada"
              class="px-4 py-2 text-sm font-semibold rounded-lg bg-blue-700 text-white hover:bg-blue-800 transition-colors whitespace-nowrap"
            >
              Continuar Jornada
            </a>
          </div>
        </div>

        <Show when={!loading()} fallback={<p class="text-sm text-slate-500 pt-4">Sincronizando estado...</p>}>
          <p class="text-xs text-slate-600 pt-4" role="status">
            {statusMessage()}
          </p>
        </Show>

        <div class="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-5">
          <div class="p-4 rounded-lg bg-slate-50 border border-slate-200">
            <div class="text-xs text-slate-600">Jornada</div>
            <div class="text-2xl font-bold text-slate-900 tabular-nums mt-1">
              {completedCount()} / {JOURNEY_LEVELS.length}
            </div>
            <div class="text-xs text-slate-500 mt-1">11 trilhas · v1.0.0</div>
          </div>

          <div class="p-4 rounded-lg bg-slate-50 border border-slate-200">
            <div class="text-xs text-slate-600">Energia (1/h)</div>
            <div class="text-2xl font-bold text-slate-900 tabular-nums mt-1">
              {state().economy.energy} / {state().economy.maxEnergy}
            </div>
            <button
              type="button"
              onClick={handleActivateBoost}
              class="mt-2 text-xs font-semibold text-blue-700 hover:underline"
            >
              Ativar boost manual 5× (30 min)
            </button>
          </div>

          <div class="p-4 rounded-lg bg-slate-50 border border-slate-200">
            <div class="text-xs text-slate-600">Cristais Virtuais</div>
            <div class="text-2xl font-bold text-slate-900 tabular-nums mt-1">
              {state().economy.crystals}
            </div>
            <div class="text-xs text-slate-500 mt-1">Sem valor monetário</div>
          </div>

          <div class="p-4 rounded-lg bg-slate-50 border border-slate-200">
            <div class="text-xs text-slate-600">Experiência e Boosters FIFO</div>
            <div class="text-2xl font-bold text-slate-900 tabular-nums mt-1">
              {state().economy.xp} XP
            </div>
            <div class="text-xs text-slate-500 mt-1">
              XP: {activeXpBooster() ? `${activeXpBooster()!.multiplier}× ativo` : 'fila vazia'} · Cristais:{' '}
              {activeCrystalBooster() ? `${activeCrystalBooster()!.multiplier}× ativo` : 'fila vazia'}
            </div>
          </div>
        </div>

        <Show when={boostFeedback()}>
          {(msg) => (
            <p class="mt-4 text-sm text-slate-800 bg-slate-100 border border-slate-200 rounded-lg px-4 py-2.5" role="status">
              {msg()}
            </p>
          )}
        </Show>
      </div>
    </section>
  );
}
