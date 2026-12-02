import { For, Show, createMemo, createSignal, onCleanup } from 'solid-js';
import {
  RPG_CHAPTERS,
  type RpgProgressSnapshot,
} from '../domain/rpg.ts';
import type { CampaignMapEntry, CampaignMapFocus, RpgXrViewer } from '../lib/rpg-xr-viewer.ts';
import './rpg-campaign.css';

interface Props {
  rpgProgress: RpgProgressSnapshot;
  onContinueAdventure: () => void;
  onEnterChapter: (chapterIndex: number) => void;
}

type CampaignChapter = CampaignMapEntry;
type ChapterStatus = CampaignChapter['status'];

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

export default function RpgCampaign(props: Props) {
  const [selectedChapterIndex, setSelectedChapterIndex] = createSignal<number | null>(null);
  const [xrOpen, setXrOpen] = createSignal(false);
  const [xrLoading, setXrLoading] = createSignal(false);
  const [xrSupportsImmersive, setXrSupportsImmersive] = createSignal(false);
  const [xrSessionActive, setXrSessionActive] = createSignal(false);
  const [xrStatus, setXrStatus] = createSignal('Esta visualização é opcional e não altera o progresso do RPG.');

  let xrCanvasElement: HTMLCanvasElement | undefined;
  let xrViewer: RpgXrViewer | null = null;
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

  function getXrFocus(): CampaignMapFocus {
    return {
      currentChapterIndex: props.rpgProgress.chapterIndex,
      currentAreaIndex: props.rpgProgress.areaIndex,
    };
  }

  function setXrErrorStatus(error: unknown) {
    const name = error instanceof Error ? error.name : '';
    if (name === 'NotAllowedError') {
      setXrStatus('O navegador/dispositivo negou a permissão para iniciar a sessão WebXR. A campanha 2D continua disponível.');
    } else if (name === 'SecurityError') {
      setXrStatus('O navegador bloqueou WebXR por segurança ou pela origem da página. A campanha 2D continua disponível.');
    } else if (name === 'NotSupportedError') {
      setXrStatus('O navegador/dispositivo não suporta a sessão WebXR solicitada. A visualização 3D continua disponível.');
    } else {
      setXrStatus('A sessão XR não pôde iniciar. A campanha 2D continua disponível.');
    }
  }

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

    if (xrViewer) {
      xrViewer.updateMap(chapters(), getXrFocus());
      setXrStatus(
        xrViewer.supportsImmersiveVr
          ? 'Visualização pronta. Entre em XR pelo botão abaixo.'
          : 'Visualização 3D pronta. XR imersivo não está disponível neste navegador ou contexto.',
      );
      return;
    }

    if (!xrCanvasElement) {
      setXrStatus('Não foi possível preparar a tela XR. A campanha 2D continua disponível.');
      return;
    }

    setXrLoading(true);
    setXrStatus('Carregando a visualização XR…');

    const task = (async () => {
      try {
        const { createRpgXrViewer } = await import('../lib/rpg-xr-viewer.ts');
        if (xrDisposed || !xrOpen()) return;
        xrViewer = await createRpgXrViewer({
          canvas: xrCanvasElement,
          entries: chapters(),
          focus: getXrFocus(),
          onSessionChange(active) {
            if (xrDisposed) return;
            setXrSessionActive(active);
            setXrStatus(
              active
                ? 'Sessão XR ativa. Use “Sair do XR” ou feche a visualização para voltar à campanha 2D.'
                : 'Sessão XR encerrada. Você pode entrar novamente ou voltar à campanha 2D.',
            );
          },
        });
        if (xrDisposed || !xrOpen()) {
          xrViewer.dispose();
          xrViewer = null;
          return;
        }
        setXrSupportsImmersive(xrViewer.supportsImmersiveVr);
        setXrStatus(
          xrViewer.supportsImmersiveVr
            ? 'Visualização 3D pronta. Use o botão abaixo para iniciar a sessão XR.'
            : 'Visualização 3D pronta. XR imersivo não está disponível neste navegador ou contexto.',
        );
      } catch (error) {
        xrInitializationFailed = true;
        if (!xrDisposed) setXrStatus('Não foi possível iniciar a visualização XR. O jogo e o progresso 2D permanecem intactos.');
        setXrErrorStatus(error);
        xrViewer?.dispose();
        xrViewer = null;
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

  function handleToggleXrSession() {
    if (!xrViewer) return;
    if (xrSessionActive()) {
      void xrViewer.exitSession().catch(setXrErrorStatus);
      return;
    }
    if (!xrViewer.supportsImmersiveVr) {
      setXrStatus('XR imersivo não está disponível neste navegador ou contexto. A visualização 3D continua disponível.');
      return;
    }
    void xrViewer.enterSession().catch(setXrErrorStatus);
  }

  async function handleCloseXr() {
    try {
      await xrViewer?.exitSession();
    } catch {
      if (xrSessionActive()) {
        setXrStatus('A sessão XR ainda está ativa. Use o botão “Sair do XR” antes de fechar a visualização.');
        return;
      }
    }
    xrViewer?.dispose();
    xrViewer = null;
    setXrSupportsImmersive(false);
    setXrSessionActive(false);
    setXrOpen(false);
    setXrStatus('Visualização fechada. A campanha 2D continua disponível e inalterada.');
  }

  onCleanup(() => {
    xrDisposed = true;
    xrViewer?.dispose();
    xrViewer = null;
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
          <button
            type="button"
            class="rpg-campaign__xr-session"
            onClick={handleToggleXrSession}
            disabled={xrLoading() || !xrSupportsImmersive()}
          >
            {xrSessionActive() ? 'Sair do XR' : 'Entrar em XR'}
          </button>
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
