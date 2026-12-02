import { createSignal, onCleanup } from 'solid-js';
import { MASTER_VOLUME_CHANGE_EVENT, MASTER_VOLUME_STORAGE_KEY } from '../lib/game-settings.ts';

const DEFAULT_VOLUME = 0.05;
const MAX_VOLUME = 0.2;
const VOLUME_STORAGE_KEY = 'typesmooth_music_volume';
const MUTED_STORAGE_KEY = 'typesmooth_music_muted';

export default function MusicPlayer() {
  const [isPlaying, setIsPlaying] = createSignal(false);
  const [volume, setVolume] = createSignal(DEFAULT_VOLUME);
  const [masterVolume, setMasterVolume] = createSignal(1);
  const [isMuted, setIsMuted] = createSignal(false);
  const [error, setError] = createSignal('');
  let audio: HTMLAudioElement | undefined;
  let masterListenerAttached = false;

  function syncAudioVolume() {
    if (audio) audio.volume = isMuted() ? 0 : volume() * masterVolume();
  }

  function handleMasterVolumeChange(event: Event) {
    const requested = (event as CustomEvent<number>).detail;
    if (typeof requested !== 'number' || !Number.isFinite(requested)) return;
    setMasterVolume(Math.max(0, Math.min(1, requested)));
    syncAudioVolume();
  }

  onCleanup(() => {
    audio?.pause();
    if (masterListenerAttached && typeof window !== 'undefined') {
      window.removeEventListener(MASTER_VOLUME_CHANGE_EVENT, handleMasterVolumeChange);
    }
  });

  async function togglePlayback() {
    if (!audio) return;

    if (isPlaying()) {
      audio.pause();
      setIsPlaying(false);
      return;
    }

    setError('');
    try {
      await audio.play();
      setIsPlaying(true);
    } catch {
      setIsPlaying(false);
      setError('Não foi possível iniciar a trilha. Tente novamente.');
    }
  }

  function updateVolume(event: InputEvent & { currentTarget: HTMLInputElement }) {
    const nextVolume = Math.max(0, Math.min(MAX_VOLUME, event.currentTarget.valueAsNumber / 100));
    setVolume(nextVolume);
    syncAudioVolume();

    try {
      window.localStorage.setItem(VOLUME_STORAGE_KEY, String(nextVolume));
    } catch {
      // A preferência é apenas um conforto; não é necessária para reproduzir a faixa.
    }
  }

  function toggleMute() {
    const nextMuted = !isMuted();
    setIsMuted(nextMuted);
    syncAudioVolume();
    try {
      window.localStorage.setItem(MUTED_STORAGE_KEY, String(nextMuted));
    } catch {
      // A preferência de silêncio não é necessária para reproduzir a faixa.
    }
  }

  return (
    <details class="relative">
      <summary
        class="list-none inline-flex cursor-pointer select-none items-center gap-1.5 rounded-lg border border-[#a7d6b5] bg-[#fcfffd] px-2.5 py-1.5 text-xs font-semibold text-[#234d36] shadow-sm transition-colors hover:bg-[#e2f3e6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1c6b3f]"
        aria-label="Abrir controles da música de fundo"
      >
        <span aria-hidden="true">♫</span>
        <span>Música</span>
        {isPlaying() && <span class="h-1.5 w-1.5 rounded-full bg-[#278552]" aria-label="reproduzindo" />}
      </summary>

      <div
        class="absolute right-0 top-full z-50 mt-2 w-64 rounded-xl border border-[#a7d6b5] bg-[#fcfffd] p-3 text-[#133121] shadow-lg"
        role="group"
        aria-label="Controles da trilha ambiente"
      >
        <p class="text-sm font-bold">Bosque em Ritmo</p>
        <p class="mt-0.5 text-xs text-[#41684f]">Trilha ambiente original</p>

        <button
          type="button"
          class="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#1c6b3f] px-3 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#145330]"
          onClick={togglePlayback}
          aria-pressed={isPlaying() ? 'true' : 'false'}
        >
          <span aria-hidden="true">{isPlaying() ? 'Ⅱ' : '▶'}</span>
          <span>{isPlaying() ? 'Pausar trilha' : 'Tocar trilha'}</span>
        </button>

        <button
          type="button"
          class="mt-2 inline-flex w-full items-center justify-center rounded-lg border border-[#a7d6b5] bg-white px-3 py-2 text-sm font-semibold text-[#234d36] transition-colors hover:bg-[#e2f3e6]"
          onClick={toggleMute}
          aria-pressed={isMuted() ? 'true' : 'false'}
        >
          {isMuted() ? 'Ativar som da música' : 'Silenciar música'}
        </button>

        <label class="mt-3 flex items-center justify-between gap-3 text-xs font-semibold" for="typesmooth-music-volume">
          <span>Volume baixo</span>
          <span>{Math.round(volume() * 100)}%</span>
        </label>
        <input
          id="typesmooth-music-volume"
          class="mt-1 w-full accent-[#1c6b3f]"
          type="range"
          min="0"
          max="20"
          step="1"
          value={Math.round(volume() * 100)}
          onInput={updateVolume}
          aria-label="Volume da trilha, ajustável de zero a vinte por cento"
        />
        <p class="mt-1 text-[11px] leading-4 text-[#557260]">O navegador só inicia o áudio depois do seu toque.</p>
        <p class="mt-1 min-h-4 text-xs text-[#9a3e32]" role="status" aria-live="polite">{error()}</p>
      </div>

      <audio
        ref={(element) => {
          audio = element;
          if (typeof window === 'undefined') return;

          window.addEventListener(MASTER_VOLUME_CHANGE_EVENT, handleMasterVolumeChange);
          masterListenerAttached = true;
          try {
            const savedVolume = window.localStorage.getItem(VOLUME_STORAGE_KEY);
            setIsMuted(window.localStorage.getItem(MUTED_STORAGE_KEY) === 'true');
            const storedMasterVolume = window.localStorage.getItem(MASTER_VOLUME_STORAGE_KEY);
            if (storedMasterVolume !== null) {
              const parsedMasterVolume = Number(storedMasterVolume);
              if (Number.isFinite(parsedMasterVolume)) {
                setMasterVolume(Math.max(0, Math.min(1, parsedMasterVolume)));
              }
            }
            if (savedVolume !== null) {
              const parsedVolume = Number(savedVolume);
              if (Number.isFinite(parsedVolume)) {
                const nextVolume = Math.max(0, Math.min(MAX_VOLUME, parsedVolume));
                setVolume(nextVolume);
              }
            }
          } catch {
            // A música continua funcionando mesmo se o armazenamento local estiver indisponível.
          }

          syncAudioVolume();
        }}
        src="/audio/typesmooth-trilha-ambiente.mp3"
        preload="none"
        loop
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onError={() => setError('A trilha não pôde ser carregada.')}
      />
    </details>
  );
}
