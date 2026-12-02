import { For, Show, createMemo, createSignal, onSettled } from 'solid-js';
import {
  DEFAULT_PROFILE_ICON,
  PROFILE_ICON_COLORS,
  PROFILE_ICON_SHAPES,
  PROFILE_ICON_SYMBOLS,
  type ProfileIconAppearance,
  type ProfileIconColor,
  type ProfileIconShape,
  type ProfileIconSymbol,
} from '../domain/profile-icon.ts';
import { TEAM_COSMETICS_CATALOG } from '../domain/economy.ts';
import { fetchServerSession } from '../lib/api.ts';
import {
  fetchProfileIconFromServer,
  loadLocalProfileIcon,
  saveLocalProfileIcon,
  saveProfileIconToServer,
} from '../lib/profile-icon.ts';
import { loadLocalState } from '../lib/store.ts';

const SHAPE_CLIPS: Record<ProfileIconShape, string> = {
  circle: 'circle(50% at 50% 50%)',
  roundedSquare: 'inset(0 round 24%)',
  diamond: 'polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%)',
  hexagon: 'polygon(25% 0%, 75% 0%, 100% 50%, 75% 100%, 25% 100%, 0% 50%)',
  triangle: 'polygon(50% 0%, 100% 100%, 0% 100%)',
};

export default function ProfileIconEditor() {
  const [draft, setDraft] = createSignal<ProfileIconAppearance>({ ...DEFAULT_PROFILE_ICON });
  const [savedDraft, setSavedDraft] = createSignal<ProfileIconAppearance>({ ...DEFAULT_PROFILE_ICON });
  const [displayName, setDisplayName] = createSignal('Visitante Local');
  const [equipped, setEquipped] = createSignal({
    avatarFrameId: 'avatar-frame-classic',
    nameEffectId: 'name-effect-none',
    titleId: 'typing-title-none',
  });
  const [serverMode, setServerMode] = createSignal(false);
  const [loading, setLoading] = createSignal(true);
  const [saving, setSaving] = createSignal(false);
  const [notice, setNotice] = createSignal<string | null>(null);

  const selectedColor = createMemo(
    () => PROFILE_ICON_COLORS.find((color) => color.id === draft().color) ?? PROFILE_ICON_COLORS[0]
  );
  const selectedShape = createMemo(
    () => PROFILE_ICON_SHAPES.find((shape) => shape.id === draft().shape) ?? PROFILE_ICON_SHAPES[0]
  );
  const selectedSymbol = createMemo(
    () => PROFILE_ICON_SYMBOLS.find((symbol) => symbol.id === draft().symbol) ?? PROFILE_ICON_SYMBOLS[0]
  );
  const equippedFrame = createMemo(() => TEAM_COSMETICS_CATALOG.find((item) => item.id === equipped().avatarFrameId));
  const equippedNameEffect = createMemo(() => TEAM_COSMETICS_CATALOG.find((item) => item.id === equipped().nameEffectId));
  const equippedTitle = createMemo(() => TEAM_COSMETICS_CATALOG.find((item) => item.id === equipped().titleId));
  const nameStyle = createMemo(() => {
    const id = equipped().nameEffectId;
    if (id.startsWith('name-effect-rgb-')) {
      return {
        color: 'transparent',
        'background-image': 'linear-gradient(90deg, #e11d48, #f59e0b, #059669, #2563eb, #7c3aed)',
        'background-clip': 'text',
        '-webkit-background-clip': 'text',
      };
    }
    if (id === 'name-effect-ember') {
      return {
        color: 'transparent',
        'background-image': 'linear-gradient(90deg, #9a3412, #ea580c, #f59e0b)',
        'background-clip': 'text',
        '-webkit-background-clip': 'text',
      };
    }
    if (id === 'name-effect-cosmic') {
      return {
        color: 'transparent',
        'background-image': 'linear-gradient(90deg, #4c1d95, #7c3aed, #2563eb)',
        'background-clip': 'text',
        '-webkit-background-clip': 'text',
      };
    }
    return { color: equippedNameEffect()?.colorHex ?? '#0f172a' };
  });
  const hasChanges = createMemo(
    () => JSON.stringify(draft()) !== JSON.stringify(savedDraft())
  );

  onSettled(() => {
    void initialize();
  });

  async function initialize() {
    const localIcon = loadLocalProfileIcon();
    const localState = loadLocalState();
    setDraft(localIcon);
    setSavedDraft(localIcon);
    setDisplayName(localState.profile.displayName);
    setEquipped({
      avatarFrameId: localState.economy.equippedCosmetics.avatarFrameId,
      nameEffectId: localState.economy.equippedCosmetics.nameEffectId,
      titleId: localState.economy.equippedCosmetics.titleId,
    });

    const session = await fetchServerSession();
    if (session) {
      setServerMode(true);
      setDisplayName(session.profile.displayName);
      setEquipped({
        avatarFrameId: session.economy.equippedCosmetics.avatarFrameId,
        nameEffectId: session.economy.equippedCosmetics.nameEffectId,
        titleId: session.economy.equippedCosmetics.titleId,
      });
      try {
        const serverIcon = await fetchProfileIconFromServer();
        setDraft(serverIcon);
        setSavedDraft(serverIcon);
        saveLocalProfileIcon(serverIcon);
      } catch {
        setNotice('Não foi possível carregar o ícone da conta; a prévia local foi mantida.');
      }
    }
    setLoading(false);
  }

  function changeIcon<Key extends keyof ProfileIconAppearance>(key: Key, value: ProfileIconAppearance[Key]) {
    setDraft((current) => ({ ...current, [key]: value }));
    setNotice(null);
  }

  async function saveAppearance() {
    if (saving() || !hasChanges()) return;
    const next = draft();
    saveLocalProfileIcon(next);
    setSaving(true);
    setNotice(serverMode() ? 'Salvando no servidor…' : 'Ícone salvo neste dispositivo.');
    try {
      if (serverMode()) {
        const confirmed = await saveProfileIconToServer(next);
        setDraft(confirmed);
        setSavedDraft(confirmed);
        saveLocalProfileIcon(confirmed);
        setNotice('Ícone salvo na conta e sincronizado entre dispositivos.');
      } else {
        setSavedDraft(next);
      }
    } catch {
      setSavedDraft(next);
      setNotice('Ícone salvo neste dispositivo; o servidor não confirmou a sincronização.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <section class="mb-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6" aria-labelledby="profile-icon-title">
      <div class="flex flex-col gap-5 sm:flex-row sm:items-start">
        <div class="flex min-w-32 flex-col items-center gap-2 rounded-xl bg-slate-50 p-4">
          <div class="grid h-24 w-24 place-items-center overflow-hidden rounded-full border-4 shadow-md" style={{ 'border-color': equippedFrame()?.colorHex ?? '#64748b' }} aria-label={`Ícone de ${displayName()}`}>
            <div
              class="grid h-full w-full place-items-center text-4xl"
              style={{ 'background-color': selectedColor().hex, 'clip-path': SHAPE_CLIPS[draft().shape] }}
              aria-hidden="true"
            >
              <span class="drop-shadow-sm">{selectedSymbol().glyph}</span>
            </div>
          </div>
          <span class="max-w-32 truncate text-sm font-bold" style={nameStyle()}>{displayName()}</span>
          <Show when={equippedTitle() && equippedTitle()?.id !== 'typing-title-none'}>
            <span class="max-w-32 truncate text-[10px] font-semibold text-slate-600">{equippedTitle()?.name}</span>
          </Show>
          <span class="text-[11px] text-slate-500">Prévia do perfil</span>
        </div>

        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p class="text-xs font-bold uppercase tracking-wide text-indigo-700">Personalização de perfil</p>
              <h2 id="profile-icon-title" class="mt-1 text-xl font-bold text-slate-900">Monte seu ícone</h2>
              <p class="mt-1 max-w-2xl text-sm text-slate-600">Combine uma forma geométrica, uma cor e um símbolo da equipe. Sem upload de imagens ou conteúdo criado por jogadores.</p>
            </div>
            <Show when={serverMode()} fallback={<span class="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">Prévia local</span>}>
              <span class="rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800">Conta sincronizada</span>
            </Show>
          </div>

          <Show when={!loading()} fallback={<p class="mt-5 text-sm text-slate-500" role="status">Carregando perfil…</p>}>
            <div class="mt-5 grid gap-5 lg:grid-cols-3">
              <fieldset class="space-y-2">
                <legend class="mb-2 text-sm font-semibold text-slate-800">1. Forma geométrica</legend>
                <div class="flex flex-wrap gap-2">
                  <For each={[...PROFILE_ICON_SHAPES]}>{(shape) => (
                    <button
                      type="button"
                      aria-pressed={draft().shape === shape.id ? 'true' : 'false'}
                      onClick={() => changeIcon('shape', shape.id)}
                      class={`rounded-lg border px-3 py-2 text-xs font-semibold transition ${draft().shape === shape.id ? 'border-indigo-700 bg-indigo-50 text-indigo-900' : 'border-slate-300 text-slate-700 hover:bg-slate-50'}`}
                    >
                      {shape.label}
                    </button>
                  )}</For>
                </div>
              </fieldset>

              <fieldset class="space-y-2">
                <legend class="mb-2 text-sm font-semibold text-slate-800">2. Cor</legend>
                <div class="flex flex-wrap gap-2">
                  <For each={[...PROFILE_ICON_COLORS]}>{(color) => (
                    <button
                      type="button"
                      aria-label={`Cor ${color.label}`}
                      aria-pressed={draft().color === color.id ? 'true' : 'false'}
                      title={color.label}
                      onClick={() => changeIcon('color', color.id as ProfileIconColor)}
                      class={`grid h-10 w-10 place-items-center rounded-full border-2 ${draft().color === color.id ? 'border-slate-900 ring-2 ring-offset-2 ring-indigo-500' : 'border-white shadow-sm'}`}
                      style={{ 'background-color': color.hex }}
                    >
                      <span class="sr-only">{color.label}</span>
                    </button>
                  )}</For>
                </div>
                <p class="text-xs text-slate-500">Selecionada: {selectedColor().label}</p>
              </fieldset>

              <fieldset class="space-y-2">
                <legend class="mb-2 text-sm font-semibold text-slate-800">3. Símbolo</legend>
                <div class="flex flex-wrap gap-2">
                  <For each={[...PROFILE_ICON_SYMBOLS]}>{(symbol) => (
                    <button
                      type="button"
                      aria-pressed={draft().symbol === symbol.id ? 'true' : 'false'}
                      onClick={() => changeIcon('symbol', symbol.id as ProfileIconSymbol)}
                      class={`flex min-h-10 items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold ${draft().symbol === symbol.id ? 'border-indigo-700 bg-indigo-50 text-indigo-900' : 'border-slate-300 text-slate-700 hover:bg-slate-50'}`}
                    >
                      <Show when={symbol.glyph}><span aria-hidden="true" class="text-lg">{symbol.glyph}</span></Show>
                      {symbol.label}
                    </button>
                  )}</For>
                </div>
              </fieldset>
            </div>

            <div class="mt-5 flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
              <p class="text-xs text-slate-600">Prévia: {selectedShape().label} · {selectedColor().label} · {selectedSymbol().label}</p>
              <button
                type="button"
                disabled={saving() || !hasChanges()}
                onClick={() => void saveAppearance()}
                class="rounded-lg bg-indigo-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-800 disabled:cursor-not-allowed disabled:bg-slate-300"
              >
                {saving() ? 'Salvando…' : 'Salvar ícone'}
              </button>
            </div>
            <Show when={notice()}>{(message) => <p class="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700" role="status">{message()}</p>}</Show>
          </Show>
        </div>
      </div>
    </section>
  );
}
