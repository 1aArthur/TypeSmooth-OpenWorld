import type { RaceMap } from './types.ts';

export const RACE_MAPS: readonly RaceMap[] = [
  {
    id: 'mapa-01-alvorada',
    name: '01 · Circuito da Alvorada',
    distanceMeters: 400,
    difficulty: 'Iniciante',
    beginnerAssist: true,
    description: 'Reta larga e palavras curtas com assistência suave de ritmo para iniciantes.',
    wordPool: ['sol', 'mar', 'pista', 'roda', 'vento', 'farol', 'curva', 'ritmo', 'calma', 'meta'],
  },
  {
    id: 'mapa-02-vale-verde',
    name: '02 · Vale dos Ciprestes',
    distanceMeters: 650,
    difficulty: 'Intermediário',
    beginnerAssist: true,
    description: 'Subidas moderadas e palavras com acentuação portuguesa.',
    wordPool: ['estação', 'velocidade', 'direção', 'horizonte', 'trilha', 'caminhão', 'energia', 'jardim'],
  },
  {
    id: 'mapa-03-ponte-alta',
    name: '03 · Ponte Atlântica',
    distanceMeters: 950,
    difficulty: 'Avançado',
    beginnerAssist: false,
    description: 'Ventos laterais e sequência contínua com pontuação e sílabas longas.',
    wordPool: ['equilíbrio', 'precisão', 'aceleração', 'aerodinâmica', 'estratégia', 'ultrapassagem'],
  },
  {
    id: 'mapa-04-serra-neblina',
    name: '04 · Serra da Neblina',
    distanceMeters: 1250,
    difficulty: 'Especialista',
    beginnerAssist: false,
    description: 'Trecho técnico exigindo cadência sustentada para manter o nitro carregado.',
    wordPool: ['responsabilidade', 'sincronização', 'desempenho', 'constância', 'determinístico'],
  },
  {
    id: 'mapa-05-infinito',
    name: '05 · Rodovia do Infinito',
    distanceMeters: 1600,
    difficulty: 'Lendário',
    beginnerAssist: false,
    description: 'Prova longa com alternância entre prosa fluida e termos técnicos.',
    wordPool: ['interoperabilidade', 'arquitetura', 'resiliência', 'privacidade', 'velocímetro', 'campeonato'],
  },
];

export type PowerUpKind = 'nitro' | 'escudo' | 'pulso';

export interface RaceRacer {
  id: string;
  displayName: string;
  isSimulatedBot: boolean;
  botBadge: string | null;
  distanceMeters: number;
  speedMps: number;
  nitroCharge: number; // 0..100
  nitroActiveSec: number;
  shieldActiveSec: number;
  finishedRank: number | null;
  paintHex: string;
}

export function createSimulatedBotsForMap(map: RaceMap): RaceRacer[] {
  const baseBotSpeed =
    map.difficulty === 'Iniciante'
      ? 11.5
      : map.difficulty === 'Intermediário'
        ? 14.5
        : map.difficulty === 'Avançado'
          ? 18.0
          : map.difficulty === 'Especialista'
            ? 21.5
            : 24.5;

  return [
    {
      id: 'sim-bot-1',
      displayName: 'Piloto Beta (Bot Simulado)',
      isSimulatedBot: true,
      botBadge: 'Bot Simulado',
      distanceMeters: 0,
      speedMps: baseBotSpeed * 0.9,
      nitroCharge: 0,
      nitroActiveSec: 0,
      shieldActiveSec: 0,
      finishedRank: null,
      paintHex: '#64748b',
    },
    {
      id: 'sim-bot-2',
      displayName: 'Piloto Alfa (Bot Simulado)',
      isSimulatedBot: true,
      botBadge: 'Bot Simulado',
      distanceMeters: 0,
      speedMps: baseBotSpeed * 1.05,
      nitroCharge: 0,
      nitroActiveSec: 0,
      shieldActiveSec: 0,
      finishedRank: null,
      paintHex: '#475569',
    },
  ];
}

export function applyPowerUp(
  racer: RaceRacer,
  kind: PowerUpKind
): RaceRacer {
  if (kind === 'nitro') {
    if (racer.nitroCharge < 50) return racer;
    return {
      ...racer,
      nitroCharge: racer.nitroCharge - 50,
      nitroActiveSec: 3.0,
    };
  }
  if (kind === 'escudo') {
    return {
      ...racer,
      shieldActiveSec: 4.0,
    };
  }
  // pulso: instant burst of forward distance
  return {
    ...racer,
    distanceMeters: racer.distanceMeters + 22,
  };
}

export function stepRaceFrame(
  racers: RaceRacer[],
  map: RaceMap,
  dt: number
): RaceRacer[] {
  const clampedDt = Math.min(dt, 0.05);
  let finishedCount = racers.filter((r) => r.finishedRank !== null).length;

  return racers.map((r) => {
    if (r.finishedRank !== null) return r;
    const boostMult = r.nitroActiveSec > 0 ? 1.55 : 1.0;
    const assistFloor = !r.isSimulatedBot && map.beginnerAssist ? 7.5 : 0;
    const effectiveSpeed = Math.max(assistFloor, r.speedMps) * boostMult;
    const nextDist = Math.min(map.distanceMeters, r.distanceMeters + effectiveSpeed * clampedDt);
    let finishedRank: number | null = null;
    if (nextDist >= map.distanceMeters) {
      finishedCount += 1;
      finishedRank = finishedCount;
    }

    return {
      ...r,
      distanceMeters: nextDist,
      nitroActiveSec: Math.max(0, r.nitroActiveSec - clampedDt),
      shieldActiveSec: Math.max(0, r.shieldActiveSec - clampedDt),
      speedMps: r.isSimulatedBot ? r.speedMps : Math.max(4, r.speedMps * (1 - clampedDt * 0.28)),
      finishedRank,
    };
  });
}
