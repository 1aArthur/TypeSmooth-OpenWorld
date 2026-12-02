import type { BookWork } from './types.ts';

export const PUBLIC_DOMAIN_BOOKS: readonly BookWork[] = [
  {
    id: 'dom-casmurro',
    title: 'Dom Casmurro',
    author: 'Machado de Assis',
    year: 1899,
    difficulty: 'Intermediário',
    chapters: [
      {
        id: 'dc-cap-01',
        title: 'Capítulo I · Do Título',
        excerpt:
          'Uma noite destas, vindo da cidade para o Engenho Novo, encontrei no trem da Central um rapaz aqui do bairro, que eu conheço de vista e de chapéu.',
      },
      {
        id: 'dc-cap-02',
        title: 'Capítulo II · Do Livro',
        excerpt:
          'Agora que expliquei o título, passo a escrever o livro. Antes disso, porém, digamos os motivos que me põem a pena na mão.',
      },
      {
        id: 'dc-cap-03',
        title: 'Capítulo III · A Denúncia',
        excerpt:
          'Ia a entrar na sala de visitas, quando ouvi proferir o meu nome e escondi-me atrás da porta. A casa era a da Rua de Matacavalos.',
      },
    ],
  },
  {
    id: 'bras-cubas',
    title: 'Memórias Póstumas de Brás Cubas',
    author: 'Machado de Assis',
    year: 1881,
    difficulty: 'Avançado',
    chapters: [
      {
        id: 'bc-cap-01',
        title: 'Capítulo I · Óbito do Autor',
        excerpt:
          'Algum tempo hesitei se devia abrir estas memórias pelo princípio ou pelo fim, isto é, se poria em primeiro lugar o meu nascimento ou a minha morte.',
      },
      {
        id: 'bc-cap-02',
        title: 'Capítulo II · O Emplasto',
        excerpt:
          'Com efeito, um dia de manhã, estando a passear na chácara, pendurou-se-me uma ideia no trapézio que eu tinha no cérebro.',
      },
    ],
  },
  {
    id: 'o-guarani',
    title: 'O Guarani',
    author: 'José de Alencar',
    year: 1857,
    difficulty: 'Iniciante',
    chapters: [
      {
        id: 'og-cap-01',
        title: 'Capítulo I · Cenário',
        excerpt:
          'De um dos cabeços da Serra dos Órgãos desliza um fio de água que se dirige para o norte, e engrossado com os mananciais forma um rio.',
      },
      {
        id: 'og-cap-02',
        title: 'Capítulo II · Lealdade',
        excerpt:
          'A casa erguida sobre o rochedo dominava todo o vale verde, onde a neblina da madrugada ainda repousava entre as copas.',
      },
    ],
  },
  {
    id: 'policarpo-quaresma',
    title: 'Triste Fim de Policarpo Quaresma',
    author: 'Lima Barreto',
    year: 1915,
    difficulty: 'Intermediário',
    chapters: [
      {
        id: 'pq-cap-01',
        title: 'Capítulo I · A Lição de Violão',
        excerpt:
          'Como de hábito, Policarpo Quaresma, mais conhecido por Major Quaresma, bateu em casa às quatro e quinze da tarde.',
      },
      {
        id: 'pq-cap-02',
        title: 'Capítulo II · O Sítio do Sossego',
        excerpt:
          'Pela manhã, o ar do campo trazia claridade aos cadernos de anotações sobre o solo, as sementes e as chuvas da estação.',
      },
    ],
  },
];
