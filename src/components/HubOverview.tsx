import { Show, createMemo, createSignal, onSettled } from 'solid-js';
import { JOURNEY_LEVELS } from '../domain/journey.ts';
import {
  createHydrationSafeState,
  syncWithBackendOrSandbox,
  triggerManualBoost,
  type AppPersistedSandbox,
} from '../lib/store.ts';
import { AppIcon, KeycapIcon } from './Icons.tsx';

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
      <div class="bg-[#fbfefb] border border-[#b6dfc2] rounded-xl p-6">
        <div class="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-[#dcf0e1] pb-5">
          <div>
            <h2 id="resumo-conta-titulo" class="text-xl font-bold text-[#133121] flex items-center gap-2.5">
              <KeycapIcon name="tree-fruit" size="sm" />
              <span>Painel da Conta e Colheita de Progresso</span>
            </h2>
            <p class="text-sm text-[#2e5940] mt-1">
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
              class="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg border border-[#b6dfc2] bg-white text-[#133121] hover:bg-[#e2f3e6] transition-colors whitespace-nowrap"
            >
              <AppIcon name="users" class="w-4 h-4 text-[#1e6b40]" />
              Entrar com Google
            </a>
            <a
              href="/jornada"
              class="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg bg-[#1e6b40] text-white hover:bg-[#165432] transition-colors whitespace-nowrap"
            >
              <AppIcon name="keyboard" class="w-4 h-4 text-white" />
              Continuar Jornada
            </a>
          </div>
        </div>

        <Show when={!loading()} fallback={<p class="text-sm text-[#2e5940] pt-4">Sincronizando estado...</p>}>
          <p class="text-xs text-[#2e5940] pt-4" role="status">
            {statusMessage()}
          </p>
        </Show>

        <div class="grid grid-cols-2 lg:grid-cols-5 gap-4 mt-5">
          <div class="p-4 rounded-xl bg-[#f1faf3] border border-[#b6dfc2]">
            <div class="flex items-center justify-between gap-2 text-xs font-semibold text-[#2e5940]">
              <span>Jornada</span>
              <KeycapIcon name="keyboard" size="sm" />
            </div>
            <div class="text-2xl font-bold text-[#133121] tabular-nums mt-1.5">
              {completedCount()} / {JOURNEY_LEVELS.length}
            </div>
            <div class="text-xs text-[#2e5940] mt-1">11 trilhas · v1.0.0</div>
          </div>

          <div class="p-4 rounded-xl bg-[#f1faf3] border border-[#b6dfc2]">
            <div class="flex items-center justify-between gap-2 text-xs font-semibold text-[#2e5940]">
              <span>Energia (1/h)</span>
              <KeycapIcon name="bolt" size="sm" />
            </div>
            <div class="text-2xl font-bold text-[#133121] tabular-nums mt-1.5">
              {state().economy.energy} / {state().economy.maxEnergy}
            </div>
            <button
              type="button"
              onClick={handleActivateBoost}
              class="mt-2 text-xs font-semibold text-[#1e6b40] hover:underline"
            >
              Ativar boost manual 5×
            </button>
          </div>

          <div class="p-4 rounded-xl bg-[#f1faf3] border border-[#b6dfc2]">
            <div class="flex items-center justify-between gap-2 text-xs font-semibold text-[#2e5940]">
              <span>Cristais Virtuais</span>
              <KeycapIcon name="gem" size="sm" />
            </div>
            <div class="text-2xl font-bold text-[#133121] tabular-nums mt-1.5">
              {state().economy.crystals}
            </div>
            <div class="text-xs text-[#2e5940] mt-1">Sem valor monetário</div>
          </div>

          <div class="p-4 rounded-xl bg-[#f1faf3] border border-[#b6dfc2]">
            <div class="flex items-center justify-between gap-2 text-xs font-semibold text-[#2e5940]">
              <span>Experiência e Boosters</span>
              <KeycapIcon name="trophy" size="sm" />
            </div>
            <div class="text-2xl font-bold text-[#133121] tabular-nums mt-1.5">
              {state().economy.xp} XP
            </div>
            <div class="text-xs text-[#2e5940] mt-1">
              XP: {activeXpBooster() ? `${activeXpBooster()!.multiplier}×` : 'livre'} · Cristais:{' '}
              {activeCrystalBooster() ? `${activeCrystalBooster()!.multiplier}×` : 'livre'}
            </div>
          </div>

          <div class="p-4 rounded-xl bg-[#f1faf3] border border-[#b6dfc2] col-span-2 lg:col-span-1">
            <div class="flex items-center justify-between gap-2 text-xs font-semibold text-[#2e5940]">
              <span>Viveiro & RPG</span>
              <KeycapIcon name="sword" size="sm" />
            </div>
            <div class="text-2xl font-bold text-[#133121] tabular-nums mt-1.5">
              {state().rpgProgress.xpTotal} XP RPG
            </div>
            <div class="text-xs text-[#2e5940] mt-1 tabular-nums">
              Recorde Viveiro: {state().nurseryBestScore} pts
            </div>
          </div>
        </div>

        <Show when={boostFeedback()}>
          {(msg) => (
            <p class="mt-4 text-sm text-[#133121] bg-[#dcf0e1] border border-[#9fd1ae] rounded-lg px-4 py-2.5" role="status">
              {msg()}
            </p>
          )}
        </Show>
      </div>
    </section>
  );
}
