import type { ReplaySample, SpeedDifficulty, TypingMetrics } from './types.ts';

export function calculateWpm(correctChars: number, elapsedMs: number): number {
  if (elapsedMs <= 0 || correctChars <= 0) return 0;
  const minutes = Math.max(elapsedMs / 60000, 1 / 60);
  return Math.round(correctChars / 5 / minutes);
}

export function calculateAccuracy(correctChars: number, totalTypedChars: number): number {
  if (totalTypedChars <= 0) return 100;
  const pct = (correctChars / totalTypedChars) * 100;
  return Math.max(0, Math.min(100, Math.round(pct)));
}

export function evaluateTypingProgress(
  target: string,
  typed: string,
  elapsedMs: number,
  cumulativeErrors: number
): TypingMetrics {
  let correctChars = 0;
  const len = Math.min(target.length, typed.length);
  for (let i = 0; i < len; i++) {
    if (typed[i] === target[i]) {
      correctChars++;
    }
  }
  const activeErrors = len - correctChars;
  const errorChars = Math.max(cumulativeErrors, activeErrors);
  const totalTyped = Math.max(typed.length, correctChars + errorChars);
  const wpm = calculateWpm(correctChars, elapsedMs);
  const rawWpm = calculateWpm(typed.length, elapsedMs);
  const accuracy = calculateAccuracy(correctChars, totalTyped);
  const completed = typed.length >= target.length && typed === target;

  return {
    wpm,
    rawWpm,
    accuracy,
    correctChars,
    errorChars,
    totalChars: target.length,
    elapsedMs: Math.max(0, Math.round(elapsedMs)),
    completed,
  };
}

const WORD_BANKS: Record<SpeedDifficulty, string[]> = {
  iniciante: [
    'casa', 'sala', 'fala', 'livro', 'mesa', 'porta', 'janela', 'vento',
    'chuva', 'folha', 'tempo', 'ritmo', 'tecla', 'dedo', 'canto', 'papel',
    'luz', 'mar', 'sol', 'flor', 'caminho', 'amigo', 'calma', 'verde',
  ],
  intermediario: [
    'precisão', 'atenção', 'cadência', 'teclado', 'estação', 'aprendizado',
    'equilíbrio', 'memória', 'horizonte', 'coragem', 'estratégia', 'jardim',
    'corrida', 'projeto', 'melodia', 'escrita', 'fluência', 'progresso',
    'constância', 'desafio', 'pontuação', 'energia', 'cristal', 'vitória',
  ],
  avancado: [
    'responsabilidade', 'sincronização', 'interoperabilidade', 'desenvolvimento',
    'arquitetura', 'resiliência', 'privacidade', 'autenticação', 'determinístico',
    'otimização', 'desempenho', 'acessibilidade', 'concorrência', 'idempotência',
    'observabilidade', 'modularidade', 'ortogonalidade', 'consistência',
  ],
  codigo: [
    'const', 'return', 'match', 'Result<T,', 'E>', 'async', 'await', 'struct',
    'impl', 'pub fn', 'CREATE TABLE', 'SELECT', 'WHERE', '=>', '===',
    'createSignal(0)', 'createMemo(()', 'Vec<String>', 'Option<u32>', 'sqlx::query!',
  ],
};

export function generateRandomLines(
  difficulty: SpeedDifficulty,
  lineCount = 3,
  wordsPerLine = 9,
  rng: () => number = Math.random
): string[] {
  const bank = WORD_BANKS[difficulty];
  const lines: string[] = [];
  for (let l = 0; l < lineCount; l++) {
    const words: string[] = [];
    for (let w = 0; w < wordsPerLine; w++) {
      const idx = Math.floor(rng() * bank.length);
      words.push(bank[idx]);
    }
    lines.push(words.join(' '));
  }
  return lines;
}

export function buildReplayTimeline(samples: ReplaySample[]): {
  peakWpm: number;
  avgWpm: number;
  minAccuracy: number;
  durationMs: number;
} {
  if (samples.length === 0) {
    return { peakWpm: 0, avgWpm: 0, minAccuracy: 100, durationMs: 0 };
  }
  let peakWpm = 0;
  let wpmSum = 0;
  let minAccuracy = 100;
  let durationMs = 0;
  for (const s of samples) {
    if (s.wpm > peakWpm) peakWpm = s.wpm;
    wpmSum += s.wpm;
    if (s.accuracy < minAccuracy) minAccuracy = s.accuracy;
    if (s.elapsedMs > durationMs) durationMs = s.elapsedMs;
  }
  return {
    peakWpm,
    avgWpm: Math.round(wpmSum / samples.length),
    minAccuracy,
    durationMs,
  };
}
