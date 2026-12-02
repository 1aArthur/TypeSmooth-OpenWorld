import type { StudioProject } from './types.ts';

export interface CodingChallenge {
  id: string;
  language: 'Rust' | 'TypeScript' | 'SQL' | 'Astro';
  title: string;
  description: string;
  code: string;
}

export const CODING_CHALLENGES: readonly CodingChallenge[] = [
  {
    id: 'rust-axum-health',
    language: 'Rust',
    title: 'Handler Axum com Revisão de Snapshot',
    description: 'Retorne o estado de saúde sem expor detalhes internos.',
    code: `pub async fn health() -> Json<HealthStatus> {\n    Json(HealthStatus { status: "ok", revision: 1 })\n}`,
  },
  {
    id: 'ts-solid-signal',
    language: 'TypeScript',
    title: 'Sinal e Memo Reativo no Solid 2.0',
    description: 'Separe cálculo reativo de efeitos colaterais.',
    code: `const [wpm, setWpm] = createSignal(42);\nconst faixa = createMemo(() => (wpm() >= 60 ? "fluente" : "treino"));`,
  },
  {
    id: 'sql-idempotent-key',
    language: 'SQL',
    title: 'Chave de Idempotência no PostgreSQL',
    description: 'Garanta que mutações repetidas não dupliquem recompensas.',
    code: `INSERT INTO idempotency_keys (user_id, key_hash, response_rev)\nVALUES ($1, $2, $3)\nON CONFLICT (user_id, key_hash) DO NOTHING;`,
  },
  {
    id: 'astro-island-lazy',
    language: 'Astro',
    title: 'Hidratação Seletiva de Ilha Interativa',
    description: 'Hidrate componentes pesados apenas quando visíveis.',
    code: `<StudioEditor client:visible initialMode="2d" />`,
  },
];

export function createDefaultStudioProject(): StudioProject {
  return {
    id: 'rascunho-privado-01',
    title: 'Praça dos Glifos (Rascunho Privado)',
    visibility: 'private',
    activeMode: '2d',
    updatedAt: new Date().toISOString(),
    revision: 1,
    blocks: [
      {
        id: 'blk-1',
        kind: 'pista',
        label: 'Avenida Central',
        x: 0,
        y: 0,
        z: 0,
        color: '#334155',
        scale: 1.4,
      },
      {
        id: 'blk-2',
        kind: 'torre',
        label: 'Torre Prisma',
        x: -1.8,
        y: 0,
        z: -1.2,
        color: '#1c6b3f',
        scale: 1.0,
      },
      {
        id: 'blk-3',
        kind: 'arvore',
        label: 'Ipê Rúnico',
        x: 1.9,
        y: 0,
        z: -0.9,
        color: '#059669',
        scale: 1.1,
      },
      {
        id: 'blk-4',
        kind: 'marco',
        label: 'Marco da Alvorada',
        x: 0,
        y: 0,
        z: -2.2,
        color: '#d97706',
        scale: 1.0,
      },
    ],
  };
}
