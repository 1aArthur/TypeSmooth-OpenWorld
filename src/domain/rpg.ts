export type RpgClassId = 'guerreiro' | 'mago' | 'arqueiro';
export type RpgDifficulty = 'acessivel' | 'aventura' | 'heroico';

export interface RpgSkill {
  id: string;
  classId: RpgClassId;
  name: string;
  kind: 'attack' | 'defense' | 'spell';
  unlockXp: number;
  basePower: number;
  guardMitigation: number; // 0..0.85 damage reduction for next enemy turn
  breaksBossCharge: boolean;
  description: string;
  prompts: string[];
}

export interface RpgClassSpec {
  id: RpgClassId;
  name: string;
  archetypeLabel: string;
  baseHp: number;
  description: string;
  skills: RpgSkill[];
}

export interface RpgEnemyTemplate {
  id: string;
  name: string;
  isBoss: boolean;
  maxHp: number;
  baseAttack: number;
  telegraphPattern: string[];
  chargedMultiplier: number;
}

export interface RpgAreaNode {
  id: string;
  title: string;
  kind: 'missao' | 'exploracao' | 'combate' | 'chefe';
  description: string;
  enemyId?: string;
}

export interface RpgChapter {
  id: string;
  index: number;
  title: string;
  questId: string;
  questTitle: string;
  questSummary: string;
  rewardXp: number;
  rewardCrystals: number;
  areas: RpgAreaNode[];
}

export interface RpgProgressSnapshot {
  selectedClass: RpgClassId;
  difficulty: RpgDifficulty;
  chapterIndex: number;
  areaIndex: number;
  xpTotal: number;
  unlockedSkills: string[];
  completedQuests: string[];
  defeatedBosses: string[];
  bestWpm: number;
  bestAccuracy: number;
  revision: number;
}

export const RPG_CLASSES: Record<RpgClassId, RpgClassSpec> = {
  guerreiro: {
    id: 'guerreiro',
    name: 'Guerreiro',
    archetypeLabel: 'Melee · Vanguarda de Ferro',
    baseHp: 135,
    description: 'Especialista em combate corpo a corpo, escudos firmes e quebra de postura.',
    skills: [
      {
        id: 'guerreiro-corte',
        classId: 'guerreiro',
        name: 'Golpe Cortante',
        kind: 'attack',
        unlockXp: 0,
        basePower: 28,
        guardMitigation: 0,
        breaksBossCharge: false,
        description: 'Ataque direto com espada pesada.',
        prompts: [
          'espada firme corta a sombra',
          'golpe certeiro abre caminho',
          'lamina temperada enfrenta o perigo',
        ],
      },
      {
        id: 'guerreiro-escudo',
        classId: 'guerreiro',
        name: 'Postura de Escudo',
        kind: 'defense',
        unlockXp: 0,
        basePower: 10,
        guardMitigation: 0.72,
        breaksBossCharge: false,
        description: 'Reduz em 72% o próximo ataque telegrafado.',
        prompts: [
          'erguer o escudo protege a linha',
          'muralha de aco segura o impacto',
          'guarda alta resiste ao golpe',
        ],
      },
      {
        id: 'guerreiro-quebra',
        classId: 'guerreiro',
        name: 'Impacto Quebra-Guarda',
        kind: 'attack',
        unlockXp: 60,
        basePower: 38,
        guardMitigation: 0.2,
        breaksBossCharge: true,
        description: 'Interrompe golpes carregados de chefes.',
        prompts: [
          'martelo solar rompe a armadura antiga',
          'investida heroica desarma o colosso',
        ],
      },
      {
        id: 'guerreiro-aura',
        classId: 'guerreiro',
        name: 'Bastião da Floresta',
        kind: 'defense',
        unlockXp: 150,
        basePower: 32,
        guardMitigation: 0.82,
        breaksBossCharge: true,
        description: 'Contra-ataque blindado que reduz 82% do impacto e quebra cargas.',
        prompts: [
          'raiz de carvalho sustenta o escudo vivo diante do colosso',
          'guarda ancestral devolve o golpe sombrio com firmeza',
        ],
      },
    ],
  },
  mago: {
    id: 'mago',
    name: 'Mago',
    archetypeLabel: 'Mage · Tecelão de Glifos',
    baseHp: 105,
    description: 'Conjura feitiços rúnicos poderosos e barreiras prismáticas guiadas por precisão.',
    skills: [
      {
        id: 'mago-centelha',
        classId: 'mago',
        name: 'Centelha Arcana',
        kind: 'spell',
        unlockXp: 0,
        basePower: 31,
        guardMitigation: 0,
        breaksBossCharge: false,
        description: 'Feitiço ágil de dano constante.',
        prompts: [
          'runa luminosa acende o cajado',
          'faisca pura atravessa a nevoa',
          'verbo antigo desperta a chama',
        ],
      },
      {
        id: 'mago-prisma',
        classId: 'mago',
        name: 'Barreira Prismática',
        kind: 'defense',
        unlockXp: 0,
        basePower: 8,
        guardMitigation: 0.78,
        breaksBossCharge: false,
        description: 'Escudo arcano que reduz 78% do golpe seguinte.',
        prompts: [
          'cristal celeste envolve o conjurador',
          'domo de luz desvia a tempestade',
        ],
      },
      {
        id: 'mago-meteoro',
        classId: 'mago',
        name: 'Cometa de Glifos',
        kind: 'spell',
        unlockXp: 60,
        basePower: 46,
        guardMitigation: 0,
        breaksBossCharge: true,
        description: 'Feitiço intenso capaz de quebrar cargas de chefe.',
        prompts: [
          'constelacao inteira cai sobre a fortaleza sombria',
          'energia astral concentra cada silaba em impacto',
        ],
      },
      {
        id: 'mago-eclipse',
        classId: 'mago',
        name: 'Eclipse Botânico',
        kind: 'spell',
        unlockXp: 150,
        basePower: 54,
        guardMitigation: 0.25,
        breaksBossCharge: true,
        description: 'Magia suprema que quebra posturas e ergue manto protetor de 25%.',
        prompts: [
          'semente estelar floresce em claridade serena sobre o campo',
          'harmonia das vogais dissolve a armadura do monarca antigo',
        ],
      },
    ],
  },
  arqueiro: {
    id: 'arqueiro',
    name: 'Arqueiro',
    archetypeLabel: 'Distance · Vigia dos Ventos',
    baseHp: 118,
    description: 'Atira à distância com precisão cirúrgica e agilidade para esquivar.',
    skills: [
      {
        id: 'arqueiro-flecha',
        classId: 'arqueiro',
        name: 'Flecha Precisa',
        kind: 'attack',
        unlockXp: 0,
        basePower: 29,
        guardMitigation: 0,
        breaksBossCharge: false,
        description: 'Disparo longo recompensando alta precisão.',
        prompts: [
          'arco tensionado mira o ponto exato',
          'seta veloz corta o vento serrano',
          'olhar atento guia cada disparo',
        ],
      },
      {
        id: 'arqueiro-esquiva',
        classId: 'arqueiro',
        name: 'Passo Evasivo',
        kind: 'defense',
        unlockXp: 0,
        basePower: 12,
        guardMitigation: 0.75,
        breaksBossCharge: false,
        description: 'Salto lateral que amortiza 75% do ataque inimigo.',
        prompts: [
          'passo leve escapa da investida',
          'desvio agil evita o golpe direto',
        ],
      },
      {
        id: 'arqueiro-chuva',
        classId: 'arqueiro',
        name: 'Rajada dos Pinheiros',
        kind: 'attack',
        unlockXp: 60,
        basePower: 42,
        guardMitigation: 0.15,
        breaksBossCharge: true,
        description: 'Sequência de setas que interrompe o chefe.',
        prompts: [
          'tres setas sincronizadas silenciam o rugido do guardiao',
          'ventania serrana multiplica o alcance do arco',
        ],
      },
      {
        id: 'arqueiro-estrela',
        classId: 'arqueiro',
        name: 'Flecha Estelar',
        kind: 'attack',
        unlockXp: 150,
        basePower: 50,
        guardMitigation: 0.22,
        breaksBossCharge: true,
        description: 'Disparo magistral de alta precisão que neutraliza golpes carregados.',
        prompts: [
          'flecha guiada pela copa iluminada acerta o alvo sem hesitar',
          'respiracao serena transforma o vento em disparo decisivo',
        ],
      },
    ],
  },
};

export const RPG_ENEMIES: Record<string, RpgEnemyTemplate> = {
  lobo_tinta: {
    id: 'lobo_tinta',
    name: 'Lobo de Tinta',
    isBoss: false,
    maxHp: 78,
    baseAttack: 14,
    telegraphPattern: ['Mordida Rápida (14 de dano)', 'Preparando Salto Veloz (+50% dano no próximo turno)'],
    chargedMultiplier: 1.5,
  },
  sentinela_pedra: {
    id: 'sentinela_pedra',
    name: 'Sentinela de Pedra',
    isBoss: false,
    maxHp: 105,
    baseAttack: 17,
    telegraphPattern: ['Golpe de Granito (17 de dano)', 'Erguendo Punho Sísmico (+65% dano — defenda!)'],
    chargedMultiplier: 1.65,
  },
  guardiao_ferrugem: {
    id: 'guardiao_ferrugem',
    name: 'Chefe · Guardião da Ferrugem',
    isBoss: true,
    maxHp: 145,
    baseAttack: 20,
    telegraphPattern: [
      'Varredura Metálica (20 de dano)',
      'Concentrando Martelo de Brasa (+80% dano — use Defesa ou Quebra-Carga!)',
    ],
    chargedMultiplier: 1.8,
  },
  corvo_eco: {
    id: 'corvo_eco',
    name: 'Corvo dos Ecos',
    isBoss: false,
    maxHp: 96,
    baseAttack: 18,
    telegraphPattern: ['Rasante Sonoro (18 de dano)', 'Grito Carregado (+60% dano no próximo turno)'],
    chargedMultiplier: 1.6,
  },
  arconte_bruma: {
    id: 'arconte_bruma',
    name: 'Chefe · Arconte da Bruma',
    isBoss: true,
    maxHp: 175,
    baseAttack: 23,
    telegraphPattern: [
      'Lança de Névoa (23 de dano)',
      'Teia de Silêncio Carregada (+85% dano — defenda ou interrompa!)',
    ],
    chargedMultiplier: 1.85,
  },
  golem_alfabeto: {
    id: 'golem_alfabeto',
    name: 'Chefe · Titã do Alfabeto Partido',
    isBoss: true,
    maxHp: 215,
    baseAttack: 25,
    telegraphPattern: [
      'Impacto Rúnico (25 de dano)',
      'Colapso Gravitacional Carregado (+90% dano — defenda ou quebre a carga!)',
    ],
    chargedMultiplier: 1.9,
  },
  espectro_raiz: {
    id: 'espectro_raiz',
    name: 'Espectro das Raízes',
    isBoss: false,
    maxHp: 132,
    baseAttack: 22,
    telegraphPattern: ['Chicote de Seiva (22 de dano)', 'Enredamento Profundo (+65% dano — defenda!)'],
    chargedMultiplier: 1.65,
  },
  hidra_raizes: {
    id: 'hidra_raizes',
    name: 'Chefe · Hidra das Raízes',
    isBoss: true,
    maxHp: 245,
    baseAttack: 27,
    telegraphPattern: [
      'Investida Subterrânea (27 de dano)',
      'Erupção de Espinhos Carregada (+90% dano — use Quebra-Carga!)',
    ],
    chargedMultiplier: 1.9,
  },
  guardiao_seiva: {
    id: 'guardiao_seiva',
    name: 'Sentinela da Copa Alta',
    isBoss: false,
    maxHp: 155,
    baseAttack: 24,
    telegraphPattern: ['Lança de Âmbar (24 de dano)', 'Rajada Solar (+70% dano no próximo turno)'],
    chargedMultiplier: 1.7,
  },
  monarca_folhagem: {
    id: 'monarca_folhagem',
    name: 'Chefe Final · Monarca da Folhagem Sombria',
    isBoss: true,
    maxHp: 285,
    baseAttack: 29,
    telegraphPattern: [
      'Veredicto do Bosque (29 de dano)',
      'Tempestade Suprema de Glifos (+95% dano — defenda ou interrompa!)',
    ],
    chargedMultiplier: 1.95,
  },
  aranha_pergaminho: {
    id: 'aranha_pergaminho',
    name: 'Aranha de Pergaminho',
    isBoss: false,
    maxHp: 165,
    baseAttack: 25,
    telegraphPattern: ['Laço de Tinta (25 de dano)', 'Teia de Sílabas (+60% dano no próximo turno)'],
    chargedMultiplier: 1.6,
  },
  curadora_silencio: {
    id: 'curadora_silencio',
    name: 'Chefe · Curadora do Silêncio',
    isBoss: true,
    maxHp: 310,
    baseAttack: 30,
    telegraphPattern: ['Selo Mudo (30 de dano)', 'Arquivo Lacrado (+90% dano — interrompa a carga!)'],
    chargedMultiplier: 1.9,
  },
  escaravelho_cobre: {
    id: 'escaravelho_cobre',
    name: 'Escaravelho de Cobre',
    isBoss: false,
    maxHp: 182,
    baseAttack: 26,
    telegraphPattern: ['Pinça Giratória (26 de dano)', 'Rolagem de Metal (+65% dano no próximo turno)'],
    chargedMultiplier: 1.65,
  },
  cronarca_areia: {
    id: 'cronarca_areia',
    name: 'Chefe · Cronarca das Dunas',
    isBoss: true,
    maxHp: 330,
    baseAttack: 31,
    telegraphPattern: ['Ampulheta Cortante (31 de dano)', 'Maré de Areia Presa (+90% dano — defenda ou quebre!)'],
    chargedMultiplier: 1.9,
  },
  morcego_cristal: {
    id: 'morcego_cristal',
    name: 'Morcego de Cristal',
    isBoss: false,
    maxHp: 198,
    baseAttack: 27,
    telegraphPattern: ['Ressonância Aguda (27 de dano)', 'Eco Fragmentado (+70% dano no próximo turno)'],
    chargedMultiplier: 1.7,
  },
  basilisco_eco: {
    id: 'basilisco_eco',
    name: 'Chefe · Basilisco dos Ecos',
    isBoss: true,
    maxHp: 350,
    baseAttack: 32,
    telegraphPattern: ['Olhar de Basalto (32 de dano)', 'Rugido Repetido (+92% dano — interrompa a ressonância!)'],
    chargedMultiplier: 1.92,
  },
  raia_tempestade: {
    id: 'raia_tempestade',
    name: 'Raia da Tempestade',
    isBoss: false,
    maxHp: 215,
    baseAttack: 28,
    telegraphPattern: ['Arco Elétrico (28 de dano)', 'Mergulho nas Nuvens (+75% dano no próximo turno)'],
    chargedMultiplier: 1.75,
  },
  leviata_celeste: {
    id: 'leviata_celeste',
    name: 'Chefe · Leviatã Celeste',
    isBoss: true,
    maxHp: 370,
    baseAttack: 33,
    telegraphPattern: ['Onda de Nuvem (33 de dano)', 'Trovão Ascendente (+95% dano — defenda ou interrompa!)'],
    chargedMultiplier: 1.95,
  },
  sentinela_eco: {
    id: 'sentinela_eco',
    name: 'Sentinela do Eco',
    isBoss: false,
    maxHp: 235,
    baseAttack: 29,
    telegraphPattern: ['Réplica Rúnica (29 de dano)', 'Pulso de Retorno (+75% dano no próximo turno)'],
    chargedMultiplier: 1.75,
  },
  dragao_paragrafo: {
    id: 'dragao_paragrafo',
    name: 'Chefe · Dragão do Último Parágrafo',
    isBoss: true,
    maxHp: 400,
    baseAttack: 34,
    telegraphPattern: ['Chama de Glifos (34 de dano)', 'Ponto Final Dracônico (+100% dano — quebre a carga!)'],
    chargedMultiplier: 2.0,
  },
};

export const RPG_CHAPTERS: readonly RpgChapter[] = [
  {
    id: 'cap-01',
    index: 0,
    title: 'Capítulo 1 · Clareira dos Escribas',
    questId: 'missao-clareira',
    questTitle: 'Restaurar o Marco dos Escribas',
    questSummary: 'Explore a clareira, derrote o Lobo de Tinta e vença o Guardião da Ferrugem.',
    rewardXp: 75,
    rewardCrystals: 18,
    areas: [
      {
        id: 'cap1-acampamento',
        title: 'Acampamento Inicial',
        kind: 'missao',
        description: 'Aceite a missão do Cronista para restaurar os marcos de digitação da clareira.',
      },
      {
        id: 'cap1-trilha',
        title: 'Trilha do Pinhal',
        kind: 'exploracao',
        description: 'Inspecione pegadas antigas e recupere +20 HP antes do encontro.',
      },
      {
        id: 'cap1-combate',
        title: 'Bosque Cinzento',
        kind: 'combate',
        description: 'Um Lobo de Tinta bloqueia a passagem entre as pedras.',
        enemyId: 'lobo_tinta',
      },
      {
        id: 'cap1-chefe',
        title: 'Forja Silenciada (Chefe)',
        kind: 'chefe',
        description: 'O Guardião da Ferrugem alterna golpes simples e um ataque carregado legível.',
        enemyId: 'guardiao_ferrugem',
      },
    ],
  },
  {
    id: 'cap-02',
    index: 1,
    title: 'Capítulo 2 · Serra das Brumas',
    questId: 'missao-serra',
    questTitle: 'Desbloquear o Farol da Serra',
    questSummary: 'Atravesse as ruínas de granito e derrote o Arconte da Bruma.',
    rewardXp: 105,
    rewardCrystals: 24,
    areas: [
      {
        id: 'cap2-posto',
        title: 'Posto da Neblina',
        kind: 'missao',
        description: 'Receba o mapa da serra e prepare suas habilidades desbloqueadas.',
      },
      {
        id: 'cap2-combate-1',
        title: 'Ponte de Granito',
        kind: 'combate',
        description: 'Uma Sentinela de Pedra protege o arco principal.',
        enemyId: 'sentinela_pedra',
      },
      {
        id: 'cap2-combate-2',
        title: 'Mirante dos Ventos',
        kind: 'combate',
        description: 'Um Corvo dos Ecos mergulha das nuvens.',
        enemyId: 'corvo_eco',
      },
      {
        id: 'cap2-chefe',
        title: 'Farol da Serra (Chefe)',
        kind: 'chefe',
        description: 'O Arconte da Bruma telegrafa sua Teia de Silêncio a cada segundo turno.',
        enemyId: 'arconte_bruma',
      },
    ],
  },
  {
    id: 'cap-03',
    index: 2,
    title: 'Capítulo 3 · Cidadela dos Glifos',
    questId: 'missao-cidadela',
    questTitle: 'Forjar a Harmonia do Códice',
    questSummary: 'Enfrente a guarda central e supere o Titã do Alfabeto Partido.',
    rewardXp: 125,
    rewardCrystals: 28,
    areas: [
      {
        id: 'cap3-portao',
        title: 'Pátio dos Arcos',
        kind: 'missao',
        description: 'Aceite a missão para reequilibrar os pilares do Códice.',
      },
      {
        id: 'cap3-biblioteca',
        title: 'Galeria Silenciosa',
        kind: 'exploracao',
        description: 'Reúna energia rúnica nas estantes antigas (+20 HP).',
      },
      {
        id: 'cap3-chefe',
        title: 'Sala do Códice (Chefe)',
        kind: 'chefe',
        description: 'O Titã do Alfabeto Partido exige precisão constante e leitura do padrão carregado.',
        enemyId: 'golem_alfabeto',
      },
    ],
  },
  {
    id: 'cap-04',
    index: 3,
    title: 'Capítulo 4 · Raízes Subterrâneas',
    questId: 'missao-raizes',
    questTitle: 'Purificar as Galerias Profundas',
    questSummary: 'Desça às cavernas de seiva e derrote a Hidra das Raízes.',
    rewardXp: 135,
    rewardCrystals: 34,
    areas: [
      {
        id: 'cap4-entrada',
        title: 'Portal das Raízes',
        kind: 'missao',
        description: 'Aceite a missão da Guardiã Botânica para conter o Espectro das Raízes.',
      },
      {
        id: 'cap4-combate',
        title: 'Salão da Seiva Fria',
        kind: 'combate',
        description: 'O Espectro das Raízes protege as comportas de orvalho.',
        enemyId: 'espectro_raiz',
      },
      {
        id: 'cap4-abrigo',
        title: 'Fonte Luminosa',
        kind: 'exploracao',
        description: 'Descanse junto às folhas luminescentes (+20 HP).',
      },
      {
        id: 'cap4-chefe',
        title: 'Câmara da Hidra (Chefe)',
        kind: 'chefe',
        description: 'A Hidra das Raízes prepara ataques sísmicos previsíveis.',
        enemyId: 'hidra_raizes',
      },
    ],
  },
  {
    id: 'cap-05',
    index: 4,
    title: 'Capítulo 5 · Copa Celestial',
    questId: 'missao-copa',
    questTitle: 'Despertar a Árvore Matriz',
    questSummary: 'Escale o topo da grande árvore e enfrente o Monarca da Folhagem Sombria.',
    rewardXp: 150,
    rewardCrystals: 40,
    areas: [
      {
        id: 'cap5-mirante',
        title: 'Observatório dos Frutos',
        kind: 'missao',
        description: 'Inicie a ascensão final usando todas as habilidades desbloqueadas.',
      },
      {
        id: 'cap5-combate',
        title: 'Ponte de Âmbar',
        kind: 'combate',
        description: 'Uma Sentinela da Copa Alta guarda o caminho até o trono verde.',
        enemyId: 'guardiao_seiva',
      },
      {
        id: 'cap5-chefe',
        title: 'Trono da Copa Matriz (Chefe Final)',
        kind: 'chefe',
        description: 'O Monarca da Folhagem Sombria alterna golpes rúnicos e tempestades carregadas.',
        enemyId: 'monarca_folhagem',
      },
    ],
  },
  {
    id: 'cap-06',
    index: 5,
    title: 'Capítulo 6 · Arquivo das Marés de Tinta',
    questId: 'missao-arquivo-mares',
    questTitle: 'Recuperar o Atlas Submerso',
    questSummary: 'Atravesse o arquivo inundado e convença a Curadora do Silêncio a devolver as páginas perdidas.',
    rewardXp: 105,
    rewardCrystals: 24,
    areas: [
      {
        id: 'cap6-registro',
        title: 'Registro das Correntes',
        kind: 'missao',
        description: 'A arquivista Nara entrega um mapa incompleto e pede que você recupere o Atlas Submerso.',
      },
      {
        id: 'cap6-estantes',
        title: 'Estantes Alagadas',
        kind: 'exploracao',
        description: 'Recolha páginas à deriva e recupere +20 HP antes de entrar na galeria.',
      },
      {
        id: 'cap6-galeria',
        title: 'Galeria de Papiro',
        kind: 'combate',
        description: 'Uma Aranha de Pergaminho prende as passagens em teias de tinta viva.',
        enemyId: 'aranha_pergaminho',
      },
      {
        id: 'cap6-chefe',
        title: 'Cofre das Páginas Mudas (Chefe)',
        kind: 'chefe',
        description: 'A Curadora do Silêncio sela seus ataques em padrões rítmicos; leia a carga e interrompa-a.',
        enemyId: 'curadora_silencio',
      },
    ],
  },
  {
    id: 'cap-07',
    index: 6,
    title: 'Capítulo 7 · Deserto das Engrenagens',
    questId: 'missao-deserto-engrenagens',
    questTitle: 'Reativar o Relógio das Dunas',
    questSummary: 'Cruze o deserto mecânico e vença o Cronarca antes que o relógio apague a rota.',
    rewardXp: 115,
    rewardCrystals: 28,
    areas: [
      {
        id: 'cap7-oasis',
        title: 'Oásis dos Ponteiros',
        kind: 'missao',
        description: 'A cartógrafa Imani mostra a engrenagem parada que mantém as dunas em movimento.',
      },
      {
        id: 'cap7-dunas',
        title: 'Dunas de Latão',
        kind: 'exploracao',
        description: 'Siga as marcas metálicas entre as tempestades e recupere +20 HP no abrigo de lona.',
      },
      {
        id: 'cap7-caravana',
        title: 'Caravana Desmontada',
        kind: 'combate',
        description: 'Um Escaravelho de Cobre protege as peças necessárias para religar o relógio.',
        enemyId: 'escaravelho_cobre',
      },
      {
        id: 'cap7-observatorio',
        title: 'Observatório das Areias (Chefe)',
        kind: 'chefe',
        description: 'O Cronarca das Dunas alterna golpes de precisão e marés carregadas de areia.',
        enemyId: 'cronarca_areia',
      },
    ],
  },
  {
    id: 'cap-08',
    index: 7,
    title: 'Capítulo 8 · Abismo dos Ecos',
    questId: 'missao-abismo-ecos',
    questTitle: 'Silenciar a Câmara Ressonante',
    questSummary: 'Desça por cavernas de cristal e interrompa a repetição que desperta o Basilisco.',
    rewardXp: 125,
    rewardCrystals: 32,
    areas: [
      {
        id: 'cap8-entrada',
        title: 'Fenda dos Sussurros',
        kind: 'missao',
        description: 'O geólogo Téo pede ajuda para encontrar a origem dos ecos que racham a montanha.',
      },
      {
        id: 'cap8-corredor',
        title: 'Corredor Prismático',
        kind: 'exploracao',
        description: 'Encontre a câmara de ar entre os cristais e recupere +20 HP antes da descida final.',
      },
      {
        id: 'cap8-caverna',
        title: 'Caverna das Vozes Repetidas',
        kind: 'combate',
        description: 'Um Morcego de Cristal usa os reflexos sonoros para confundir seus movimentos.',
        enemyId: 'morcego_cristal',
      },
      {
        id: 'cap8-basilisco',
        title: 'Câmara Ressonante (Chefe)',
        kind: 'chefe',
        description: 'O Basilisco dos Ecos devolve cada ataque; varie as habilidades e quebre sua carga.',
        enemyId: 'basilisco_eco',
      },
    ],
  },
  {
    id: 'cap-09',
    index: 8,
    title: 'Capítulo 9 · Arquipélago Celeste',
    questId: 'missao-arquipelago-celeste',
    questTitle: 'Reconectar as Ilhas do Vento',
    questSummary: 'Una as ilhas flutuantes e enfrente o Leviatã que guarda a nascente das nuvens.',
    rewardXp: 140,
    rewardCrystals: 36,
    areas: [
      {
        id: 'cap9-docas',
        title: 'Docas Suspensas',
        kind: 'missao',
        description: 'A piloto Sol apresenta a rota entre ilhas e pede que você reacenda os faróis aéreos.',
      },
      {
        id: 'cap9-ilhas',
        title: 'Jardins Flutuantes',
        kind: 'exploracao',
        description: 'Atravesse pontes de cipó entre as ilhas e recupere +20 HP no jardim de altitude.',
      },
      {
        id: 'cap9-nuvens',
        title: 'Nuvem de Tempestade',
        kind: 'combate',
        description: 'Uma Raia da Tempestade bloqueia o farol com descargas que seguem um padrão legível.',
        enemyId: 'raia_tempestade',
      },
      {
        id: 'cap9-nascente',
        title: 'Nascente do Zênite (Chefe)',
        kind: 'chefe',
        description: 'O Leviatã Celeste ergue ondas de nuvens e prepara trovões de grande alcance.',
        enemyId: 'leviata_celeste',
      },
    ],
  },
  {
    id: 'cap-10',
    index: 9,
    title: 'Capítulo 10 · Santuário do Último Parágrafo',
    questId: 'missao-ultimo-paragrafo',
    questTitle: 'Escrever o Desfecho da Árvore Matriz',
    questSummary: 'Atravesse o santuário das histórias e restaure o capítulo final da Árvore Matriz.',
    rewardXp: 150,
    rewardCrystals: 40,
    areas: [
      {
        id: 'cap10-mapa',
        title: 'Mapa das Histórias',
        kind: 'missao',
        description: 'A Cronista reúne os mapas recuperados e confia a você a última página em branco.',
      },
      {
        id: 'cap10-passagem',
        title: 'Passagem dos Ecos',
        kind: 'exploracao',
        description: 'Relembre os sinais das viagens anteriores e recupere +20 HP na câmara de pausa.',
      },
      {
        id: 'cap10-vestibulo',
        title: 'Vestíbulo das Réplicas',
        kind: 'combate',
        description: 'A Sentinela do Eco imita o ritmo dos heróis; alterne ataques e defesas com precisão.',
        enemyId: 'sentinela_eco',
      },
      {
        id: 'cap10-desfecho',
        title: 'Página Final (Chefe)',
        kind: 'chefe',
        description: 'O Dragão do Último Parágrafo reúne glifos antigos em uma carga que pode ser interrompida.',
        enemyId: 'dragao_paragrafo',
      },
    ],
  },
];

const RPG_DIFFICULTY_SCALE: Record<
  RpgDifficulty,
  { enemyHpMult: number; enemyDmgMult: number; playerHpBonus: number; label: string }
> = {
  acessivel: { enemyHpMult: 0.78, enemyDmgMult: 0.72, playerHpBonus: 30, label: 'Acessível' },
  aventura: { enemyHpMult: 1.0, enemyDmgMult: 1.0, playerHpBonus: 0, label: 'Aventura' },
  heroico: { enemyHpMult: 1.25, enemyDmgMult: 1.22, playerHpBonus: -10, label: 'Heroico' },
};

export function getRpgDifficultyMeta(diff: RpgDifficulty) {
  return RPG_DIFFICULTY_SCALE[diff];
}

export function createInitialRpgProgress(): RpgProgressSnapshot {
  return {
    selectedClass: 'guerreiro',
    difficulty: 'aventura',
    chapterIndex: 0,
    areaIndex: 0,
    xpTotal: 0,
    unlockedSkills: [
      'guerreiro-corte',
      'guerreiro-escudo',
      'mago-centelha',
      'mago-prisma',
      'arqueiro-flecha',
      'arqueiro-esquiva',
    ],
    completedQuests: [],
    defeatedBosses: [],
    bestWpm: 0,
    bestAccuracy: 0,
    revision: 1,
  };
}

export function unlockedSkillIdsForXp(classId: RpgClassId, xpTotal: number): string[] {
  return RPG_CLASSES[classId].skills
    .filter((s) => xpTotal >= s.unlockXp)
    .map((s) => s.id);
}

/**
 * Precisão controla o resultado da ação; velocidade (WPM) oferece apenas um bônus limitado (0% a +20%)
 * para jamais punir iniciantes que digitam devagar com cuidado.
 */
export function resolveRpgSkillTurn(params: {
  skill: RpgSkill;
  accuracy: number;
  wpm: number;
  enemyCharging: boolean;
}): {
  outcomeTier: 'falha' | 'normal' | 'preciso' | 'critico';
  damageDealt: number;
  guardMitigation: number;
  brokeCharge: boolean;
  speedBonusPct: number;
  summary: string;
} {
  const accuracy = Math.max(0, Math.min(100, params.accuracy));
  const wpm = Math.max(0, params.wpm);

  // Speed bonus is strictly capped at +20% and never penalizes below 0%
  const speedBonusPct = Math.min(20, Math.floor(Math.max(0, wpm - 18) / 3));

  let accMult = 1.0;
  let outcomeTier: 'falha' | 'normal' | 'preciso' | 'critico' = 'normal';

  if (accuracy < 70) {
    accMult = 0.45;
    outcomeTier = 'falha';
  } else if (accuracy < 90) {
    accMult = 0.9;
    outcomeTier = 'normal';
  } else if (accuracy < 100) {
    accMult = 1.15;
    outcomeTier = 'preciso';
  } else {
    accMult = 1.3;
    outcomeTier = 'critico';
  }

  const speedFactor = 1 + speedBonusPct / 100;
  const damageDealt = Math.round(params.skill.basePower * accMult * speedFactor);
  const guardMitigation =
    outcomeTier === 'falha'
      ? Math.round(params.skill.guardMitigation * 50) / 100
      : params.skill.guardMitigation;

  const brokeCharge =
    params.enemyCharging && params.skill.breaksBossCharge && accuracy >= 80;

  const summary =
    outcomeTier === 'critico'
      ? `Precisão perfeita (100%)! ${params.skill.name} causou ${damageDealt} de dano (+${speedBonusPct}% bônus de ritmo).`
      : outcomeTier === 'preciso'
        ? `Alta precisão (${accuracy}%). ${params.skill.name} causou ${damageDealt} de dano.`
        : outcomeTier === 'normal'
          ? `Acerto estável (${accuracy}%). ${params.skill.name} aplicou ${damageDealt} de dano.`
          : `Precisão baixa (${accuracy}%). Golpe parcial com ${damageDealt} de dano.`;

  return {
    outcomeTier,
    damageDealt,
    guardMitigation,
    brokeCharge,
    speedBonusPct,
    summary,
  };
}
