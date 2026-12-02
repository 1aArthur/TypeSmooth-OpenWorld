import type { BookProgressRecord, JourneyCompletion, StageProgressRecord } from './types.ts';

export interface BosqueAchievement {
  id: string;
  title: string;
  description: string;
  unlocked: boolean;
  progressText: string;
  category: 'jornada' | 'jardim' | 'viveiro' | 'rpg' | 'corrida' | 'livros';
}

export interface MasterySummaryInput {
  journeyCompletions: Record<string, JourneyCompletion>;
  bookProgress: Record<string, BookProgressRecord>;
  gardenProgress: StageProgressRecord;
  nurseryProgress: StageProgressRecord;
  rpgXpTotal: number;
  rpgDefeatedBosses: string[];
  raceBestScores: Array<{ mapId: string; wpm: number; rank: number; isBotMatch: boolean }>;
  speedBestWpm: number;
}

export function computeRpgHeroLevel(xpTotal: number): {
  level: number;
  currentLevelXp: number;
  nextLevelXp: number;
  progressPct: number;
} {
  const safeXp = Math.max(0, Math.floor(xpTotal));
  const level = Math.min(10, 1 + Math.floor(safeXp / 65));
  const floorXp = (level - 1) * 65;
  const nextLevelXp = level >= 10 ? floorXp : level * 65;
  const span = Math.max(1, nextLevelXp - floorXp);
  const progressPct =
    level >= 10 ? 100 : Math.min(100, Math.round(((safeXp - floorXp) / span) * 100));
  return {
    level,
    currentLevelXp: safeXp,
    nextLevelXp,
    progressPct,
  };
}

export function computeBosqueAchievements(input: MasterySummaryInput): BosqueAchievement[] {
  const journeyCount = Object.keys(input.journeyCompletions).length;
  const gardenCleared = input.gardenProgress.completedStages.length;
  const nurseryCleared = input.nurseryProgress.completedStages.length;
  const bossesCleared = input.rpgDefeatedBosses.length;
  const chaptersCompleted = Object.values(input.bookProgress).reduce(
    (sum, b) => sum + b.completedChapters.length,
    0
  );
  const raceWins = input.raceBestScores.filter((r) => r.rank === 1).length;

  return [
    {
      id: 'badge-semente-jornada',
      title: 'Primeiro Broto',
      description: 'Conclua 5 níveis na Jornada de Digitação.',
      unlocked: journeyCount >= 5,
      progressText: `${Math.min(journeyCount, 5)}/5 níveis`,
      category: 'jornada',
    },
    {
      id: 'badge-mestre-trilhas',
      title: 'Guardião das 55 Árvores',
      description: 'Complete pelo menos 25 níveis nas 11 trilhas.',
      unlocked: journeyCount >= 25,
      progressText: `${Math.min(journeyCount, 25)}/25 níveis`,
      category: 'jornada',
    },
    {
      id: 'badge-jardim-fases',
      title: 'Arquiteto do Jardim',
      description: 'Conclua 3 fases da Trilha Jardim de Glifos.',
      unlocked: gardenCleared >= 3,
      progressText: `${Math.min(gardenCleared, 3)}/3 fases`,
      category: 'jardim',
    },
    {
      id: 'badge-viveiro-fases',
      title: 'Protetor da Estufa',
      description: 'Conclua 3 fases em Guardiões do Viveiro.',
      unlocked: nurseryCleared >= 3,
      progressText: `${Math.min(nurseryCleared, 3)}/3 fases`,
      category: 'viveiro',
    },
    {
      id: 'badge-rpg-chefes',
      title: 'Caçador de Glifos',
      description: 'Derrote 3 chefes no Type RPG Fight.',
      unlocked: bossesCleared >= 3,
      progressText: `${Math.min(bossesCleared, 3)}/3 chefes`,
      category: 'rpg',
    },
    {
      id: 'badge-leitor-classico',
      title: 'Cronista Literário',
      description: 'Conclua 2 capítulos em Livros em Domínio Público.',
      unlocked: chaptersCompleted >= 2,
      progressText: `${Math.min(chaptersCompleted, 2)}/2 capítulos`,
      category: 'livros',
    },
    {
      id: 'badge-piloto-bosque',
      title: 'Vento na Pista',
      description: 'Vença uma corrida em qualquer um dos 5 mapas.',
      unlocked: raceWins >= 1,
      progressText: `${Math.min(raceWins, 1)}/1 vitória`,
      category: 'corrida',
    },
  ];
}
