import { For, Show, createMemo, createSignal, onSettled } from 'solid-js';
import {
  RPG_CHAPTERS,
  RPG_CLASSES,
  RPG_ENEMIES,
  createInitialRpgProgress,
  getRpgDifficultyMeta,
  resolveRpgSkillTurn,
  unlockedSkillIdsForXp,
  type RpgClassId,
  type RpgDifficulty,
  type RpgProgressSnapshot,
  type RpgSkill,
} from '../domain/rpg.ts';
import { calculateAccuracy, calculateWpm } from '../domain/typing.ts';
import {
  createHydrationSafeState,
  recordGameSessionResult,
  saveRpgProgressToState,
  syncWithBackendOrSandbox,
  type AppPersistedSandbox,
} from '../lib/store.ts';
import DailyMissionTracker from './DailyMissionTracker.tsx';
import { AppIcon, KeycapIcon } from './Icons.tsx';
import RpgCampaign from './RpgCampaign.tsx';

const CLASS_IDS: RpgClassId[] = ['guerreiro', 'mago', 'arqueiro'];
const DIFFICULTIES: RpgDifficulty[] = ['acessivel', 'aventura', 'heroico'];

function classIconName(id: RpgClassId) {
  if (id === 'guerreiro') return 'sword';
  if (id === 'mago') return 'wand';
  return 'bow';
}

export default function RpgApp() {
  const [sandbox, setSandbox] = createSignal<AppPersistedSandbox>(createHydrationSafeState());
  const [rpg, setRpg] = createSignal<RpgProgressSnapshot>(createInitialRpgProgress());
  const [activeScreen, setActiveScreen] = createSignal<'campaign' | 'adventure'>('campaign');

  const [questAccepted, setQuestAccepted] = createSignal<boolean>(false);
  const [playerHp, setPlayerHp] = createSignal<number>(135);
  const [maxPlayerHp, setMaxPlayerHp] = createSignal<number>(135);
  const [enemyHp, setEnemyHp] = createSignal<number>(0);
  const [maxEnemyHp, setMaxEnemyHp] = createSignal<number>(0);
  const [enemyTurnCount, setEnemyTurnCount] = createSignal<number>(0);
  const [combatEnded, setCombatEnded] = createSignal<'idle' | 'victory' | 'defeat'>('idle');

  const [activeSkill, setActiveSkill] = createSignal<RpgSkill | null>(null);
  const [activePrompt, setActivePrompt] = createSignal<string>('');
  const [typedInput, setTypedInput] = createSignal<string>('');
  const [promptErrors, setPromptErrors] = createSignal<number>(0);
  const [promptTotalKeys, setPromptTotalKeys] = createSignal<number>(0);
  const [promptStartMs, setPromptStartMs] = createSignal<number | null>(null);

  const [combatLog, setCombatLog] = createSignal<string[]>([
    'Escolha sua classe e dificuldade, aceite a missão do capítulo e avance pela clareira.',
  ]);

  let promptInputEl: HTMLInputElement | undefined;

  const currentClass = createMemo(() => RPG_CLASSES[rpg().selectedClass]);
  const currentChapter = createMemo(() => RPG_CHAPTERS[rpg().chapterIndex] ?? RPG_CHAPTERS[0]);
  const currentArea = createMemo(
    () => currentChapter().areas[rpg().areaIndex] ?? currentChapter().areas[0]
  );
  const currentEnemy = createMemo(() => {
    const eId = currentArea().enemyId;
    return eId ? RPG_ENEMIES[eId] ?? null : null;
  });

  const loadoutLocked = () =>
    questAccepted() && (currentArea().kind === 'combate' || currentArea().kind === 'chefe');

  const unlockedSkillSet = createMemo(
    () => new Set(unlockedSkillIdsForXp(rpg().selectedClass, rpg().xpTotal))
  );

  const isEnemyCharging = createMemo(() => {
    const enemy = currentEnemy();
    if (!enemy) return false;
    return enemyTurnCount() % 2 === 1;
  });

  const liveStats = createMemo(() => {
    const start = promptStartMs();
    const typed = typedInput();
    const elapsed = start ? Math.max(400, Date.now() - start) : 1000;
    const wpm = calculateWpm(typed.length, elapsed);
    const total = Math.max(1, promptTotalKeys());
    const correct = Math.max(0, total - promptErrors());
    const accuracy = promptTotalKeys() === 0 ? 100 : calculateAccuracy(correct, total);
    return { wpm, accuracy, errors: promptErrors() };
  });

  function pushLog(msg: string) {
    setCombatLog((prev) => [msg, ...prev].slice(0, 6));
  }

  function syncPlayerMaxHp(classId: RpgClassId, diff: RpgDifficulty, refill = true) {
    const scale = getRpgDifficultyMeta(diff);
    const total = Math.max(70, RPG_CLASSES[classId].baseHp + scale.playerHpBonus);
    const currentHp = playerHp();
    setMaxPlayerHp(total);
    setPlayerHp(refill ? total : Math.min(currentHp, total));
  }

  onSettled(() => {
    let active = true;
    void syncWithBackendOrSandbox().then((res) => {
      if (!active) return;
      setSandbox(res.state);
      setRpg(res.state.rpgProgress);
      syncPlayerMaxHp(res.state.rpgProgress.selectedClass, res.state.rpgProgress.difficulty);
    });
    return () => {
      active = false;
    };
  });

  function selectClass(classId: RpgClassId) {
    if (loadoutLocked()) return;
    const updated: RpgProgressSnapshot = {
      ...rpg(),
      selectedClass: classId,
      unlockedSkills: unlockedSkillIdsForXp(classId, rpg().xpTotal),
    };
    setRpg(updated);
    syncPlayerMaxHp(classId, updated.difficulty, false);
    const saved = saveRpgProgressToState(sandbox(), updated);
    setSandbox(saved.next);
    pushLog(`Classe alterada para ${RPG_CLASSES[classId].name} (${RPG_CLASSES[classId].archetypeLabel}).`);
  }

  function selectDifficulty(diff: RpgDifficulty) {
    if (loadoutLocked()) return;
    const updated: RpgProgressSnapshot = { ...rpg(), difficulty: diff };
    setRpg(updated);
    syncPlayerMaxHp(updated.selectedClass, diff, false);
    const saved = saveRpgProgressToState(sandbox(), updated);
    setSandbox(saved.next);
    pushLog(`Dificuldade ajustada para ${getRpgDifficultyMeta(diff).label}.`);
  }

  function selectChapter(chapterIndex: number) {
    const chapter = RPG_CHAPTERS[chapterIndex];
    if (!chapter) return;

    const chapterCompleted = rpg().completedQuests.includes(chapter.questId);
    const prerequisitesCompleted = RPG_CHAPTERS.slice(0, chapterIndex).every((previous) =>
      rpg().completedQuests.includes(previous.questId)
    );
    if (chapterCompleted || !prerequisitesCompleted) return;

    const updated: RpgProgressSnapshot = { ...rpg(), chapterIndex, areaIndex: 0 };
    setRpg(updated);
    setQuestAccepted(false);
    setCombatEnded('idle');
    setActiveSkill(null);
    setTypedInput('');
    const saved = saveRpgProgressToState(sandbox(), updated);
    setSandbox(saved.next);
    setActiveScreen('adventure');
    pushLog(`Capítulo selecionado: ${chapter.title}.`);
  }

  function startAreaEncounter(areaIndex: number, chIndex = rpg().chapterIndex) {
    const chapter = RPG_CHAPTERS[chIndex] ?? RPG_CHAPTERS[0];
    const area = chapter.areas[areaIndex] ?? chapter.areas[0];
    setActiveSkill(null);
    setTypedInput('');
    setCombatEnded('idle');
    setEnemyTurnCount(0);

    if (area.enemyId && RPG_ENEMIES[area.enemyId]) {
      const template = RPG_ENEMIES[area.enemyId];
      const scale = getRpgDifficultyMeta(rpg().difficulty);
      const scaledHp = Math.round(template.maxHp * scale.enemyHpMult);
      setMaxEnemyHp(scaledHp);
      setEnemyHp(scaledHp);
      pushLog(`Encontro iniciado em ${area.title}: ${template.name} (${scaledHp} HP).`);
    } else {
      setMaxEnemyHp(0);
      setEnemyHp(0);
    }
  }

  function handleAcceptQuest() {
    setQuestAccepted(true);
    syncPlayerMaxHp(rpg().selectedClass, rpg().difficulty);
    const updated: RpgProgressSnapshot = { ...rpg(), areaIndex: 1 };
    setRpg(updated);
    startAreaEncounter(1);
    const saved = saveRpgProgressToState(sandbox(), updated);
    setSandbox(saved.next);
    pushLog(`Missão aceita: ${currentChapter().questTitle}.`);
  }

  function handleExploreRest() {
    const healed = Math.min(maxPlayerHp(), playerHp() + 20);
    setPlayerHp(healed);
    const nextIdx = Math.min(currentChapter().areas.length - 1, rpg().areaIndex + 1);
    const updated: RpgProgressSnapshot = { ...rpg(), areaIndex: nextIdx };
    setRpg(updated);
    startAreaEncounter(nextIdx);
    const saved = saveRpgProgressToState(sandbox(), updated);
    setSandbox(saved.next);
    pushLog(`Área explorada! HP restaurado para ${healed}/${maxPlayerHp()}.`);
  }

  function beginSkillTyping(skill: RpgSkill) {
    if (!unlockedSkillSet().has(skill.id) || combatEnded() !== 'idle') return;
    const prompt = skill.prompts[enemyTurnCount() % skill.prompts.length];
    setActiveSkill(skill);
    setActivePrompt(prompt);
    setTypedInput('');
    setPromptErrors(0);
    setPromptTotalKeys(0);
    setPromptStartMs(null);
    window.setTimeout(() => promptInputEl?.focus(), 20);
  }

  function handleTypingChange(value: string) {
    const target = activePrompt();
    if (!target || !activeSkill()) return;

    if (promptStartMs() === null && value.length > 0) {
      setPromptStartMs(Date.now());
    }

    const prevLen = typedInput().length;
    if (value.length > prevLen) {
      const added = value[value.length - 1];
      const expected = target[value.length - 1];
      setPromptTotalKeys((k) => k + 1);
      if (added !== expected) {
        setPromptErrors((er) => er + 1);
      }
    }

    setTypedInput(value);

    if (value.length >= target.length) {
      executeSkillResolution(value);
    }
  }

  function executeSkillResolution(finalValue = typedInput()) {
    const skill = activeSkill();
    const enemy = currentEnemy();
    if (!skill || !enemy) return;

    const target = activePrompt();
    const elapsed = promptStartMs() ? Math.max(500, Date.now() - promptStartMs()!) : 2000;
    const wpm = calculateWpm(target.length, elapsed);

    let charDiffErrors = 0;
    for (let i = 0; i < target.length; i++) {
      if (finalValue[i] !== target[i]) charDiffErrors++;
    }
    const effectiveErrors = Math.max(promptErrors(), charDiffErrors);
    const totalAttempts = Math.max(target.length, promptTotalKeys(), 1);
    const accuracy = Math.max(0, Math.min(100, Math.round(((totalAttempts - effectiveErrors) / totalAttempts) * 100)));

    const charging = isEnemyCharging();
    const res = resolveRpgSkillTurn({
      skill,
      accuracy,
      wpm,
      enemyCharging: charging,
    });

    const nextEnemyHp = Math.max(0, enemyHp() - res.damageDealt);
    setEnemyHp(nextEnemyHp);
    setActiveSkill(null);
    setTypedInput('');

    pushLog(res.summary);

    if (nextEnemyHp <= 0) {
      handleEncounterVictory(enemy.isBoss, wpm, accuracy, effectiveErrors);
      return;
    }

    // Enemy turn resolution
    const scale = getRpgDifficultyMeta(rpg().difficulty);
    let rawEnemyDmg = Math.round(enemy.baseAttack * scale.enemyDmgMult);
    if (charging && !res.brokeCharge) {
      rawEnemyDmg = Math.round(rawEnemyDmg * enemy.chargedMultiplier);
    }
    const mitigatedDmg = Math.max(1, Math.round(rawEnemyDmg * (1 - res.guardMitigation)));
    const nextPlayerHp = Math.max(0, playerHp() - mitigatedDmg);
    setPlayerHp(nextPlayerHp);

    if (res.brokeCharge) {
      pushLog(`Postura quebrada! O ataque carregado de ${enemy.name} foi cancelado!`);
      setEnemyTurnCount(0);
    } else {
      pushLog(
        `${enemy.name} atacou causando ${mitigatedDmg} de dano` +
          (res.guardMitigation > 0 ? ` (defesa absorveu ${Math.round(res.guardMitigation * 100)}%).` : '.')
      );
      setEnemyTurnCount((c) => c + 1);
    }

    if (nextPlayerHp <= 0) {
      setCombatEnded('defeat');
      const recorded = recordGameSessionResult(sandbox(), {
        gameKey: 'rpg',
        stageOrChapterId: currentChapter().id,
        difficulty: rpg().difficulty,
        outcome: 'gameover',
        score: rpg().xpTotal,
        wpm,
        accuracy,
        errors: effectiveErrors,
        rewardXp: 0,
        rewardCrystals: 0,
      });
      setSandbox(recorded.next);
    }
  }

  function handleEncounterVictory(isBoss: boolean, wpm: number, accuracy: number, errors: number) {
    setCombatEnded('victory');
    const chapter = currentChapter();
    const area = currentArea();
    const encounterXp = isBoss ? chapter.rewardXp : 35;
    const encounterCrystals = isBoss ? chapter.rewardCrystals : 6;
    const nextXpTotal = rpg().xpTotal + encounterXp;
    const nextUnlocked = unlockedSkillIdsForXp(rpg().selectedClass, nextXpTotal);

    const updatedQuests =
      isBoss && !rpg().completedQuests.includes(chapter.questId)
        ? [...rpg().completedQuests, chapter.questId]
        : rpg().completedQuests;

    const updatedBosses =
      isBoss && area.enemyId && !rpg().defeatedBosses.includes(area.enemyId)
        ? [...rpg().defeatedBosses, area.enemyId]
        : rpg().defeatedBosses;

    const updatedRpg: RpgProgressSnapshot = {
      ...rpg(),
      xpTotal: nextXpTotal,
      unlockedSkills: nextUnlocked,
      completedQuests: updatedQuests,
      defeatedBosses: updatedBosses,
      bestWpm: Math.max(rpg().bestWpm, wpm),
      bestAccuracy: Math.max(rpg().bestAccuracy, accuracy),
    };
    setRpg(updatedRpg);

    const saved = saveRpgProgressToState(sandbox(), updatedRpg, {
      xp: encounterXp,
      crystals: encounterCrystals,
      wpm,
      accuracy,
    });
    const sessionLogged = recordGameSessionResult(saved.next, {
      gameKey: 'rpg',
      stageOrChapterId: chapter.id,
      difficulty: rpg().difficulty,
      outcome: 'victory',
      score: nextXpTotal,
      wpm,
      accuracy,
      errors,
      rewardXp: 0,
      rewardCrystals: 0,
    });
    setSandbox(sessionLogged.next);
    pushLog(`Vitória em ${area.title}! +${encounterXp} XP e +${encounterCrystals} Cristais validados.`);
  }

  function advanceAfterVictory() {
    const chapter = currentChapter();
    if (rpg().areaIndex + 1 < chapter.areas.length) {
      const nextArea = rpg().areaIndex + 1;
      const updated = { ...rpg(), areaIndex: nextArea };
      setRpg(updated);
      startAreaEncounter(nextArea);
      const saved = saveRpgProgressToState(sandbox(), updated);
      setSandbox(saved.next);
      return;
    }

    // Continue only when another chapter exists; never wrap the campaign to its beginning.
    const nextChapter = rpg().chapterIndex + 1;
    if (nextChapter >= RPG_CHAPTERS.length) {
      setActiveScreen('campaign');
      pushLog('Você chegou ao último capítulo disponível. Seu progresso foi mantido.');
      return;
    }

    setQuestAccepted(false);
    syncPlayerMaxHp(rpg().selectedClass, rpg().difficulty);
    const updated = { ...rpg(), chapterIndex: nextChapter, areaIndex: 0 };
    setRpg(updated);
    setCombatEnded('idle');
    const saved = saveRpgProgressToState(sandbox(), updated);
    setSandbox(saved.next);
    pushLog(`Novo capítulo disponível: ${RPG_CHAPTERS[nextChapter].title}.`);
  }

  function retryEncounter() {
    syncPlayerMaxHp(rpg().selectedClass, rpg().difficulty);
    startAreaEncounter(rpg().areaIndex);
  }

  return (
    <div class="space-y-6">
      <DailyMissionTracker
        isPlaying={() => activeScreen() === 'adventure' && questAccepted() && combatEnded() === 'idle'}
      />
      <nav class="rpg-screen-nav" aria-label="Telas do RPG">
        <button
          type="button"
          aria-pressed={activeScreen() === 'campaign' ? 'true' : 'false'}
          onClick={() => setActiveScreen('campaign')}
        >
          Campanha
        </button>
        <button
          type="button"
          aria-pressed={activeScreen() === 'adventure' ? 'true' : 'false'}
          onClick={() => setActiveScreen('adventure')}
        >
          Aventura e combate
        </button>
      </nav>

      <div hidden={activeScreen() !== 'campaign'}>
        <RpgCampaign
          rpgProgress={rpg()}
          onContinueAdventure={() => setActiveScreen('adventure')}
          onEnterChapter={selectChapter}
        />
      </div>

      <Show when={activeScreen() === 'adventure'}>
        <>
      <div class="botanical-card rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div class="flex flex-wrap items-center gap-6 tabular-nums">
          <div class="flex items-center gap-2.5">
            <KeycapIcon name={classIconName(rpg().selectedClass)} size="sm" />
            <div>
              <div class="text-xs text-[#28533b]">Classe Ativa</div>
              <div class="text-base font-bold text-[#112d1e]">{currentClass().name}</div>
            </div>
          </div>

          <div class="flex items-center gap-2.5">
            <KeycapIcon name="compass" size="sm" />
            <div>
              <div class="text-xs text-[#28533b]">Capítulo · Área</div>
              <div class="text-base font-bold text-[#112d1e]">
                Cap. {currentChapter().index + 1}/{RPG_CHAPTERS.length} · Área {rpg().areaIndex + 1}/{currentChapter().areas.length}
              </div>
            </div>
          </div>

          <div class="flex items-center gap-2.5">
            <KeycapIcon name="trophy" size="sm" />
            <div>
              <div class="text-xs text-[#28533b]">XP RPG · Missões</div>
              <div class="text-base font-bold text-[#112d1e]">
                {rpg().xpTotal} XP · {rpg().completedQuests.length}/{RPG_CHAPTERS.length}
              </div>
            </div>
          </div>

          <div class="flex items-center gap-2.5">
            <KeycapIcon name="gauge" size="sm" />
            <div>
              <div class="text-xs text-[#28533b]">Melhor Precisão · WPM</div>
              <div class="text-base font-bold text-[#112d1e]">
                {rpg().bestAccuracy}% · {rpg().bestWpm} WPM
              </div>
            </div>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <For each={DIFFICULTIES}>
            {(diff) => (
              <button
                type="button"
                disabled={loadoutLocked()}
                title={loadoutLocked() ? 'Ajuste classe e dificuldade em uma área segura, fora do encontro.' : undefined}
                onClick={() => selectDifficulty(diff)}
                class={[
                  'px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50',
                  rpg().difficulty === diff
                    ? 'bg-[#1c6b3f] text-white border-[#145130]'
                    : 'bg-white text-[#1e4d33] border-[#a7d6b5] hover:bg-[#e2f3e6]',
                ]}
              >
                {getRpgDifficultyMeta(diff).label}
              </button>
            )}
          </For>
        </div>
      </div>

      {/* Class Selection Deck */}
      <section aria-label="Seleção de Classe RPG" class="grid grid-cols-1 md:grid-cols-3 gap-4">
        <For each={CLASS_IDS}>
          {(cid) => {
            const spec = RPG_CLASSES[cid];
            const selected = () => rpg().selectedClass === cid;
            return (
              <button
                type="button"
                disabled={loadoutLocked()}
                title={loadoutLocked() ? 'Ajuste classe e dificuldade em uma área segura, fora do encontro.' : undefined}
                onClick={() => selectClass(cid)}
                aria-pressed={selected() ? 'true' : 'false'}
                class={[
                  'text-left p-4 rounded-xl border transition-all disabled:cursor-not-allowed disabled:opacity-50',
                  selected()
                    ? 'bg-[#165432] text-white border-[#104226] shadow-[0_3px_0_#0d331d]'
                    : 'bg-[#fcfffd] text-[#112d1e] border-[#a7d6b5] hover:border-[#6ab985] shadow-[0_3px_0_#b8e0c4]',
                ]}
              >
                <div class="flex items-center justify-between gap-2">
                  <span class="inline-flex items-center gap-2 font-bold text-base">
                    <KeycapIcon name={classIconName(cid)} size="sm" />
                    {spec.name}
                  </span>
                  <span class={['text-xs font-semibold', selected() ? 'text-emerald-200' : 'text-[#28533b]']}>
                    {spec.baseHp} HP
                  </span>
                </div>
                <div class={['text-xs mt-1.5', selected() ? 'text-emerald-100' : 'text-[#1c6b3f] font-semibold']}>
                  {spec.archetypeLabel}
                </div>
                <p class={['text-xs mt-2 leading-relaxed', selected() ? 'text-emerald-50/90' : 'text-[#28533b]']}>
                  {spec.description}
                </p>
              </button>
            );
          }}
        </For>
      </section>

      {/* Main Adventure & Combat Stage */}
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div class="lg:col-span-2 botanical-card rounded-xl p-6 space-y-5">
          <div class="flex flex-wrap items-start justify-between gap-4 border-b border-[#dcf0e1] pb-4">
            <div>
              <div class="text-xs font-bold text-[#1c6b3f] uppercase tracking-wide">
                {currentChapter().title}
              </div>
              <h2 class="text-xl font-bold text-[#112d1e] mt-1">{currentArea().title}</h2>
              <p class="text-sm text-[#28533b] mt-1">{currentArea().description}</p>
            </div>
            <div class="text-right tabular-nums">
              <div class="text-xs text-[#28533b]">Recompensa do Capítulo</div>
              <div class="text-sm font-bold text-[#112d1e]">
                +{currentChapter().rewardXp} XP · +{currentChapter().rewardCrystals} Cristais
              </div>
            </div>
          </div>

          <Show when={!questAccepted() || currentArea().kind === 'missao'}>
            <div class="bg-[#f1faf3] border border-[#a7d6b5] rounded-xl p-5 space-y-3">
              <div class="flex items-center gap-2 text-sm font-bold text-[#112d1e]">
                <AppIcon name="scroll" class="w-4 h-4 text-[#1c6b3f]" />
                Missão: {currentChapter().questTitle}
              </div>
              <p class="text-sm text-[#28533b]">{currentChapter().questSummary}</p>
              <button
                type="button"
                data-start="true"
                onClick={handleAcceptQuest}
                class="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#1c6b3f] hover:bg-[#145330] text-white text-sm font-semibold transition-colors shadow-[0_2px_0_#104226]"
              >
                <AppIcon name="compass" class="w-4 h-4" />
                Aceitar Missão e Explorar
              </button>
            </div>
          </Show>

          <Show when={questAccepted() && currentArea().kind === 'exploracao'}>
            <div class="bg-[#f1faf3] border border-[#a7d6b5] rounded-xl p-5 space-y-3">
              <div class="flex items-center gap-2 text-sm font-bold text-[#112d1e]">
                <AppIcon name="compass" class="w-4 h-4 text-[#1c6b3f]" />
                Exploração Segura
              </div>
              <p class="text-sm text-[#28533b]">
                Você encontrou suprimentos naturais na trilha. Avance para o próximo encontro recuperando até +20 HP.
              </p>
              <button
                type="button"
                onClick={handleExploreRest}
                class="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#1c6b3f] hover:bg-[#145330] text-white text-sm font-semibold transition-colors shadow-[0_2px_0_#104226]"
              >
                <AppIcon name="heart" class="w-4 h-4" />
                Recuperar +20 HP e Avançar
              </button>
            </div>
          </Show>

          <Show when={questAccepted() && (currentArea().kind === 'combate' || currentArea().kind === 'chefe') ? currentEnemy() : null}>
            {(enemy) => (
              <div class="space-y-5">
                {/* Combatants HP + Telegraph Banner */}
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div class="p-4 rounded-xl bg-[#f1faf3] border border-[#a7d6b5] space-y-2">
                    <div class="flex items-center justify-between text-sm font-bold text-[#112d1e]">
                      <span class="inline-flex items-center gap-1.5">
                        <AppIcon name={classIconName(rpg().selectedClass)} class="w-4 h-4 text-[#1c6b3f]" />
                        {currentClass().name}
                      </span>
                      <span class="tabular-nums">
                        {playerHp()} / {maxPlayerHp()} HP
                      </span>
                    </div>
                    <div class="h-2.5 bg-[#d4eedb] rounded-full overflow-hidden">
                      <div
                        class="h-full bg-[#1c6b3f] transition-all"
                        style={{ width: `${Math.max(0, Math.round((playerHp() / maxPlayerHp()) * 100))}%` }}
                      />
                    </div>
                  </div>

                  <div class="p-4 rounded-xl bg-[#132f1f] text-white border border-[#1d4c31] space-y-2">
                    <div class="flex items-center justify-between text-sm font-bold">
                      <span>{enemy().name}</span>
                      <span class="tabular-nums text-rose-300">
                        {enemyHp()} / {maxEnemyHp()} HP
                      </span>
                    </div>
                    <div class="h-2.5 bg-[#0c1f14] rounded-full overflow-hidden">
                      <div
                        class="h-full bg-rose-500 transition-all"
                        style={{ width: `${maxEnemyHp() > 0 ? Math.max(0, Math.round((enemyHp() / maxEnemyHp()) * 100)) : 0}%` }}
                      />
                    </div>
                    <div
                      class={[
                        'text-xs pt-1',
                        isEnemyCharging() ? 'text-amber-300 font-semibold' : 'text-emerald-100/80',
                      ]}
                    >
                      Próximo padrão: {enemy().telegraphPattern[isEnemyCharging() ? 1 : 0]}
                    </div>
                  </div>
                </div>

                {/* Skill Buttons */}
                <Show when={combatEnded() === 'idle'}>
                  <div class="space-y-3">
                    <div class="text-xs font-semibold text-[#28533b]">
                      Escolha uma habilidade para abrir o turno de digitação (precisão define o resultado; WPM dá bônus limitado de até +20%):
                    </div>
                    <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <For each={currentClass().skills}>
                        {(skill) => {
                          const unlocked = () => unlockedSkillSet().has(skill.id);
                          const isSelected = () => activeSkill()?.id === skill.id;
                          return (
                            <button
                              type="button"
                              disabled={!unlocked()}
                              onClick={() => beginSkillTyping(skill)}
                              class={[
                                'p-3.5 rounded-xl border text-left transition-colors',
                                !unlocked()
                                  ? 'bg-[#eff7f1] text-[#6d947b] border-[#d3e8d9] cursor-not-allowed'
                                  : isSelected()
                                    ? 'bg-[#1c6b3f] text-white border-[#145130] shadow-[0_2px_0_#104226]'
                                    : 'bg-[#fcfffd] text-[#112d1e] border-[#a7d6b5] hover:border-[#4fa472]',
                              ]}
                            >
                              <div class="flex items-center justify-between gap-1 text-xs font-bold">
                                <span>{skill.name}</span>
                                <span>{unlocked() ? `${skill.basePower} pod.` : `${skill.unlockXp} XP`}</span>
                              </div>
                              <p class={['text-xs mt-1 leading-snug', isSelected() ? 'text-emerald-100' : 'text-[#28533b]']}>
                                {skill.description}
                              </p>
                            </button>
                          );
                        }}
                      </For>
                    </div>
                  </div>
                </Show>

                {/* Active Typing Turn Prompt */}
                <Show when={combatEnded() === 'idle' ? activeSkill() : null}>
                  {(skill) => (
                    <div class="bg-[#0e2418] text-white rounded-xl p-5 space-y-3 border border-[#1e4d33]">
                      <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span class="font-semibold text-emerald-300">
                          Executando: {skill().name}
                        </span>
                        <span class="tabular-nums text-emerald-100/80">
                          Precisão: {liveStats().accuracy}% · Erros: {liveStats().errors} · Ritmo: {liveStats().wpm} WPM
                        </span>
                      </div>

                      <div class="font-mono text-base sm:text-lg tracking-wide bg-[#133221] border border-[#2a6242] rounded-lg px-4 py-3">
                        <For each={activePrompt().split('')}>
                          {(ch, idx) => {
                            const typedChar = () => typedInput()[idx()];
                            return (
                              <span
                                class={[
                                  typedChar() === undefined
                                    ? 'text-emerald-100/85'
                                    : typedChar() === ch
                                      ? 'text-emerald-400'
                                      : 'text-rose-400 underline',
                                ]}
                              >
                                {ch}
                              </span>
                            );
                          }}
                        </For>
                      </div>

                      <div class="flex flex-wrap items-center gap-3">
                        <input
                          ref={(el) => {
                            promptInputEl = el;
                          }}
                          type="text"
                          value={typedInput()}
                          onInput={(e) => handleTypingChange(e.currentTarget.value)}
                          placeholder="Digite o trecho acima exatamente..."
                          aria-label="Campo de digitação do turno de combate"
                          class="flex-1 min-w-56 px-3.5 py-2.5 rounded-lg bg-white text-[#112d1e] font-mono text-sm border border-[#a7d6b5] focus:outline-none focus:ring-2 focus:ring-[#32935c]"
                        />
                        <button
                          type="button"
                          onClick={() => executeSkillResolution()}
                          class="px-4 py-2.5 rounded-lg bg-[#32935c] hover:bg-[#277a4b] text-white text-xs font-bold whitespace-nowrap"
                        >
                          Confirmar Turno
                        </button>
                      </div>
                    </div>
                  )}
                </Show>

                {/* End of Encounter Resolution */}
                <Show when={combatEnded() === 'victory'}>
                  <div class="bg-[#f1faf3] border border-[#8fd0a5] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <div class="flex items-center gap-2 font-bold text-[#112d1e]">
                        <AppIcon name="trophy" class="w-4 h-4 text-[#1c6b3f]" />
                        Inimigo Derrotado!
                      </div>
                      <p class="text-xs text-[#28533b] mt-1">
                        XP validado aplicado ao progresso. Habilidades novas são desbloqueadas deterministicamente ao atingir 60 XP.
                      </p>
                    </div>
                    <Show when={rpg().chapterIndex + 1 < RPG_CHAPTERS.length}>
                      <button
                        type="button"
                        onClick={advanceAfterVictory}
                        class="px-5 py-2.5 rounded-lg bg-[#1c6b3f] hover:bg-[#145330] text-white text-sm font-semibold whitespace-nowrap"
                      >
                        Avançar na Aventura
                      </button>
                    </Show>
                    <Show when={rpg().chapterIndex + 1 >= RPG_CHAPTERS.length}>
                      <div class="flex flex-wrap items-center gap-3">
                        <p class="text-xs text-[#28533b]">Você chegou ao último capítulo disponível.</p>
                        <button
                          type="button"
                          onClick={() => setActiveScreen('campaign')}
                          class="px-5 py-2.5 rounded-lg border border-[#7db98b] bg-white text-[#1c6b3f] text-sm font-semibold whitespace-nowrap hover:bg-[#f1faf3]"
                        >
                          Ver mapa da campanha
                        </button>
                      </div>
                    </Show>
                  </div>
                </Show>

                <Show when={combatEnded() === 'defeat'}>
                  <div class="bg-rose-50 border border-rose-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <div class="font-bold text-rose-950">Você foi derrotado neste encontro</div>
                      <p class="text-xs text-rose-900 mt-1">
                        Observe o aviso do golpe carregado inimigo e use Defesa ou Quebra-Carga para reduzir o impacto.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={retryEncounter}
                      class="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-sm font-semibold whitespace-nowrap"
                    >
                      <AppIcon name="restart" class="w-4 h-4" />
                      Tentar Novamente
                    </button>
                  </div>
                </Show>
              </div>
            )}
          </Show>
        </div>

        {/* Chronicles & Deterministic Progression Panel */}
        <aside class="botanical-card rounded-xl p-5 space-y-5">
          <div>
            <h3 class="text-sm font-bold text-[#112d1e] flex items-center gap-2">
              <AppIcon name="scroll" class="w-4 h-4 text-[#1c6b3f]" />
              Crônica de Combate
            </h3>
            <ul class="mt-3 space-y-2 text-xs text-[#28533b]" aria-live="polite">
              <For each={combatLog()}>
                {(line, i) => (
                  <li class={['p-2.5 rounded-lg border', i() === 0 ? 'bg-[#f1faf3] border-[#a7d6b5] text-[#112d1e] font-medium' : 'bg-[#fcfffd] border-[#e1f1e6]']}>
                    {line}
                  </li>
                )}
              </For>
            </ul>
          </div>

          <div class="border-t border-[#dcf0e1] pt-4 space-y-2">
            <h3 class="text-sm font-bold text-[#112d1e]">Habilidades da Classe</h3>
            <For each={currentClass().skills}>
              {(skill) => {
                const unlocked = () => unlockedSkillSet().has(skill.id);
                return (
                  <div class="flex items-center justify-between gap-2 text-xs py-1">
                    <span class={unlocked() ? 'text-[#112d1e] font-medium' : 'text-[#6d947b]'}>
                      {skill.name}
                    </span>
                    <span class={unlocked() ? 'text-[#1c6b3f] font-semibold' : 'text-[#6d947b]'}>
                      {unlocked() ? 'Desbloqueada' : `Desbloqueia com ${skill.unlockXp} XP`}
                    </span>
                  </div>
                );
              }}
            </For>
          </div>

          <div class="border-t border-[#dcf0e1] pt-4 text-xs text-[#28533b] space-y-1">
            <p>Aventura solo offline/sincronizada, sem chat, sem multiplayer e sem loot boxes.</p>
            <p>Nenhum texto digitado é salvo; apenas XP, melhor WPM e melhor precisão são persistidos.</p>
          </div>
        </aside>
      </div>
        </>
      </Show>
    </div>
  );
}
