import { For, Show, createEffect, createSignal, onSettled } from 'solid-js';
import type { StudioBlock, StudioProject, StudioViewMode } from '../domain/types.ts';
import { createDefaultStudioProject } from '../domain/studio.ts';
import { loadLocalState, saveLocalState } from '../lib/store.ts';
import type { LazyStudio3DHandle } from '../lib/studio3d.ts';
import StudioChess from './StudioChess.tsx';

const BLOCK_TEMPLATES: Array<{ kind: StudioBlock['kind']; label: string; color: string }> = [
  { kind: 'torre', label: 'Torre Prisma', color: '#1d4ed8' },
  { kind: 'arvore', label: 'Ipê Rúnico', color: '#059669' },
  { kind: 'pista', label: 'Trecho de Pista', color: '#334155' },
  { kind: 'marco', label: 'Marco Central', color: '#d97706' },
  { kind: 'rampa', label: 'Rampa Modular', color: '#0891b2' },
];

export default function StudioApp() {
  const [project, setProject] = createSignal<StudioProject>(createDefaultStudioProject());
  const [mode, setMode] = createSignal<StudioViewMode>('2d');
  const [loading3d, setLoading3d] = createSignal<boolean>(false);
  const [lazyLoadMs, setLazyLoadMs] = createSignal<number | null>(null);
  const [saveNotice, setSaveNotice] = createSignal<string | null>(null);
  let threeContainer: HTMLDivElement | undefined;
  let threeHandle: LazyStudio3DHandle | null = null;

  onSettled(() => {
    const saved = loadLocalState();
    setProject(saved.studioProject);
    setMode(saved.studioProject.activeMode === '3d' ? '2d' : saved.studioProject.activeMode);
    return () => {
      threeHandle?.dispose();
      threeHandle = null;
    };
  });

  createEffect(
    () => ({ m: mode(), blocks: project().blocks }),
    (curr) => {
      if (curr.m === '3d' && threeHandle) {
        threeHandle.updateBlocks(curr.blocks);
      }
    }
  );

  async function switchMode(nextMode: StudioViewMode) {
    setMode(nextMode);
    if (nextMode !== '3d') {
      threeHandle?.dispose();
      threeHandle = null;
      return;
    }

    if (!threeContainer) return;
    setLoading3d(true);
    const t0 = performance.now();
    const mod = await import('../lib/studio3d.ts');
    const elapsed = Math.round(performance.now() - t0);
    setLazyLoadMs(elapsed);
    setLoading3d(false);

    if (mode() === '3d' && threeContainer) {
      threeHandle?.dispose();
      threeHandle = mod.mountLazyStudio3D(threeContainer, project().blocks);
    }
  }

  function addBlock(tpl: (typeof BLOCK_TEMPLATES)[number]) {
    const count = project().blocks.length;
    const angle = count * 1.1;
    const block: StudioBlock = {
      id: `blk-${Date.now()}`,
      kind: tpl.kind,
      label: tpl.label,
      x: Number((Math.cos(angle) * 2.2).toFixed(2)),
      y: 0,
      z: Number((Math.sin(angle) * 2.0 - 0.5).toFixed(2)),
      color: tpl.color,
      scale: 1,
    };
    const next: StudioProject = {
      ...project(),
      blocks: [...project().blocks, block],
      updatedAt: new Date().toISOString(),
      revision: project().revision + 1,
    };
    setProject(next);
    persistProject(next);
  }

  function removeBlock(id: string) {
    const next: StudioProject = {
      ...project(),
      blocks: project().blocks.filter((b) => b.id !== id),
      updatedAt: new Date().toISOString(),
      revision: project().revision + 1,
    };
    setProject(next);
    persistProject(next);
  }

  function persistProject(next: StudioProject) {
    const state = loadLocalState();
    saveLocalState({ ...state, studioProject: next });
    setSaveNotice(`Rascunho privado salvo (revisão ${next.revision}).`);
  }

  return (
    <div class="space-y-6">
      <StudioChess />
      <div class="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div class="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <div class="text-xs text-slate-500">
              Visibilidade: Privado por padrão (sem publicação pública) · Revisão {project().revision}
            </div>
            <h2 class="text-xl font-bold text-slate-900 mt-0.5">{project().title}</h2>
          </div>

          <div class="flex items-center gap-2" role="tablist" aria-label="Modo de visualização do Studio">
            <button
              type="button"
              role="tab"
              aria-selected={mode() === '2d' ? 'true' : 'false'}
              onClick={() => void switchMode('2d')}
              class={[
                'px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors',
                mode() === '2d'
                  ? 'bg-emerald-700 text-white border-emerald-700'
                  : 'bg-white text-slate-700 border-slate-300',
              ]}
            >
              Planta 2D
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode() === '2.5d' ? 'true' : 'false'}
              onClick={() => void switchMode('2.5d')}
              class={[
                'px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors',
                mode() === '2.5d'
                  ? 'bg-emerald-700 text-white border-emerald-700'
                  : 'bg-white text-slate-700 border-slate-300',
              ]}
            >
              Isométrico 2.5D
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode() === '3d' ? 'true' : 'false'}
              onClick={() => void switchMode('3d')}
              data-testid="studio-enable-3d"
              class={[
                'px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors',
                mode() === '3d'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-300',
              ]}
            >
              Preview 3D (Lazy)
            </button>
          </div>
        </div>

        <Show when={mode() === '2d'}>
          <div class="h-80 rounded-xl bg-slate-100 border border-slate-200 relative overflow-hidden">
            <svg viewBox="-4 -4 8 8" class="w-full h-full">
              <defs>
                <pattern id="grid2d" width="1" height="1" patternUnits="userSpaceOnUse">
                  <path d="M 1 0 L 0 0 0 1" fill="none" stroke="#cbd5e1" stroke-width="0.04" />
                </pattern>
              </defs>
              <rect x="-4" y="-4" width="8" height="8" fill="url(#grid2d)" />
              <For each={project().blocks}>
                {(b) => (
                  <g transform={`translate(${b.x}, ${b.z})`}>
                    <circle r="0.32" fill={b.color} />
                    <text y="0.62" text-anchor="middle" font-size="0.26" fill="#0f172a">
                      {b.label}
                    </text>
                  </g>
                )}
              </For>
            </svg>
          </div>
        </Show>

        <Show when={mode() === '2.5d'}>
          <div class="h-80 rounded-xl bg-slate-900 border border-slate-800 relative overflow-hidden">
            <svg viewBox="-6 -4 12 8" class="w-full h-full">
              <For each={project().blocks}>
                {(b) => {
                  const isoX = (b.x - b.z) * 0.9;
                  const isoY = (b.x + b.z) * 0.45;
                  return (
                    <g transform={`translate(${isoX}, ${isoY})`}>
                      <polygon
                        points="0,-0.45 0.55,-0.15 0,0.15 -0.55,-0.15"
                        fill={b.color}
                        stroke="#f8fafc"
                        stroke-width="0.04"
                      />
                      <polygon
                        points="-0.55,-0.15 0,0.15 0,0.6 -0.55,0.3"
                        fill={b.color}
                        opacity="0.75"
                      />
                      <polygon
                        points="0.55,-0.15 0,0.15 0,0.6 0.55,0.3"
                        fill={b.color}
                        opacity="0.55"
                      />
                      <text y="0.95" text-anchor="middle" font-size="0.28" fill="#e2e8f0">
                        {b.label}
                      </text>
                    </g>
                  );
                }}
              </For>
            </svg>
          </div>
        </Show>

        <div class={{ hidden: mode() !== '3d' }}>
          <Show when={loading3d()}>
            <p class="text-sm text-slate-600 py-4">Carregando módulo Three.js sob demanda...</p>
          </Show>
          <div
            ref={(el) => {
              threeContainer = el;
            }}
            data-testid="studio-3d-canvas-mount"
            class="rounded-xl overflow-hidden border border-slate-200 bg-slate-200 min-h-40"
          />
          <Show when={lazyLoadMs() !== null}>
            <p class="text-xs text-slate-600 mt-2 tabular-nums">
              Three.js carregado sob demanda em {lazyLoadMs()} ms (zero custo de Three.js nas rotas 2D/2.5D).
            </p>
          </Show>
        </div>

        <div class="flex flex-wrap items-center gap-2 pt-2">
          <span class="text-xs font-semibold text-slate-600 mr-1">Adicionar bloco:</span>
          <For each={BLOCK_TEMPLATES}>
            {(tpl) => (
              <button
                type="button"
                onClick={() => addBlock(tpl)}
                class="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                + {tpl.label}
              </button>
            )}
          </For>
        </div>

        <div class="border-t border-slate-100 pt-4">
          <h3 class="text-sm font-bold text-slate-900 mb-2">Objetos na cena ({project().blocks.length})</h3>
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            <For each={project().blocks}>
              {(b) => (
                <div class="flex items-center justify-between px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                  <span class="font-medium text-slate-800 truncate">{b.label}</span>
                  <button
                    type="button"
                    onClick={() => removeBlock(b.id)}
                    aria-label={`Remover ${b.label}`}
                    class="text-red-700 font-semibold hover:underline ml-2"
                  >
                    Remover
                  </button>
                </div>
              )}
            </For>
          </div>
        </div>

        <Show when={saveNotice()}>
          {(n) => <p class="text-xs text-emerald-800" role="status">{n()}</p>}
        </Show>
      </div>
    </div>
  );
}
