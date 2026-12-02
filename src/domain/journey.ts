import type { JourneyLevel } from './types.ts';

interface TrackSeed {
  trackIndex: number;
  trackTitle: string;
  focusKeys: string[];
  baseWpm: number;
  prompts: [string, string, string, string, string];
}

const TRACK_SEEDS: TrackSeed[] = [
  {
    trackIndex: 1,
    trackTitle: 'Trilha 01 · Base das Mãos',
    focusKeys: ['A', 'S', 'D', 'F', 'J', 'K', 'L', 'Ç'],
    baseWpm: 18,
    prompts: [
      'asdf jklç asdf jklç fala sala sada lada faça',
      'a fada fala da sala calma e da jaca assada',
      'lasca falsa das falas caladas na sala clara',
      'faca afiada na mesa baixa da casa das fadas',
      'a alça da taça falsa cai na laçada da sala',
    ],
  },
  {
    trackIndex: 2,
    trackTitle: 'Trilha 02 · Fileira Superior',
    focusKeys: ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'],
    baseWpm: 22,
    prompts: [
      'quero pedir outro livro perto da torre alta',
      'o piloto segue o roteiro seguro pelo porto',
      'teclado limpo ajuda o dedo a manter o ritmo',
      'escrita fluida surge quando o olhar antecipa',
      'treinar pouco todo dia supera longas pausas',
    ],
  },
  {
    trackIndex: 3,
    trackTitle: 'Trilha 03 · Fileira Inferior',
    focusKeys: ['Z', 'X', 'C', 'V', 'B', 'N', 'M'],
    baseWpm: 24,
    prompts: [
      'zebra mansa caminha na nuvem branca e calma',
      'baixo som de violino vibra no banco antigo',
      'caixa vazia guarda mapas com nomes novos',
      'nunca deixe o ritmo cair na curva mais baixa',
      'combinar vogais e consoantes firma a memória',
    ],
  },
  {
    trackIndex: 4,
    trackTitle: 'Trilha 04 · Acentos Portugueses',
    focusKeys: ['Á', 'É', 'Í', 'Ó', 'Ú', 'Ã', 'Õ', 'Ê', 'Ô', 'À'],
    baseWpm: 26,
    prompts: [
      'ação rápida traz solução prática para a nação',
      'café quente na manhã fria renova o ânimo',
      'avô e avó caminham até a estação central',
      'lógica e intuição constroem visão sólida hoje',
      'órgãos públicos adotam padrão claro e acessível',
    ],
  },
  {
    trackIndex: 5,
    trackTitle: 'Trilha 05 · Maiúsculas e Pontuação',
    focusKeys: ['Shift', ',', '.', ';', ':', '!', '?'],
    baseWpm: 28,
    prompts: [
      'Bom dia, Clara! Você já revisou o capítulo dois?',
      'Atenção: mantenha os ombros relaxados; respire fundo.',
      'São Paulo, Recife e Curitiba integram a rede escolar.',
      'Será que a precisão importa mais que a pressa? Sim!',
      'Primeiro passo: postura firme; segundo passo: cadência.',
    ],
  },
  {
    trackIndex: 6,
    trackTitle: 'Trilha 06 · Algarismos e Medidas',
    focusKeys: ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'],
    baseWpm: 30,
    prompts: [
      'Em 2026 completamos 55 níveis em 11 trilhas ativas.',
      'A pista 4 mede 800 metros com 12 curvas suaves.',
      'Regeneração de 1 energia por hora até o teto 20.',
      'Dos 365 dias do ano, reserve 15 minutos diários.',
      'Placar final: 98 pontos, 0 erros e 47 segundos.',
    ],
  },
  {
    trackIndex: 7,
    trackTitle: 'Trilha 07 · Ritmo e Sílabas Longas',
    focusKeys: ['R', 'T', 'N', 'S', 'M', 'P'],
    baseWpm: 34,
    prompts: [
      'desenvolvimento constante transforma aprendizado em hábito',
      'responsabilidade digital começa com respeito mútuo',
      'característica fundamental da fluência é a regularidade',
      'infraestrutura resiliente protege dados e privacidade',
      'sustentabilidade ambiental exige planejamento cuidadoso',
    ],
  },
  {
    trackIndex: 8,
    trackTitle: 'Trilha 08 · Prosa Brasileira',
    focusKeys: ['Texto Contínuo', 'Pausas', 'Ênfase'],
    baseWpm: 38,
    prompts: [
      'A tarde caía mansa sobre as árvores do jardim antigo.',
      'Cada página lida com calma revela nuances inesperadas.',
      'As luzes da cidade acendiam aos poucos no horizonte.',
      'Entre cadernos e mapas, o viajante anotava impressões.',
      'O vento fresco trazia cheiro de chuva sobre a serra.',
    ],
  },
  {
    trackIndex: 9,
    trackTitle: 'Trilha 09 · Símbolos e Operadores',
    focusKeys: ['{', '}', '(', ')', '[', ']', '=', '>', '<'],
    baseWpm: 36,
    prompts: [
      'const total = [10, 20, 30].reduce((a, b) => a + b, 0);',
      'fn soma(a: i32, b: i32) -> i32 { a + b }',
      'if (precisao >= 95 && erros === 0) { avancar(); }',
      'SELECT id, titulo FROM niveis WHERE ativo = true;',
      'type FaixaEtaria = "under18" | "adult";',
    ],
  },
  {
    trackIndex: 10,
    trackTitle: 'Trilha 10 · Precisão sob Pressão',
    focusKeys: ['Alternância', 'Duplas', 'Fluxo'],
    baseWpm: 42,
    prompts: [
      'correr sem tropeçar exige controle antes da velocidade',
      'quatro quadros claros equilibram o traço do estúdio',
      'passagem rápida pelos glifos evita dano ao núcleo',
      'sincronizar progresso entre dispositivos garante continuidade',
      'cada tecla pressionada com leveza reduz fadiga muscular',
    ],
  },
  {
    trackIndex: 11,
    trackTitle: 'Trilha 11 · Maestria OpenWorld',
    focusKeys: ['Fluência Total', 'PT-BR + Código'],
    baseWpm: 48,
    prompts: [
      'A verdadeira velocidade nasce quando errar se torna raro e a leitura flui sem esforço.',
      'No TypeSmooth-OpenWorld, aprender digitação une literatura, lógica, arte e jogo limpo.',
      'Construa projetos privados no estúdio, defenda o jardim e pilote com estratégia.',
      'Métricas claras de WPM, erros e precisão guiam sua evolução sem invadir sua privacidade.',
      'Parabéns por concluir a jornada completa das cinquenta e cinco etapas com maestria!',
    ],
  },
];

export const JOURNEY_CONTENT_VERSION = '1.0.0';

export const JOURNEY_LEVELS: readonly JourneyLevel[] = TRACK_SEEDS.flatMap((track) =>
  track.prompts.map((promptText, idx) => {
    const levelIndex = idx + 1;
    const padTrack = String(track.trackIndex).padStart(2, '0');
    const padLevel = String(levelIndex).padStart(2, '0');
    return {
      id: `trilha-${padTrack}-nivel-${padLevel}`,
      contentVersion: JOURNEY_CONTENT_VERSION,
      trackIndex: track.trackIndex,
      levelIndex,
      trackTitle: track.trackTitle,
      title: `Nível ${levelIndex} · ${track.focusKeys.slice(0, 3).join(' ')}`,
      focusKeys: track.focusKeys,
      targetWpm: track.baseWpm + idx * 3,
      minAccuracy: track.trackIndex <= 3 ? 88 : 92,
      promptText,
      rewardXp: 40 + track.trackIndex * 10 + idx * 5,
      rewardCrystals: 5 + Math.floor(track.trackIndex / 2) + idx,
    } satisfies JourneyLevel;
  })
);

export function getJourneyLevelById(id: string): JourneyLevel | undefined {
  return JOURNEY_LEVELS.find((l) => l.id === id);
}

export function getJourneyTracks(): Array<{
  trackIndex: number;
  trackTitle: string;
  levels: JourneyLevel[];
}> {
  const map = new Map<number, { trackIndex: number; trackTitle: string; levels: JourneyLevel[] }>();
  for (const level of JOURNEY_LEVELS) {
    let entry = map.get(level.trackIndex);
    if (!entry) {
      entry = { trackIndex: level.trackIndex, trackTitle: level.trackTitle, levels: [] };
      map.set(level.trackIndex, entry);
    }
    entry.levels.push(level);
  }
  return Array.from(map.values()).sort((a, b) => a.trackIndex - b.trackIndex);
}
