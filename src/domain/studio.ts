import type { StudioProject } from './types.ts';

export interface CodingChallenge {
  id: string;
  language: 'Rust' | 'TypeScript' | 'SQL' | 'Astro' | 'Python';
  title: string;
  description: string;
  difficulty: 'iniciante' | 'intermediario' | 'avancado';
  code: string;
}

export const CODING_CHALLENGES: readonly CodingChallenge[] = [
  {
    id: 'rust-axum-health',
    language: 'Rust',
    title: 'Handler Axum com Revisão de Snapshot',
    description: 'Retorne o estado de saúde sem expor detalhes internos.',
    difficulty: 'iniciante',
    code: `pub async fn health() -> Json<HealthStatus> {\n    Json(HealthStatus { status: "ok", revision: 1 })\n}`,
  },
  {
    id: 'rust-tokio-channel',
    language: 'Rust',
    title: 'Canal Assíncrono com Tokio MPSC',
    description: 'Gerencie fila de mensagens entre tarefas com segurança de tipos.',
    difficulty: 'intermediario',
    code: `let (tx, mut rx) = mpsc::channel::<TypingMetric>(64);\ntokio::spawn(async move {\n    while let Some(m) = rx.recv().await {\n        persist_aggregate(&m).await;\n    }\n});`,
  },
  {
    id: 'rust-pattern-match',
    language: 'Rust',
    title: 'Enum e Pattern Matching Exaustivo',
    description: 'Decodifique eventos de tecla e comandos do simulador.',
    difficulty: 'intermediario',
    code: `match input_event {\n    KeyEvent::Char(c) if c.is_alphabetic() => handle_glyph(c),\n    KeyEvent::Enter => submit_buffer(),\n    _ => ignore_input(),\n}`,
  },
  {
    id: 'ts-solid-signal',
    language: 'TypeScript',
    title: 'Sinal e Memo Reativo no Solid 2.0',
    description: 'Separe cálculo reativo de efeitos colaterais.',
    difficulty: 'iniciante',
    code: `const [wpm, setWpm] = createSignal(42);\nconst faixa = createMemo(() => (wpm() >= 60 ? "fluente" : "treino"));`,
  },
  {
    id: 'ts-discriminated-union',
    language: 'TypeScript',
    title: 'União Discriminada para Resultados',
    description: 'Modele estados de carregamento, sucesso e erro sem tipos ambíguos.',
    difficulty: 'intermediario',
    code: `type AsyncState<T> =\n  | { status: "carregando" }\n  | { status: "sucesso"; data: T }\n  | { status: "erro"; message: string };`,
  },
  {
    id: 'ts-generic-repo',
    language: 'TypeScript',
    title: 'Interface Genérica de Repositório',
    description: 'Contrato abstrato para persistência idempotente.',
    difficulty: 'avancado',
    code: `export interface Repository<T, ID> {\n  findById(id: ID): Promise<T | null>;\n  saveIdempotent(entity: T, key: string): Promise<T>;\n}`,
  },
  {
    id: 'sql-idempotent-key',
    language: 'SQL',
    title: 'Chave de Idempotência no PostgreSQL',
    description: 'Garanta que mutações repetidas não dupliquem recompensas.',
    difficulty: 'iniciante',
    code: `INSERT INTO idempotency_keys (user_id, key_hash, response_rev)\nVALUES ($1, $2, $3)\nON CONFLICT (user_id, key_hash) DO NOTHING;`,
  },
  {
    id: 'sql-cte-rank',
    language: 'SQL',
    title: 'Ranking com CTE e Window Function',
    description: 'Classifique velocidades mantendo privacidade de keylogs.',
    difficulty: 'intermediario',
    code: `WITH ranked_scores AS (\n  SELECT user_id, best_wpm,\n         DENSE_RANK() OVER (ORDER BY best_wpm DESC) AS posicao\n  FROM player_stats\n)\nSELECT * FROM ranked_scores WHERE posicao <= 10;`,
  },
  {
    id: 'sql-rls-policy',
    language: 'SQL',
    title: 'Política RLS para Contas de Menores',
    description: 'Restrinja visibilidade de salas privadas com segurança no banco.',
    difficulty: 'avancado',
    code: `CREATE POLICY room_privacy_policy ON rooms\nFOR SELECT USING (\n  mode = 'public' OR\n  created_by = auth.uid() OR\n  auth.uid() = ANY(allowed_member_ids)\n);`,
  },
  {
    id: 'astro-island-lazy',
    language: 'Astro',
    title: 'Hidratação Seletiva de Ilha Interativa',
    description: 'Hidrate componentes pesados apenas quando visíveis.',
    difficulty: 'iniciante',
    code: `<StudioEditor client:visible initialMode="2d" />`,
  },
  {
    id: 'astro-endpoint-json',
    language: 'Astro',
    title: 'Endpoint de API Server-Side no Astro',
    description: 'Rota JSON protegida com cabeçalhos de segurança.',
    difficulty: 'intermediario',
    code: `export const POST: APIRoute = async ({ request }) => {\n  const payload = await request.json();\n  return new Response(JSON.stringify({ status: "ok" }), {\n    headers: { "Content-Type": "application/json" },\n  });\n};`,
  },
  {
    id: 'python-context-manager',
    language: 'Python',
    title: 'Gerenciador de Contexto com Type Hints',
    description: 'Garanta fechamento seguro de conexões em scripts auxiliares.',
    difficulty: 'intermediario',
    code: `from contextlib import asynccontextmanager\n\n@asynccontextmanager\nasync def transaction_scope(pool):\n    conn = await pool.acquire()\n    try:\n        yield conn\n    finally:\n        await pool.release(conn)`,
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
