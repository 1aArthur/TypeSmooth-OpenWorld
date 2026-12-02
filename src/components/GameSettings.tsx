import { createSignal, onSettled } from 'solid-js';
import {
  DEFAULT_GAME_SETTINGS,
  DEFAULT_MASTER_VOLUME,
  announceGameSettingsChange,
  announceMasterVolumeChange,
  loadGameSettings,
  loadMasterVolume,
  saveGameSettings,
  saveMasterVolume,
  type AnimationLevel,
  type GameSettings,
  type GraphicsQuality,
} from '../lib/game-settings.ts';

export default function GameSettings() {
  const [settings, setSettings] = createSignal<GameSettings>(DEFAULT_GAME_SETTINGS);
  const [masterVolume, setMasterVolume] = createSignal<number>(DEFAULT_MASTER_VOLUME);
  let audioContext: AudioContext | undefined;

  function updateSettings(patch: Partial<GameSettings>) {
    const next = { ...settings(), ...patch };
    setSettings(next);
    saveGameSettings(next);
    document.documentElement.dataset.typesmoothAnimation = next.animationLevel;
    announceGameSettingsChange(next);
  }

  function updateMasterVolume(value: number) {
    const next = saveMasterVolume(value);
    setMasterVolume(next);
    announceMasterVolumeChange(next);
  }

  function playSoftClick() {
    const volume = masterVolume();
    if (!settings().uiClickSounds || volume <= 0 || typeof window.AudioContext === 'undefined') return;

    try {
      audioContext ??= new window.AudioContext();
      if (audioContext.state === 'suspended') void audioContext.resume().catch(() => undefined);

      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      const now = audioContext.currentTime;
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(560, now);
      oscillator.frequency.exponentialRampToValueAtTime(470, now + 0.055);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, 0.012 * volume), now + 0.009);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.065);
      oscillator.connect(gain);
      gain.connect(audioContext.destination);
      oscillator.start(now);
      oscillator.stop(now + 0.07);
    } catch {
      // Áudio de interface é opcional e não deve interromper uma ação.
    }
  }

  function handleDocumentClick(event: MouseEvent) {
    if (!(event.target instanceof Element)) return;
    const control = event.target.closest<HTMLElement>(
      'button:not(:disabled), a[href], summary, input[type="checkbox"]:not(:disabled), input[type="radio"]:not(:disabled), select:not(:disabled), [role="button"], [role="tab"]'
    );
    if (!control || control.getAttribute('aria-disabled') === 'true') return;
    playSoftClick();
  }

  onSettled(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    const restoredSettings = loadGameSettings();
    const restoredVolume = saveMasterVolume(loadMasterVolume());
    setSettings(restoredSettings);
    setMasterVolume(restoredVolume);
    document.documentElement.dataset.typesmoothAnimation = restoredSettings.animationLevel;
    announceMasterVolumeChange(restoredVolume);
    announceGameSettingsChange(restoredSettings);
    document.addEventListener('click', handleDocumentClick, true);
    return () => {
      document.removeEventListener('click', handleDocumentClick, true);
      if (audioContext && audioContext.state !== 'closed') void audioContext.close();
    };
  });

  function onGraphicsQualityChange(value: string) {
    if (value === 'low' || value === 'balanced' || value === 'high') {
      updateSettings({ graphicsQuality: value as GraphicsQuality });
    }
  }

  function onAnimationLevelChange(value: string) {
    if (value === 'full' || value === 'reduced' || value === 'off') {
      updateSettings({ animationLevel: value as AnimationLevel });
    }
  }

  return (
    <details class="typesmooth-game-settings relative">
      <summary
        class="list-none inline-flex cursor-pointer select-none items-center gap-1.5 rounded-lg border border-[#a7d6b5] bg-[#fcfffd] px-2.5 py-1.5 text-xs font-semibold text-[#234d36] shadow-sm transition-colors hover:bg-[#e2f3e6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c6b3f]"
        aria-label="Abrir configurações do jogo e do site"
        aria-controls="typesmooth-game-settings-panel"
      >
        <span aria-hidden="true">⚙</span>
        <span>Configurações</span>
      </summary>
      <section
        id="typesmooth-game-settings-panel"
        class="absolute right-0 top-full z-50 mt-2 max-h-[min(80vh,42rem)] w-[min(23rem,calc(100vw-1.5rem))] overflow-y-auto rounded-xl border border-[#a7d6b5] bg-[#fcfffd] p-4 text-[#133121] shadow-xl"
        aria-label="Preferências de áudio, gráficos e animações"
      >
        <h2 class="text-base font-bold">Configurações</h2>
        <p class="mt-1 text-xs leading-5 text-[#557260]">Suas escolhas ficam salvas neste dispositivo.</p>

        <fieldset class="mt-4 border-t border-[#dcf0e1] pt-3">
          <legend class="px-1 text-sm font-bold">Áudio</legend>
          <div class="mt-1 flex items-center justify-between gap-3">
            <label for="typesmooth-master-volume" class="text-xs font-semibold">Volume geral</label>
            <output for="typesmooth-master-volume" class="min-w-10 text-right text-xs tabular-nums" aria-live="polite">
              {Math.round(masterVolume() * 100)}%
            </output>
          </div>
          <input
            id="typesmooth-master-volume"
            class="mt-1 w-full accent-[#1c6b3f]"
            type="range"
            min="0"
            max="100"
            step="5"
            value={Math.round(masterVolume() * 100)}
            onInput={(event) => updateMasterVolume(Number(event.currentTarget.value) / 100)}
            aria-describedby="typesmooth-master-volume-help"
          />
          <div class="mt-2 flex items-center gap-2">
            <button
              type="button"
              class="rounded-lg border border-[#a7d6b5] px-3 py-1.5 text-xs font-semibold text-[#1c6b3f] hover:bg-[#e2f3e6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c6b3f]"
              onClick={() => updateMasterVolume(masterVolume() === 0 ? DEFAULT_MASTER_VOLUME : 0)}
            >
              {masterVolume() === 0 ? 'Ativar volume' : 'Silenciar'}
            </button>
            <label class="inline-flex cursor-pointer items-center gap-2 text-xs font-medium">
              <input
                type="checkbox"
                class="h-4 w-4 accent-[#1c6b3f]"
                checked={settings().uiClickSounds}
                onChange={(event) => updateSettings({ uiClickSounds: event.currentTarget.checked })}
              />
              Sons suaves ao clicar
            </label>
          </div>
          <p id="typesmooth-master-volume-help" class="mt-2 text-[11px] leading-4 text-[#557260]">
            A música de fundo começa baixa; este volume geral também pode reduzi-la até zero. O controle próprio da música continua disponível no cabeçalho.
          </p>
        </fieldset>

        <fieldset class="mt-4 border-t border-[#dcf0e1] pt-3">
          <legend class="px-1 text-sm font-bold">Qualidade gráfica</legend>
          <label for="typesmooth-graphics-quality" class="mt-1 block text-xs font-semibold">Prévia 3D do Studio</label>
          <select
            id="typesmooth-graphics-quality"
            class="mt-1 w-full rounded-lg border border-[#b6dfc2] bg-white px-3 py-2 text-sm text-[#133121] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c6b3f]"
            value={settings().graphicsQuality}
            onChange={(event) => onGraphicsQualityChange(event.currentTarget.value)}
          >
            <option value="low">Economia — até 1×, sem sombras</option>
            <option value="balanced">Equilibrada — até 1,5×, com sombras</option>
            <option value="high">Alta — até 2×, com sombras</option>
          </select>
          <p class="mt-2 text-[11px] leading-4 text-[#557260]">
            Este ajuste afeta somente a prévia 3D do Studio. Não altera as vistas 2D/2.5D, o WebXR nem os jogos em canvas.
          </p>
        </fieldset>

        <fieldset class="mt-4 border-t border-[#dcf0e1] pt-3">
          <legend class="px-1 text-sm font-bold">Animações da interface</legend>
          <label for="typesmooth-animation-level" class="mt-1 block text-xs font-semibold">Movimento de CSS</label>
          <select
            id="typesmooth-animation-level"
            class="mt-1 w-full rounded-lg border border-[#b6dfc2] bg-white px-3 py-2 text-sm text-[#133121] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c6b3f]"
            value={settings().animationLevel}
            onChange={(event) => onAnimationLevelChange(event.currentTarget.value)}
          >
            <option value="full">Completa</option>
            <option value="reduced">Reduzida</option>
            <option value="off">Desativada</option>
          </select>
          <p class="mt-2 text-[11px] leading-4 text-[#557260]">
            Reduz ou desativa animações e transições de CSS do site; movimentos próprios dos jogos, canvas e 3D não são afetados.
          </p>
        </fieldset>
      </section>
      <style>{`
        html[data-typesmooth-animation="reduced"] *,
        html[data-typesmooth-animation="reduced"] *::before,
        html[data-typesmooth-animation="reduced"] *::after {
          animation-duration: 180ms !important;
          animation-delay: 0ms !important;
          animation-iteration-count: 1 !important;
          transition-duration: 140ms !important;
          scroll-behavior: auto !important;
        }
        html[data-typesmooth-animation="off"] *,
        html[data-typesmooth-animation="off"] *::before,
        html[data-typesmooth-animation="off"] *::after {
          animation: none !important;
          transition: none !important;
          scroll-behavior: auto !important;
        }
      `}</style>
    </details>
  );
}
