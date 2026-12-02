import { For, Show, createMemo, createSignal, onCleanup } from 'solid-js';
import {
  RPG_CHAPTERS,
  type RpgProgressSnapshot,
} from '../domain/rpg.ts';
import './rpg-campaign.css';

type XrBlocksModule = typeof import('xrblocks');
type XrMapScript = InstanceType<XrBlocksModule['Script']> & { refresh: () => void };
type ThreeGeometry = import('three').BufferGeometry<import('three').NormalBufferAttributes>;
type ThreeMaterial = import('three').Material;

interface Props {
  rpgProgress: RpgProgressSnapshot;
  onContinueAdventure: () => void;
  onEnterChapter: (chapterIndex: number) => void;
}

type ChapterStatus = 'completed' | 'available' | 'locked';

interface CampaignChapter {
  chapterIndex: number;
  chapter: (typeof RPG_CHAPTERS)[number];
  status: ChapterStatus;
  isCurrent: boolean;
}

function statusLabel(status: ChapterStatus) {
  if (status === 'completed') return 'Concluído';
  if (status === 'available') return 'Disponível';
  return 'Bloqueado';
}

function areaKindLabel(kind: string) {
  if (kind === 'missao') return 'Missão';
  if (kind === 'exploracao') return 'Exploração';
  if (kind === 'chefe') return 'Chefe';
  return 'Combate';
}

function statusColor(status: ChapterStatus, isCurrent: boolean) {
  if (isCurrent) return 0x78d9ff;
  if (status === 'completed') return 0x52c77a;
  if (status === 'available') return 0xf2c14e;
  return 0x82918a;
}

function areaColor(kind: string) {
  if (kind === 'missao') return 0x75c7ff;
  if (kind === 'exploracao') return 0x67d890;
  if (kind === 'chefe') return 0xff776b;
  return 0xf1bd59;
}

export default function RpgCampaign(props: Props) {
  const [selectedChapterIndex, setSelectedChapterIndex] = createSignal<number | null>(null);
  const [xrOpen, setXrOpen] = createSignal(false);
  const [xrLoading, setXrLoading] = createSignal(false);
  const [xrStatus, setXrStatus] = createSignal('Esta visualização é opcional e não altera o progresso do RPG.');

  let xrCanvasElement: HTMLCanvasElement | undefined;
  let xrButtonHostElement: HTMLDivElement | undefined;
  let xrModule: XrBlocksModule | undefined;
  let refreshXrMap: (() => void) | undefined;
  let xrInitialization: Promise<void> | undefined;
  let xrInitializationFailed = false;
  let xrDisposed = false;

  const chapters = createMemo<CampaignChapter[]>(() => {
    const completedQuestIds = new Set(props.rpgProgress.completedQuests);

    return RPG_CHAPTERS.map((chapter, chapterIndex) => {
      const completed = completedQuestIds.has(chapter.questId);
      const prerequisitesCompleted = RPG_CHAPTERS.slice(0, chapterIndex).every((previous) =>
        completedQuestIds.has(previous.questId)
      );
      const status: ChapterStatus = completed
        ? 'completed'
        : prerequisitesCompleted
          ? 'available'
          : 'locked';
      return {
        chapterIndex,
        chapter,
        status,
        isCurrent: chapterIndex === props.rpgProgress.chapterIndex,
      };
    });
  });

  const completedCount = createMemo(
    () => chapters().filter((chapter) => chapter.status === 'completed').length
  );
  const unlockedCount = createMemo(
    () => chapters().filter((chapter) => chapter.status !== 'locked').length
  );
  const progressPercent = createMemo(() =>
    chapters().length === 0 ? 0 : Math.round((completedCount() / chapters().length) * 100)
  );
  const currentChapter = createMemo(
    () => chapters().find((entry) => entry.isCurrent) ?? chapters()[0] ?? null
  );
  const selectedChapter = createMemo(() => {
    const requested = chapters().find(
      (entry) => entry.chapterIndex === selectedChapterIndex()
    );
    if (requested && requested.status !== 'locked') return requested;
    return currentChapter() ?? chapters().find((entry) => entry.status === 'available') ?? null;
  });

  async function initializeXr() {
    if (xrDisposed) return;

    if (xrInitializationFailed) {
      setXrStatus('A visualização XR falhou nesta sessão. A campanha 2D continua disponível; atualize a página antes de tentar novamente.');
      return;
    }

    if (xrInitialization && xrLoading()) {
      await xrInitialization;
      return;
    }

    if (xrModule) {
      refreshXrMap?.();
      xrModule.core.resume();
      const manager = xrModule.core.webXRSessionManager;
      if (manager?.isXRSupported() === false) {
        setXrStatus('WebXR imersivo está indisponível neste navegador, dispositivo ou contexto. A campanha 2D continua disponível.');
      } else if (manager?.currentSession) {
        setXrStatus('Sessão XR ativa. Use “Sair do XR” ou feche a visualização para voltar à campanha 2D.');
      } else {
        setXrStatus('Visualização pronta. Use o botão do XRBlocks para entrar na sessão imersiva.');
      }
      return;
    }

    const hasWebXr =
      typeof navigator !== 'undefined' &&
      'xr' in navigator &&
      Boolean((navigator as Navigator & { xr?: unknown }).xr);
    if (!hasWebXr) {
      setXrStatus('WebXR não está disponível neste navegador ou contexto seguro. A campanha 2D continua disponível.');
      return;
    }

    if (!xrCanvasElement) {
      setXrStatus('Não foi possível preparar a tela XR. A campanha 2D continua disponível.');
      return;
    }

    setXrLoading(true);
    setXrStatus('Carregando a visualização XR…');

    const task = (async () => {
      let importedXr: XrBlocksModule | undefined;
      try {
        const [THREE, xb] = await Promise.all([import('three'), import('xrblocks')]);
        importedXr = xb;
        if (xrDisposed || !xrOpen()) return;

        const options = new xb.Options();
        options.formFactor = 'xr';
        options.rendererBackend = 'webgl';
        options.canvas = xrCanvasElement;
        options.enableSimulator = false;
        options.xrSessionMode = 'immersive-vr';
        options.fallbackToVR = false;
        options.webxrRequiredFeatures = [];
        options.webxrOptionalFeatures = ['local-floor'];
        options.referenceSpaceType = 'local-floor';
        options.permissions = { geolocation: false, camera: false, microphone: false };
        options.deviceCamera.enabled = false;
        options.controllers.enabled = false;
        options.hands.enabled = false;
        options.gestures.enabled = false;
        options.headGestures.enabled = false;
        options.strokes.enabled = false;
        options.reticles.enabled = false;
        options.depth = new xb.DepthOptions();
        options.lighting = new xb.LightingOptions();
        options.world = new xb.WorldOptions();
        options.context = new xb.ContextOptions();
        options.ai = new xb.AIOptions();
        options.sound.speechRecognizer.enabled = false;
        options.sound.speechSynthesizer.enabled = false;
        options.xrButton.enabled = true;
        options.xrButton.appTitle = 'TypeSmooth · Campanha RPG';
        options.xrButton.appDescription = 'Mapa informativo; sem controles de jogo';
        options.xrButton.startText = 'Entrar em XR';
        options.xrButton.endText = 'Sair do XR';
        options.xrButton.invalidText = 'XR indisponível';
        options.xrButton.showEnterSimulatorButton = false;
        options.xrButton.alwaysAutostartSimulator = false;

        class CampaignMapScene extends xb.Script {
          private resources: Array<{ dispose: () => void }> = [];

          private addMesh(geometry: ThreeGeometry, material: ThreeMaterial, position: { x: number; y: number; z: number }) {
            const mesh = new THREE.Mesh(geometry, material);
            mesh.position.set(position.x, position.y, position.z);
            this.add(mesh);
            this.resources.push(geometry, material);
            return mesh;
          }

          private addLabel(text: string, color: string, position: { x: number; y: number; z: number }, width = 1.22) {
            const canvas = document.createElement('canvas');
            canvas.width = 1024;
            canvas.height = 144;
            const context = canvas.getContext('2d');
            if (!context) return;
            context.fillStyle = 'rgba(7, 24, 15, 0.88)';
            context.fillRect(0, 0, canvas.width, canvas.height);
            context.fillStyle = color;
            context.font = '700 54px system-ui, sans-serif';
            context.textAlign = 'center';
            context.textBaseline = 'middle';
            context.fillText(text, canvas.width / 2, canvas.height / 2, canvas.width - 40);

            const texture = new THREE.CanvasTexture(canvas);
            texture.colorSpace = THREE.SRGBColorSpace;
            const material = new THREE.SpriteMaterial({
              map: texture,
              transparent: true,
              depthWrite: false,
            });
            const sprite = new THREE.Sprite(material);
            sprite.position.set(position.x, position.y, position.z);
            sprite.scale.set(width, width * 0.14, 1);
            this.add(sprite);
            this.resources.push(texture, material);
          }

          init() {
            this.rebuildScene();
          }

          refresh() {
            this.rebuildScene();
          }

          private rebuildScene() {
            for (const resource of this.resources) resource.dispose();
            this.resources = [];
            this.clear();

            const mapEntries = chapters();
            const selected = selectedChapter();
            const focusedChapterIndex = selected?.chapterIndex ?? props.rpgProgress.chapterIndex;
            const focusedAreaIndex = props.rpgProgress.areaIndex;

            xb.core.scene.background = new THREE.Color(0x07160f);
            this.add(new THREE.HemisphereLight(0xd8ffe1, 0x183221, 2.1));
            const keyLight = new THREE.DirectionalLight(0xfff1c7, 1.7);
            keyLight.position.set(-3, 6, 4);
            this.add(keyLight);

            const floorGeometry = new THREE.PlaneGeometry(36, 36);
            const floorMaterial = new THREE.MeshStandardMaterial({
              color: 0x10271a,
              roughness: 1,
              metalness: 0,
            });
            const floor = this.addMesh(floorGeometry, floorMaterial, { x: 0, y: 0, z: -8 });
            floor.rotation.x = -Math.PI / 2;

            const count = mapEntries.length;
            const columns = Math.max(1, Math.min(4, Math.ceil(Math.sqrt(count))));
            const positions = mapEntries.map((entry, index) => {
              const row = Math.floor(index / columns);
              const inRow = index % columns;
              const rowCount = Math.min(columns, count - row * columns);
              const column = row % 2 === 0 ? inRow : rowCount - 1 - inRow;
              return new THREE.Vector3(
                (column - (rowCount - 1) / 2) * 1.24,
                1.52,
                -3.2 - row * 1.32,
              );
            });

            if (positions.length > 1) {
              const routeGeometry = new THREE.BufferGeometry().setFromPoints(positions);
              const routeMaterial = new THREE.LineBasicMaterial({
                color: 0x6bbd81,
                transparent: true,
                opacity: 0.72,
              });
              const route = new THREE.Line(routeGeometry, routeMaterial);
              this.add(route);
              this.resources.push(routeGeometry, routeMaterial);
            }

            this.addLabel('CAMPANHA RPG · TYPESMOOTH', '#edfff0', { x: 0, y: 2.18, z: -2.35 }, 2.45);

            mapEntries.forEach((entry, index) => {
              const position = positions[index];
              const color = statusColor(entry.status, entry.isCurrent);
              const colorHex = `#${color.toString(16).padStart(6, '0')}`;
              const base = this.addMesh(
                new THREE.CylinderGeometry(0.43, 0.49, 0.1, 24),
                new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.12, roughness: 0.55 }),
                { x: position.x, y: position.y - 0.25, z: position.z },
              );
              base.castShadow = false;
              this.addMesh(
                new THREE.DodecahedronGeometry(0.19, 0),
                new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: entry.isCurrent ? 0.55 : 0.2, roughness: 0.35 }),
                { x: position.x, y: position.y, z: position.z },
              );
              const ring = this.addMesh(
                new THREE.TorusGeometry(0.34, 0.022, 8, 32),
                new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.32, roughness: 0.45 }),
                { x: position.x, y: position.y - 0.18, z: position.z },
              );
              ring.rotation.x = Math.PI / 2;

              const shortTitle = entry.chapter.title.replace(/^Capítulo\s+\d+\s*[·-]\s*/i, '');
              const chapterLabel = `${entry.chapter.index + 1}. ${shortTitle} · ${statusLabel(entry.status)}${entry.isCurrent ? ' · atual' : ''}`;
              this.addLabel(chapterLabel, colorHex, { x: position.x, y: position.y + 0.39, z: position.z }, 1.42);

              const areas = entry.chapter.areas;
              const spacing = areas.length <= 1 ? 0 : 0.58 / (areas.length - 1);
              areas.forEach((area, areaIndex) => {
                const isCurrentArea = entry.chapterIndex === focusedChapterIndex && areaIndex === focusedAreaIndex;
                const areaX = position.x + (areaIndex - (areas.length - 1) / 2) * spacing;
                this.addMesh(
                  new THREE.SphereGeometry(isCurrentArea ? 0.075 : 0.052, 12, 10),
                  new THREE.MeshStandardMaterial({
                    color: isCurrentArea ? 0xffffff : areaColor(area.kind),
                    emissive: areaColor(area.kind),
                    emissiveIntensity: isCurrentArea ? 0.9 : 0.18,
                    roughness: 0.35,
                  }),
                  { x: areaX, y: position.y - 0.39, z: position.z },
                );
              });
            });

            xb.core.camera.position.set(0, 1.5, 0);
            xb.core.camera.updateProjectionMatrix();
          }

          dispose() {
            for (const resource of this.resources) resource.dispose();
            this.resources = [];
            super.dispose();
          }
        }

        const mapScene: XrMapScript = new CampaignMapScene();
        refreshXrMap = () => mapScene.refresh();
        xrModule = xb;
        xb.add(mapScene);
        await xb.init(options);

        const manager = xb.core.webXRSessionManager;
        if (manager) {
          manager.addEventListener(xb.WebXRSessionEventType.SESSION_ERROR, (event) => {
            if (xrDisposed) return;
            const error = event.error;
            const name = error instanceof Error ? error.name : '';
            if (name === 'NotAllowedError') {
              setXrStatus('O navegador/dispositivo negou a permissão para iniciar a sessão WebXR. A campanha 2D continua disponível.');
            } else if (name === 'SecurityError') {
              setXrStatus('O navegador bloqueou WebXR por segurança ou pela origem da página. A campanha 2D continua disponível.');
            } else if (name === 'NotSupportedError') {
              setXrStatus('O navegador/dispositivo não suporta a sessão WebXR solicitada. A campanha 2D continua disponível.');
            } else {
              setXrStatus('A sessão XR não pôde iniciar. A campanha 2D continua disponível.');
            }
          });
          manager.addEventListener(xb.WebXRSessionEventType.SESSION_START, () => {
            if (xrDisposed || !xrOpen()) {
              void manager.endSession().catch(() => undefined);
              xb.core.pause();
              return;
            }
            setXrStatus('Sessão XR ativa. Use “Sair do XR” ou feche a visualização para voltar à campanha 2D.');
          });
          manager.addEventListener(xb.WebXRSessionEventType.SESSION_END, () => {
            if (!xrDisposed && xrOpen()) setXrStatus('Sessão XR encerrada. Você pode entrar novamente ou voltar à campanha 2D.');
          });
        }

        const sdkButton = document.getElementById('XRButtonWrapper');
        if (sdkButton && xrButtonHostElement) xrButtonHostElement.appendChild(sdkButton);

        if (xrDisposed || !xrOpen()) {
          if (manager?.currentSession) await manager.endSession().catch(() => undefined);
          xb.core.pause();
          return;
        }

        if (manager?.isXRSupported() === false) {
          setXrStatus('WebXR imersivo está indisponível neste navegador, dispositivo ou contexto. A campanha 2D continua disponível.');
        } else if (manager?.currentSession) {
          setXrStatus('Sessão XR ativa. Use “Sair do XR” ou feche a visualização para voltar à campanha 2D.');
        } else {
          setXrStatus('Visualização pronta. Use o botão do XRBlocks para entrar na sessão imersiva.');
        }
      } catch {
        xrInitializationFailed = true;
        if (!xrDisposed) setXrStatus('Não foi possível iniciar a visualização XR. O jogo e o progresso 2D permanecem intactos.');
        if (importedXr?.core.lifecycle === 'running') importedXr.core.pause();
      } finally {
        if (!xrDisposed) setXrLoading(false);
      }
    })();

    xrInitialization = task;
    await task;
  }

  function handleOpenXr() {
    setXrOpen(true);
    void initializeXr();
  }

  async function handleCloseXr() {
    const manager = xrModule?.core.webXRSessionManager;
    if (manager?.currentSession) {
      try {
        await manager.endSession();
      } catch {
        if (manager.currentSession) {
          setXrStatus('A sessão XR ainda está ativa. Use o botão “Sair do XR” antes de fechar a visualização.');
          return;
        }
      }
    }
    xrModule?.core.pause();
    setXrOpen(false);
    setXrStatus('Visualização fechada. A campanha 2D continua disponível e inalterada.');
  }

  onCleanup(() => {
    xrDisposed = true;
    refreshXrMap = undefined;
    const manager = xrModule?.core.webXRSessionManager;
    xrModule?.core.pause();
    if (manager?.currentSession) void manager.endSession().catch(() => undefined);
  });

  return (
    <section class="rpg-campaign" aria-labelledby="rpg-campaign-title">
      <header class="rpg-campaign__hero">
        <div class="rpg-campaign__hero-copy">
          <p class="rpg-campaign__eyebrow">Campanha principal · mapa de fases</p>
          <h2 id="rpg-campaign-title">As Crônicas do Mundo Aberto</h2>
          <p>
            Escolha uma missão liberada, acompanhe os capítulos concluídos e avance com as
            vitórias já registradas no seu progresso salvo.
          </p>
        </div>
        <div class="rpg-campaign__hero-actions">
          <button
            type="button"
            class="rpg-campaign__xr-launch"
            onClick={handleOpenXr}
            aria-haspopup="dialog"
            aria-expanded={xrOpen() ? 'true' : 'false'}
          >
            Visualizar mapa em XR
            <span aria-hidden="true">◇</span>
          </button>
          <button
            type="button"
            class="rpg-campaign__continue"
            onClick={props.onContinueAdventure}
          >
            Continuar aventura
            <span aria-hidden="true">→</span>
          </button>
        </div>
      </header>

      <div class="rpg-campaign__overview" aria-label="Resumo da campanha RPG">
        <article class="rpg-campaign__stat rpg-campaign__stat--progress">
          <div class="rpg-campaign__stat-topline">
            <span>Capítulos concluídos</span>
            <strong class="rpg-campaign__number">
              {completedCount()} / {chapters().length}
            </strong>
          </div>
          <div
            class="rpg-campaign__progress-track"
            role="progressbar"
            aria-label="Capítulos RPG concluídos"
            aria-valuemin="0"
            aria-valuemax={chapters().length}
            aria-valuenow={completedCount()}
            aria-valuetext={`${completedCount()} de ${chapters().length} capítulos concluídos`}
          >
            <span style={{ width: `${progressPercent()}%` }} />
          </div>
          <span class="rpg-campaign__stat-note">{progressPercent()}% da campanha</span>
        </article>
        <article class="rpg-campaign__stat">
          <span>Capítulos liberados</span>
          <strong class="rpg-campaign__number">{unlockedCount()}</strong>
          <span class="rpg-campaign__stat-note">de {chapters().length} capítulos</span>
        </article>
        <article class="rpg-campaign__stat">
          <span>Experiência RPG</span>
          <strong class="rpg-campaign__number">{props.rpgProgress.xpTotal} XP</strong>
          <span class="rpg-campaign__stat-note">
            {props.rpgProgress.completedQuests.length} missões registradas
          </span>
        </article>
        <article class="rpg-campaign__stat">
          <span>Capítulo atual</span>
          <strong class="rpg-campaign__chapter">
            {currentChapter()?.chapter.title ?? 'Nenhum capítulo disponível'}
          </strong>
          <span class="rpg-campaign__stat-note">
            {props.rpgProgress.bestWpm} WPM · {props.rpgProgress.bestAccuracy}% de precisão
          </span>
        </article>
      </div>

      <div class="rpg-campaign__layout">
        <div class="rpg-campaign__map" aria-label="Capítulos da campanha">
          <Show
            when={chapters().length > 0}
            fallback={
              <div class="rpg-campaign__empty">
                <h3>Os capítulos estão a caminho</h3>
                <p>Quando houver capítulos disponíveis, eles aparecerão neste mapa.</p>
              </div>
            }
          >
            <For each={chapters()}>
              {(entry) => {
                const selected = () => selectedChapter()?.chapterIndex === entry.chapterIndex;
                return (
                  <article
                    class={[
                      'rpg-campaign__phase',
                      `is-${entry.status}`,
                      entry.isCurrent ? 'is-current' : '',
                      selected() ? 'is-selected' : '',
                    ]}
                  >
                    <button
                      type="button"
                      class="rpg-campaign__chapter-select"
                      disabled={entry.status === 'locked'}
                      aria-pressed={selected() ? 'true' : 'false'}
                      aria-label={`Ver capítulo ${entry.chapter.index + 1}: ${entry.chapter.title} · ${statusLabel(entry.status)}`}
                      onClick={() => setSelectedChapterIndex(entry.chapterIndex)}
                    >
                      <span class="rpg-campaign__phase-index">Capítulo {entry.chapter.index + 1}</span>
                      <span class="rpg-campaign__phase-title">{entry.chapter.title}</span>
                      <span class={`rpg-campaign__status-pill is-${entry.status}`}>
                        {statusLabel(entry.status)}
                      </span>
                    </button>
                    <div class="rpg-campaign__phase-meta">
                      <span>{entry.chapter.areas.length} áreas</span>
                      <span>Chefe: {entry.chapter.areas.find((area) => area.kind === 'chefe')?.title ?? '—'}</span>
                    </div>
                    <p class="rpg-campaign__phase-summary">{entry.chapter.questSummary}</p>
                  </article>
                );
              }}
            </For>
          </Show>
        </div>

        <aside class="rpg-campaign__detail" aria-live="polite" aria-label="Detalhes do capítulo selecionado">
          <Show
            when={selectedChapter()}
            fallback={
              <div class="rpg-campaign__detail-empty">
                <span class="rpg-campaign__detail-mark" aria-hidden="true">⌖</span>
                <h3>O mapa está pronto</h3>
                <p>Os detalhes das fases aparecerão aqui quando os capítulos estiverem disponíveis.</p>
              </div>
            }
          >
            {(entry) => (
              <>
                <p class="rpg-campaign__eyebrow">Fase {entry().chapter.index + 1}</p>
                <h3>{entry().chapter.questTitle}</h3>
                <p class="rpg-campaign__detail-summary">{entry().chapter.questSummary}</p>
                <span class={`rpg-campaign__status-pill is-${entry().status}`}>
                  {statusLabel(entry().status)}
                </span>

                <div class="rpg-campaign__reward">
                  <span>Recompensa listada no capítulo</span>
                  <strong>+{entry().chapter.rewardXp} XP · +{entry().chapter.rewardCrystals} cristais</strong>
                  <small>Valores informativos do catálogo; esta tela não concede XP nem cristais.</small>
                </div>

                <div class="rpg-campaign__areas">
                  <h4>Rota do capítulo</h4>
                  <ol>
                    <For each={entry().chapter.areas}>
                      {(area, areaIndex) => {
                        const isCurrentArea = () =>
                          entry().isCurrent && areaIndex() === props.rpgProgress.areaIndex;
                        return (
                          <li class={isCurrentArea() ? 'is-current' : ''}>
                            <span class="rpg-campaign__area-number">{areaIndex() + 1}</span>
                            <span class="rpg-campaign__area-copy">
                              <strong>{area.title}</strong>
                              <small>{areaKindLabel(area.kind)}</small>
                            </span>
                            <Show when={isCurrentArea()}>
                              <span class="rpg-campaign__area-current">Você está aqui</span>
                            </Show>
                          </li>
                        );
                      }}
                    </For>
                  </ol>
                </div>

                <Show when={entry().status === 'available'}>
                  <button
                    type="button"
                    class="rpg-campaign__enter"
                    onClick={() => props.onEnterChapter(entry().chapterIndex)}
                  >
                    {entry().isCurrent ? 'Retomar este capítulo' : 'Entrar neste capítulo'}
                    <span aria-hidden="true">→</span>
                  </button>
                </Show>
                <Show when={entry().status === 'completed'}>
                  <p class="rpg-campaign__detail-summary">
                    Esta missão já consta no progresso salvo. O mapa não oferece nova execução nem concede recompensas.
                  </p>
                </Show>
                <Show when={entry().status === 'locked'}>
                  <p class="rpg-campaign__locked-note">
                    Conclua as missões anteriores para liberar este capítulo. Nenhum progresso é concedido ao visualizar o mapa.
                  </p>
                </Show>
              </>
            )}
          </Show>
        </aside>
      </div>

      <div
        class="rpg-campaign__xr-overlay"
        hidden={!xrOpen()}
        aria-hidden={xrOpen() ? 'false' : 'true'}
        role="dialog"
        aria-modal="true"
        aria-labelledby="rpg-campaign-xr-title"
      >
        <canvas
          ref={(element) => { xrCanvasElement = element; }}
          class="rpg-campaign__xr-canvas"
          aria-label="Mapa 3D informativo da campanha RPG"
        />
        <div class="rpg-campaign__xr-panel">
          <div class="rpg-campaign__xr-panel-heading">
            <div>
              <p class="rpg-campaign__eyebrow">Visualização opcional</p>
              <h2 id="rpg-campaign-xr-title">Mapa RPG em XR</h2>
            </div>
            <button type="button" class="rpg-campaign__xr-close" onClick={handleCloseXr}>
              Voltar à campanha 2D
            </button>
          </div>
          <p class="rpg-campaign__xr-status" aria-live="polite">{xrStatus()}</p>
          <p class="rpg-campaign__xr-note">
            Somente capítulos, áreas e progresso já salvos são representados. Esta cena não altera XP, cristais nem desbloqueios; não solicita câmera, microfone ou rastreamento de mãos.
          </p>
          <div
            ref={(element) => { xrButtonHostElement = element; }}
            class="rpg-campaign__xr-button-host"
            aria-label="Controle da sessão WebXR"
          />
          <Show when={xrLoading()}>
            <span class="rpg-campaign__xr-loading">Preparando a cena XR…</span>
          </Show>
          <p class="rpg-campaign__xr-legend">
            Marcadores: concluído, disponível ou bloqueado. Os pontos menores indicam os tipos de área; o realce “atual” vem do progresso salvo.
          </p>
        </div>
      </div>
    </section>
  );
}
