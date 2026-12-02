import { For, Show, createEffect, createMemo, createSignal, onCleanup } from 'solid-js';
import {
  STUDIO_CHESS_PIECES,
  STUDIO_CHESS_THEMES,
  STUDIO_CHESS_TEXTURES,
  type StudioChessPieceType,
  type StudioChessTheme,
  type StudioChessTexture,
} from '../domain/studio-chess.ts';
import './studio-chess.css';

const FILES = 'abcdefgh';
const MAJOR_PIECES: StudioChessPieceType[] = ['rook', 'knight', 'bishop', 'queen', 'king', 'bishop', 'knight', 'rook'];
const STARTING_SQUARES = Array.from({ length: 64 }, (_, index) => {
  const row = Math.floor(index / 8);
  const fileIndex = index % 8;
  const pieceType: StudioChessPieceType | null = row === 0 ? MAJOR_PIECES[fileIndex]
    : row === 1 || row === 6 ? 'pawn'
      : row === 7 ? MAJOR_PIECES[fileIndex]
        : null;
  const side: 'white' | 'black' | null = row < 2 ? 'black' : row > 5 ? 'white' : null;
  return {
    id: `${FILES[fileIndex]}${8 - row}`,
    isDark: (row + fileIndex) % 2 === 1,
    piece: pieceType && side ? { type: pieceType, side } : null,
  };
});

function findTexture(id: string): StudioChessTexture {
  return STUDIO_CHESS_TEXTURES.find((texture) => texture.id === id) ?? STUDIO_CHESS_TEXTURES[0];
}

function glyphFor(type: StudioChessPieceType, side: 'white' | 'black'): string {
  const piece = STUDIO_CHESS_PIECES.find((item) => item.id === type)!;
  return side === 'white' ? piece.glyphWhite : piece.glyphBlack;
}

export default function StudioChess() {
  const [mode, setMode] = createSignal<'2d' | '2.5d' | '3d'>('2d');
  const [themeId, setThemeId] = createSignal(STUDIO_CHESS_THEMES[0].id);
  const [textureId, setTextureId] = createSignal(STUDIO_CHESS_TEXTURES[0].id);
  const [loading3d, setLoading3d] = createSignal(false);
  const [error3d, setError3d] = createSignal<string | null>(null);
  let threeContainer: HTMLDivElement | undefined;

  const activeTheme = createMemo<StudioChessTheme>(() =>
    STUDIO_CHESS_THEMES.find((theme) => theme.id === themeId()) ?? STUDIO_CHESS_THEMES[0]
  );
  const activeTexture = createMemo(() => findTexture(textureId()));

  createEffect(
    () => ({ view: mode(), theme: activeTheme(), texture: activeTexture() }),
    (state) => {
      if (state.view !== '3d' || !threeContainer) return;
      let cancelled = false;
      let dispose: (() => void) | null = null;
      setLoading3d(true);
      setError3d(null);

      void import('../lib/studio-chess-3d.ts')
        .then(({ mountStudioChess3D }) => {
          if (cancelled || !threeContainer) return;
          try {
            dispose = mountStudioChess3D(threeContainer, { theme: state.theme, texture: state.texture });
          } catch {
            setError3d('A visualização 3D não pôde ser iniciada neste dispositivo.');
          } finally {
            setLoading3d(false);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setLoading3d(false);
            setError3d('A visualização 3D não pôde ser carregada.');
          }
        });

      onCleanup(() => {
        cancelled = true;
        dispose?.();
      });
    }
  );

  function chooseTheme(theme: StudioChessTheme) {
    setThemeId(theme.id);
  }

  return (
    <section class="studio-chess-card" aria-labelledby="studio-chess-title">
      <header class="studio-chess-header">
        <div>
          <p class="studio-chess-kicker">STUDIO · XADREZ</p>
          <h2 id="studio-chess-title">Tabuleiro de peças personalizadas</h2>
          <p>Prévia do conjunto inicial com peças e visuais oficiais criados pela equipe.</p>
        </div>
        <div class="studio-chess-mode-tabs" role="group" aria-label="Modo de visualização do tabuleiro">
          <For each={[
            { id: '2d' as const, label: '2D' },
            { id: '2.5d' as const, label: '2.5D' },
            { id: '3d' as const, label: '3D' },
          ]}>
            {(option) => (
              <button type="button" aria-pressed={mode() === option.id ? 'true' : 'false'} onClick={() => { setMode(option.id); }}>
                {option.label}
              </button>
            )}
          </For>
        </div>
      </header>

      <div class="studio-chess-main">
        <div class="studio-chess-preview-panel">
          <div class="studio-chess-preview-title">
            <div>
              <h3>Prévia do tabuleiro</h3>
              <p>{mode() === '2d' ? 'Planta plana e leve' : mode() === '2.5d' ? 'Perspectiva isométrica' : 'Cena 3D com peças modeladas'}</p>
            </div>
            <span class="studio-chess-private-pill">Sem partida ou ranking</span>
          </div>

          <Show when={mode() !== '3d'}>
            <div class="studio-chess-board-frame" data-view={mode()}>
              <div class="studio-chess-board" role="grid" aria-label="Prévia do tabuleiro de xadrez na posição inicial">
                <For each={STARTING_SQUARES}>
                  {(square) => (
                    <div
                      class={`studio-chess-square ${square.isDark ? 'is-dark' : 'is-light'}`}
                      style={{ '--square-light': activeTheme().boardLight, '--square-dark': activeTheme().boardDark }}
                      role="gridcell"
                      aria-label={`${square.id}${square.piece ? `, ${square.piece.side === 'white' ? 'branca' : 'preta'}: ${STUDIO_CHESS_PIECES.find((piece) => piece.id === square.piece!.type)?.label}` : ', vazia'}`}
                    >
                      <Show when={square.piece}>
                        {(piece) => (
                          <span
                            class={`studio-chess-piece ${piece().side}`}
                            style={{ background: activeTexture().background, 'border-color': activeTheme().accentColor }}
                            aria-hidden="true"
                          >
                            {glyphFor(piece().type, piece().side)}
                          </span>
                        )}
                      </Show>
                    </div>
                  )}
                </For>
              </div>
            </div>
          </Show>
          <Show when={mode() === '3d'}>
            <div class="studio-chess-three-wrap">
              <div ref={(el) => { threeContainer = el; }} class="studio-chess-three-canvas" aria-label="Tabuleiro tridimensional de xadrez" />
              <Show when={loading3d()}><p class="studio-chess-inline-status">Carregando a cena 3D…</p></Show>
              <Show when={error3d()}><p class="studio-chess-inline-status" role="status">{error3d()}</p></Show>
            </div>
          </Show>

          <div class="studio-chess-selected-style">
            <span class="studio-chess-style-swatch" style={{ background: activeTexture().background }} />
            <div>
              <strong>{activeTheme().name}</strong>
              <span>Conjunto oficial da equipe · {activeTexture().name}</span>
            </div>
          </div>
        </div>

        <aside class="studio-chess-side-panel">
          <section aria-labelledby="studio-chess-sets-title">
            <div class="studio-chess-section-heading">
              <div><h3 id="studio-chess-sets-title">Conjuntos oficiais</h3><p>10 visuais criados pela equipe</p></div>
              <span class="studio-chess-team-label">Equipe</span>
            </div>
            <div class="studio-chess-theme-grid">
              <For each={STUDIO_CHESS_THEMES}>
                {(theme) => (
                  <button
                    type="button"
                    class={`studio-chess-theme ${themeId() === theme.id ? 'is-selected' : ''}`}
                            aria-pressed={themeId() === theme.id ? 'true' : 'false'}
                    onClick={() => chooseTheme(theme)}
                  >
                    <span class="studio-chess-theme-dot" style={{ background: theme.accentColor }} />
                    <span class="studio-chess-theme-copy"><strong>{theme.name}</strong><small>{theme.description}</small></span>
                  </button>
                )}
              </For>
            </div>
          </section>

          <section aria-labelledby="studio-chess-pieces-title">
            <div class="studio-chess-section-heading">
              <div><h3 id="studio-chess-pieces-title">Peças da equipe</h3><p>Os seis tipos clássicos do xadrez</p></div>
            </div>
            <div class="studio-chess-piece-catalog">
              <For each={STUDIO_CHESS_PIECES}>
                {(piece) => <span><b aria-hidden="true">{piece.glyphWhite}</b>{piece.label}</span>}
              </For>
            </div>
          </section>

          <section aria-labelledby="studio-chess-textures-title">
            <div class="studio-chess-section-heading">
              <div><h3 id="studio-chess-textures-title">Texturas oficiais</h3><p>10 acabamentos para trocar</p></div>
            </div>
            <div class="studio-chess-texture-grid">
              <For each={STUDIO_CHESS_TEXTURES}>
                {(texture) => (
                  <button
                    type="button"
                    class={`studio-chess-texture ${textureId() === texture.id ? 'is-selected' : ''}`}
                    aria-label={`Usar textura ${texture.name}`}
                    aria-pressed={textureId() === texture.id ? 'true' : 'false'}
                    onClick={() => setTextureId(texture.id)}
                  >
                    <span style={{ background: texture.background }} />
                    <small>{texture.name}</small>
                  </button>
                )}
              </For>
            </div>
          </section>
        </aside>
      </div>

      <footer class="studio-chess-economy-note">
        <div>
          <strong>Recompensas do Studio — ainda inativas</strong>
          <p>Peças oficiais são obtidas por missões; esta prévia visual não concede XP nem altera o saldo de cristais.</p>
          <p>Fatores de bônus não são exibidos nem aplicados até a validação server-side de ganhos positivos, sem empilhamento e fora de partidas/rankings.</p>
        </div>
        <span class="studio-chess-inactive-badge">Não ativo</span>
      </footer>
      <p class="studio-chess-local-note">Somente peças e texturas oficiais da equipe; criação e compartilhamento por jogadores estão desativados.</p>
    </section>
  );
}
