import test from 'node:test';
import assert from 'node:assert/strict';
import { JOURNEY_CONTENT_VERSION, JOURNEY_LEVELS, getJourneyTracks } from './journey.ts';
import {
  buildReplayTimeline,
  calculateAccuracy,
  calculateWpm,
  evaluateTypingProgress,
  generateRandomLines,
} from './typing.ts';
import {
  ENERGY_CAP,
  MANUAL_BOOST_DURATION_MS,
  MANUAL_BOOST_TICK_MS,
  REGEN_INTERVAL_MS,
  activateManual5xBoost,
  applyValidatedReward,
  createInitialEconomyState,
  debitGardenOrMinigameEnergy,
  enqueueBooster,
  purchaseCosmetic,
  settleEnergy,
} from './economy.ts';
import {
  canJoinPrivateRoom,
  canJoinPublicMatchmaking,
  canUsePrivateEmojiChat,
  redactRaceChatForRecipient,
} from './privacy.ts';
import {
  createInitialGardenState,
  handleGardenKey,
  plantTowerOnSlot,
  spawnGardenEnemy,
  stepGardenSimulation,
} from './garden.ts';
import { RACE_MAPS, applyPowerUp, createSimulatedBotsForMap, stepRaceFrame } from './race.ts';

test('Journey possui exatamente 55 níveis em 11 trilhas com IDs e contentVersion preservados', () => {
  assert.equal(JOURNEY_LEVELS.length, 55);
  const tracks = getJourneyTracks();
  assert.equal(tracks.length, 11);
  for (const track of tracks) {
    assert.equal(track.levels.length, 5);
  }
  assert.equal(JOURNEY_LEVELS[0].id, 'trilha-01-nivel-01');
  assert.equal(JOURNEY_LEVELS[54].id, 'trilha-11-nivel-05');
  assert.ok(JOURNEY_LEVELS.every((l) => l.contentVersion === JOURNEY_CONTENT_VERSION));
});

test('Métricas de digitação calculam WPM, precisão e conclusão sem keylog', () => {
  assert.equal(calculateWpm(250, 60000), 50);
  assert.equal(calculateAccuracy(95, 100), 95);
  const res = evaluateTypingProgress('casa azul', 'casa azul', 12000, 0);
  assert.equal(res.completed, true);
  assert.equal(res.accuracy, 100);
  assert.ok(res.wpm > 0);

  const lines = generateRandomLines('iniciante', 3, 6, () => 0.1);
  assert.equal(lines.length, 3);
  const summary = buildReplayTimeline([
    { elapsedMs: 1000, wpm: 40, accuracy: 96, correctChars: 10, errorChars: 0 },
    { elapsedMs: 2000, wpm: 56, accuracy: 92, correctChars: 20, errorChars: 1 },
  ]);
  assert.equal(summary.peakWpm, 56);
  assert.equal(summary.avgWpm, 48);
  assert.equal(summary.minAccuracy, 92);
});

test('Economia: regeneração 1/h até 20, boost 5x 30min +1/12min máx +2, sem acúmulo ou extensão cheio', () => {
  const t0 = 1_700_000_000_000;
  let state = { ...createInitialEconomyState(t0), energy: 17 };

  // 2 horas => +2 energia (19/20)
  state = settleEnergy(state, t0 + 2 * REGEN_INTERVAL_MS);
  assert.equal(state.energy, 19);

  // Ativar boost 5x com 19/20; teto 20 impede passar de 20
  const act = activateManual5xBoost(state, t0 + 2 * REGEN_INTERVAL_MS);
  assert.equal(act.ok, true);
  if (!act.ok) return;

  // Tentar ativar novamente enquanto ativo deve falhar
  const second = activateManual5xBoost(act.state, t0 + 2 * REGEN_INTERVAL_MS + 60_000);
  assert.equal(second.ok, false);

  // Avança 24 min => só pode ganhar +1 porque teto é 20
  const afterBoost = settleEnergy(act.state, t0 + 2 * REGEN_INTERVAL_MS + MANUAL_BOOST_DURATION_MS);
  assert.equal(afterBoost.energy, ENERGY_CAP);

  // Com energia cheia (20/20), boost não pode ser ativado/estendido
  const fullAttempt = activateManual5xBoost(afterBoost, t0 + 3 * REGEN_INTERVAL_MS);
  assert.equal(fullAttempt.ok, false);

  // Testar janela de +2 máximo quando há espaço (ex: 10/20)
  const lowState = { ...createInitialEconomyState(t0), energy: 10 };
  const lowBoost = activateManual5xBoost(lowState, t0);
  assert.equal(lowBoost.ok, true);
  if (!lowBoost.ok) return;
  const settled2 = settleEnergy(lowBoost.state, t0 + 2 * MANUAL_BOOST_TICK_MS);
  assert.equal(settled2.energy, 12);
  const settledEnd = settleEnergy(lowBoost.state, t0 + MANUAL_BOOST_DURATION_MS);
  assert.equal(settledEnd.energy, 12); // máximo +2, mesmo se 30/12 > 2
});

test('Economia: multiplicadores ficam no servidor; sandbox local não concede XP extra', () => {
  const t0 = 1_700_000_000_000;
  let state = createInitialEconomyState(t0);
  assert.equal(state.xpBoosterQueue.length, 0);
  state = {
    ...state,
    xpBoosterQueue: enqueueBooster(state.xpBoosterQueue, {
      id: 'xp-legacy',
      kind: 'xp',
      multiplier: 1.5,
      remainingSeconds: 600,
      sourceLabel: 'Booster antigo de demonstração',
    }),
    crystalBoosterQueue: [
      {
        id: 'cr-legacy',
        kind: 'crystals',
        multiplier: 1.5,
        remainingSeconds: 600,
        sourceLabel: 'Booster antigo de demonstração',
      },
    ],
  };

  // Even legacy and unapproved factors cannot increase local sandbox rewards.
  const reward = applyValidatedReward(state, 100, 20);
  assert.equal(reward.grantedXp, 100);
  assert.equal(reward.grantedCrystals, 20);

  // Ganhos não-positivos não recebem bônus
  const zeroReward = applyValidatedReward(state, 0, -5);
  assert.equal(zeroReward.grantedXp, 0);
  assert.equal(zeroReward.grantedCrystals, 0);

  // Menor de 18 anos não pode comprar na loja
  const blockedBuy = purchaseCosmetic(state, 'paint-esmeralda', 'under18');
  assert.equal(blockedBuy.ok, false);

  // Adulto com saldo compra deterministicamente
  const adultBuy = purchaseCosmetic(state, 'paint-esmeralda', 'adult');
  assert.equal(adultBuy.ok, true);
  if (adultBuy.ok) {
    assert.equal(adultBuy.state.crystals, 20);
    assert.ok(adultBuy.state.ownedCosmeticIds.includes('paint-esmeralda'));
  }

  // Jardim/minigames nunca debitam energia no servidor sem contrato aprovado
  assert.equal(debitGardenOrMinigameEnergy(state).energy, state.energy);
});

test('Privacidade e menores: salas privadas com amigos, chat 1:1 bloqueado e redação Jogador #N', () => {
  assert.equal(canJoinPublicMatchmaking('under18'), false);
  assert.equal(canJoinPublicMatchmaking('adult'), true);
  assert.equal(canUsePrivateEmojiChat('under18', true), false);
  assert.equal(canUsePrivateEmojiChat('adult', false), false);
  assert.equal(canUsePrivateEmojiChat('adult', true), true);

  const relations = [
    { userId: 'u-amigo', displayName: 'Bia', status: 'accepted' as const, blocked: false },
    { userId: 'u-bloq', displayName: 'Caio', status: 'accepted' as const, blocked: true },
  ];
  assert.equal(canJoinPrivateRoom('under18', ['u-amigo'], relations).allowed, true);
  assert.equal(canJoinPrivateRoom('under18', ['u-amigo', 'u-estranho'], relations).allowed, false);
  assert.equal(canJoinPrivateRoom('under18', ['u-bloq'], relations).allowed, false);

  const msg = {
    id: 'm1',
    roomId: 'room-1',
    senderId: 'adult-99',
    senderPseudonym: 'PilotoCarlos',
    senderAgeTier: 'adult' as const,
    slotNumber: 3,
    text: 'Boa corrida pessoal!',
    sentAtMs: 12345,
  };

  // Para destinatário under18: redigido estritamente como Jogador #3 sem texto, playerId ou pseudônimo
  const forMinor = redactRaceChatForRecipient(msg, 'under18', new Set());
  assert.ok(forMinor);
  assert.equal(forMinor.redacted, true);
  assert.equal(forMinor.senderDisplay, 'Jogador #3');
  assert.equal(forMinor.text, null);
  assert.equal(forMinor.senderId, null);
  assert.equal(forMinor.senderPseudonym, null);

  // Se bloqueado, nem entrega
  assert.equal(redactRaceChatForRecipient(msg, 'adult', new Set(['adult-99'])), null);
});

test('Jardim de Glifos: plantar torre, digitar palavra e avançar simulação', () => {
  let g = createInitialGardenState(true);
  const plant = plantTowerOnSlot(g, 0, 'semente');
  assert.equal(plant.ok, true);
  if (plant.ok) g = plant.state;

  const enemy = { ...spawnGardenEnemy(g, 'rastejante', 1), word: 'sol', hp: 30, maxHp: 30 };
  g = { ...g, enemies: [enemy], spawnQueue: [] };

  g = handleGardenKey(g, 's').state;
  g = handleGardenKey(g, 'o').state;
  const fin = handleGardenKey(g, 'l');
  assert.equal(fin.event, 'kill');
  assert.equal(fin.state.wordsDefeated, 1);

  const afterStep = stepGardenSimulation(fin.state, 0.05);
  assert.ok(afterStep.wave >= 1);
});

test('Corrida: 5 mapas progressivos, bots simulados rotulados e nitro/poderes', () => {
  assert.equal(RACE_MAPS.length, 5);
  assert.equal(RACE_MAPS[0].beginnerAssist, true);
  const bots = createSimulatedBotsForMap(RACE_MAPS[0]);
  assert.ok(bots.every((b) => b.isSimulatedBot && b.botBadge === 'Bot Simulado'));

  const player = {
    id: 'me',
    displayName: 'Você',
    isSimulatedBot: false,
    botBadge: null,
    distanceMeters: 0,
    speedMps: 14,
    nitroCharge: 60,
    nitroActiveSec: 0,
    shieldActiveSec: 0,
    finishedRank: null,
    paintHex: '#1d4ed8',
  };
  const boosted = applyPowerUp(player, 'nitro');
  assert.equal(boosted.nitroCharge, 10);
  assert.equal(boosted.nitroActiveSec, 3.0);

  const stepped = stepRaceFrame([boosted, ...bots], RACE_MAPS[0], 0.05);
  assert.ok(stepped[0].distanceMeters > 0);
});

import {
  NURSERY_STAGES,
  computeNurseryMetrics,
  createInitialNurseryState,
  handleNurseryKey,
  plantNurseryUnit,
  removeNurseryUnit,
  stepNurserySimulation,
} from './nursery.ts';
import {
  RPG_CHAPTERS,
  RPG_CLASSES,
  RPG_ENEMIES,
  resolveRpgSkillTurn,
  unlockedSkillIdsForXp,
} from './rpg.ts';

test('Guardiões do Viveiro: cultivar unidade, colher orvalho, abater invasor por digitação e vitória', () => {
  let state = createInitialNurseryState(NURSERY_STAGES[0].id, 'padrao', true);
  const initialDew = state.dew;

  const planted = plantNurseryUnit(state, 1, 2, 'broto_arqueiro');
  assert.equal(planted.ok, true);
  if (planted.ok) {
    state = planted.state;
    assert.equal(state.dew, initialDew - 75);
  }

  // Remover unidade devolve 50% do Orvalho Solar
  const afterRemove = removeNurseryUnit(state, 1, 2);
  assert.equal(afterRemove.dew, state.dew + 37);

  // Colocar invasor simples e derrotar digitando palavra inteira
  state = {
    ...afterRemove,
    invaders: [
      {
        id: 'inv-test',
        kind: 'cupim_casca',
        row: 0,
        colX: 6.5,
        speed: 0.4,
        hp: 40,
        maxHp: 40,
        damagePerSec: 12,
        word: 'sol',
        typedPrefix: 0,
        chillTimer: 0,
        hitFlash: 0,
        dyingTimer: null,
      },
    ],
    spawnQueue: [],
  };

  state = handleNurseryKey(state, 's').state;
  state = handleNurseryKey(state, 'o').state;
  const killed = handleNurseryKey(state, 'l');
  assert.equal(killed.event, 'kill');
  assert.ok(killed.state.dew > afterRemove.dew);

  const metrics = computeNurseryMetrics({ ...killed.state, elapsedMs: 12000 });
  assert.ok(metrics.wpm > 0);
  assert.equal(metrics.accuracy, 100);

  // Última onda limpa leva à vitória determinística
  const finalState = stepNurserySimulation(
    { ...killed.state, hitstopTimer: 0, wave: killed.state.maxWaves, invaders: [], spawnQueue: [] },
    0.05
  );
  assert.equal(finalState.phase, 'victory');
});

test('Type RPG Fight: capítulos 6–10 têm IDs, áreas e inimigos originais com recompensas dentro dos limites', () => {
  const expansion = RPG_CHAPTERS.slice(5);
  assert.equal(RPG_CHAPTERS.length, 10);
  assert.deepEqual(expansion.map((chapter) => chapter.id), [
    'cap-06',
    'cap-07',
    'cap-08',
    'cap-09',
    'cap-10',
  ]);
  assert.deepEqual(expansion.map((chapter) => chapter.index), [5, 6, 7, 8, 9]);
  assert.deepEqual(
    RPG_CHAPTERS.slice(0, 5).map(({ id, index }) => [id, index]),
    [
      ['cap-01', 0],
      ['cap-02', 1],
      ['cap-03', 2],
      ['cap-04', 3],
      ['cap-05', 4],
    ],
  );

  const allAreaIds = RPG_CHAPTERS.flatMap((chapter) => chapter.areas.map((area) => area.id));
  assert.equal(new Set(allAreaIds).size, allAreaIds.length);
  assert.deepEqual(
    expansion.flatMap((chapter) => chapter.areas.map((area) => area.id)),
    [
      'cap6-registro',
      'cap6-estantes',
      'cap6-galeria',
      'cap6-chefe',
      'cap7-oasis',
      'cap7-dunas',
      'cap7-caravana',
      'cap7-observatorio',
      'cap8-entrada',
      'cap8-corredor',
      'cap8-caverna',
      'cap8-basilisco',
      'cap9-docas',
      'cap9-ilhas',
      'cap9-nuvens',
      'cap9-nascente',
      'cap10-mapa',
      'cap10-passagem',
      'cap10-vestibulo',
      'cap10-desfecho',
    ],
  );
  assert.equal(new Set(expansion.map((chapter) => chapter.questId)).size, expansion.length);
  for (const chapter of expansion) {
    assert.ok(chapter.areas.length >= 4);
    assert.ok(chapter.rewardXp >= 0 && chapter.rewardXp <= 150);
    assert.ok(chapter.rewardCrystals >= 0 && chapter.rewardCrystals <= 40);
    assert.ok(chapter.areas.some((area) => area.kind === 'missao'));
    assert.ok(chapter.areas.some((area) => area.kind === 'exploracao'));
    assert.equal(chapter.areas.filter((area) => area.kind === 'chefe').length, 1);

    const encounters = chapter.areas.filter((area) => area.enemyId);
    assert.equal(encounters.length, 2);
    assert.equal(
      encounters.filter((area) => RPG_ENEMIES[area.enemyId!]?.isBoss).length,
      1,
    );
    for (const area of encounters) {
      const enemy = RPG_ENEMIES[area.enemyId!];
      assert.ok(enemy, `inimigo inexistente em ${area.id}`);
      assert.equal(area.kind === 'chefe', enemy.isBoss, `tipo de encontro divergente em ${area.id}`);
    }
  }

  const newEnemyIds = [
    'aranha_pergaminho',
    'curadora_silencio',
    'escaravelho_cobre',
    'cronarca_areia',
    'morcego_cristal',
    'basilisco_eco',
    'raia_tempestade',
    'leviata_celeste',
    'sentinela_eco',
    'dragao_paragrafo',
  ];
  assert.ok(newEnemyIds.every((id) => Boolean(RPG_ENEMIES[id])));
  assert.equal(new Set(Object.keys(RPG_ENEMIES)).size, Object.keys(RPG_ENEMIES).length);
});

test('Type RPG Fight: precisão controla turno, bônus de velocidade <= +20% e quebra carga de chefe', () => {
  assert.equal(RPG_CHAPTERS.length, 10);
  const mago = RPG_CLASSES.mago;

  // Iniciante devagar (12 WPM) com 100% precisão não é punido (speedBonusPct = 0, outcome = critico)
  const beginnerPerfect = resolveRpgSkillTurn({
    skill: mago.skills[0],
    accuracy: 100,
    wpm: 12,
    enemyCharging: false,
  });
  assert.equal(beginnerPerfect.outcomeTier, 'critico');
  assert.equal(beginnerPerfect.speedBonusPct, 0);
  assert.equal(beginnerPerfect.damageDealt, Math.round(mago.skills[0].basePower * 1.3));

  // Digitador muito rápido (140 WPM) recebe bônus estritamente limitado a +20%
  const ultraFast = resolveRpgSkillTurn({
    skill: mago.skills[0],
    accuracy: 100,
    wpm: 140,
    enemyCharging: false,
  });
  assert.equal(ultraFast.speedBonusPct, 20);

  // Habilidade desbloqueável com 60 XP quebra carga de chefe com >=80% de precisão
  assert.equal(unlockedSkillIdsForXp('guerreiro', 0).length, 2);
  assert.equal(unlockedSkillIdsForXp('guerreiro', 60).length, 3);

  const breakTurn = resolveRpgSkillTurn({
    skill: RPG_CLASSES.guerreiro.skills[2],
    accuracy: 92,
    wpm: 45,
    enemyCharging: true,
  });
  assert.equal(breakTurn.brokeCharge, true);
});


test('CodingLab oferece uma trilha ampla e progressiva nas oito linguagens', async () => {
  const { CODING_CHALLENGES } = await import('./studio.ts');
  const ids = CODING_CHALLENGES.map((challenge) => challenge.id);

  assert.ok(CODING_CHALLENGES.length >= 100);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(CODING_CHALLENGES.every((challenge) => challenge.title.trim() && challenge.description.trim() && challenge.code.trim()));

  const languages = ['HTML', 'CSS', 'JavaScript', 'Python', 'Rust', 'TypeScript', 'SQL', 'Astro'] as const;
  const levels = ['iniciante', 'intermediario', 'avancado'] as const;
  for (const language of languages) {
    const challenges = CODING_CHALLENGES.filter((challenge) => challenge.language === language);
    assert.ok(challenges.length >= 12, `${language} precisa de ao menos 12 desafios`);
    for (const level of levels) {
      assert.ok(challenges.some((challenge) => challenge.difficulty === level), `${language} precisa cobrir ${level}`);
    }
  }
});
