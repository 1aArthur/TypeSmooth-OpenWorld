import type { JourneyLevel } from './types.ts';

interface TrackSeed {
  trackIndex: number;
  trackTitle: string;
  focusKeys: string[];
  baseWpm: number;
  prompts: [string, string, string, string, string];
  typingTips: [string, string, string, string, string];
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
    typingTips: [
      'Sinta os relevos das teclas F e J com os indicadores para posicionar todos os dedos sem olhar para o teclado.',
      'Use os polegares relaxados na barra de espaço e mantenha os punhos suspensos sem apoiá-los na mesa.',
      'Ative o ritmo em metrônomo suave: evite acelerar no início da frase para não perder o retorno à fileira base.',
      'Alterne esquerda (A S D F) e direita (J K L Ç) mantendo os dedos próximos às teclas após cada toque.',
      'Alcance o Ç com o dedo mínimo direito mantendo o indicador direito ancorado próximo ao J.',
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
    typingTips: [
      'Estenda apenas o dedo responsável até a fileira superior (Q-P) e retorne imediatamente para a base A-Ç.',
      'As teclas R e T são acionadas pelo indicador esquerdo; Y e U ficam sempre com o indicador direito.',
      'Evite girar o pulso inteiro para alcançar P ou Q; estique suavemente o dedo mínimo mantendo o antebraço alinhado.',
      'Mantenha os olhos duas ou três letras à frente do cursor para que o cérebro prepare o alcance superior antes do toque.',
      'Combine ritmo constante com precisão acima de 92%: toques leves cansam menos nas sequências de vogais superiores.',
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
    typingTips: [
      'Flexione o dedo em arco para descer até a fileira inferior (Z-M) sem recuar a palma da mão.',
      'Use o indicador esquerdo para V e B e o direito para N e M; o polegar continua exclusivo para o espaço.',
      'Ao digitar Z e X, mantenha os outros dedos levemente repousados sobre S, D e F para não perder referência.',
      'Em palavras como "nunca" e "curva", prepare o retorno rápido do indicador para a fileira do meio entre as consoantes.',
      'Observe como vogais superiores e consoantes inferiores formam diagonais naturais; mantenha a respiração solta.',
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
    typingTips: [
      'Em acentos mortos (´ e ~), pressione primeiro o acento e solte antes de tocar a vogal; não segure os dois juntos.',
      'Para o til (~) e o circunflexo (^), use o dedo mínimo direito sem tirar o indicador esquerdo da posição base.',
      'Diferencie rapidamente agudo (sem Shift) de crase (` com Shift) preparando a mão oposta com antecedência.',
      'Em sequências com "ção" e "ões", crie memória muscular da dupla ~ + a/o para não quebrar a cadência.',
      'Leia a palavra inteira antes de iniciar o acento para saber exatamente se a vogal leva ´, ^ ou ~.',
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
    typingTips: [
      'Use sempre o Shift da mão oposta: para letras da mão esquerda (como C ou S), segure o Shift direito.',
      'Para letras da mão direita (como P ou M), use o Shift esquerdo com o dedo mínimo evitando torcer o punho.',
      'Vírgula e ponto ficam sob os dedos médio e anelar direitos; solte o Shift antes de pontuar.',
      'Para exclamação (!) e interrogação (?), antecipe o Shift oposto meio segundo antes de alcançar a tecla.',
      'Faça micro-pausas naturais após dois-pontos e ponto e vírgula para consolidar precisão acima de erros.',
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
    typingTips: [
      'Mapeie os números por colunas: 1–2–3 com mínimo/anelar/médio esquerdos e 4–5 com o indicador esquerdo.',
      'Do lado direito, 6–7 pertencem ao indicador, 8 ao médio, 9 ao anelar e 0 ao dedo mínimo direito.',
      'Após digitar um bloco numérico como "800" ou "365", pouse de volta na fileira base antes da próxima palavra.',
      'Evite olhar para a fileira numérica: conte a distância de duas fileiras acima dos dedos-guia F e J.',
      'Em frases mistas com algarismos e texto, desacelere 10% ao entrar no número para evitar erros em sequência.',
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
    typingTips: [
      'Divida palavras longas mentalmente em blocos de três letras (des-en-vol-vi-men-to) para manter ritmo uniforme.',
      'Evite disparar em rajadas curtas seguidas de travamentos; uma cadência constante gera WPM maior e menos erros.',
      'Solte os ombros e destrave os cotovelos: tensão nos braços reduz a velocidade em sílabas repetidas.',
      'Em encontros consonantais como "ns", "nt" e "pr", mantenha os dedos próximos ao teclado sem levantar demais.',
      'Foque em zero erros na primeira passagem; corrigir com Backspace custa quase três toques extras de tempo.',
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
    typingTips: [
      'Leia a frase inteira em ritmo de leitura silenciosa; seu cérebro já conhece a ortografia dessas expressões.',
      'Use o polegar dominante consistentemente para o espaço entre palavras sem interromper o movimento da outra mão.',
      'Antecipe letras acentuadas no meio da prosa para manter a fluidez contínua sem quebrar a frase.',
      'Mantenha a postura ereta e o monitor na altura dos olhos para evitar fadiga durante textos literários.',
      'Busque transições suaves entre artigos curtos ("a", "as", "do", "no") e substantivos mais longos.',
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
    typingTips: [
      'Treine o alcance do dedo mínimo direito até chaves, colchetes e ponto e vírgula sem deslocar toda a mão.',
      'Em operadores compostos como "=>" e "===", execute os dois símbolos como um único gesto contínuo.',
      'Alterne o Shift esquerdo com segurança ao abrir e fechar parênteses (8/9) e aspas duplas.',
      'Em instruções SQL, segure o Shift com firmeza para palavras reservadas em maiúsculo sem perder o ritmo.',
      'Verifique mentalmente o fechamento de chaves e parênteses enquanto digita para construir hábito de programação.',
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
    typingTips: [
      'Toque as teclas com pressão mínima suficiente para o acionamento; bater forte atrasa o retorno do dedo.',
      'Ao encontrar letras duplas como "rr" ou "ss", use dois toques curtos e idênticos sem travar o dedo.',
      'Se perceber hesitação em uma palavra, reduza ligeiramente o ritmo por duas teclas para recuperar o controle.',
      'Observe sua precisão em tempo real acima de 95%: velocidade sustentável nasce da consistência limpa.',
      'Relaxe o maxilar e respire fundo entre as frases; conforto físico destrava velocidades acima de 45 WPM.',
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
    typingTips: [
      'Una tudo que praticou: leitura antecipada, acentos fluidos e retorno automático à base.',
      'Mantenha o foco no hífen e nas maiúsculas compostas de "TypeSmooth-OpenWorld" sem perder cadência.',
      'Em frases longas com vírgulas, use a vírgula como ponto de micro-alinhamento das mãos na fileira central.',
      'Controle o impulso de correr na reta final da frase: termine cada palavra com a mesma precisão do início.',
      'Último estágio: confie na memória muscular conquistada nas 11 trilhas e celebre sua fluência!',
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
      typingTip: track.typingTips[idx],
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
