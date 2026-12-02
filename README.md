# TypeSmooth-OpenWorld

Aplicação web em **português brasileiro (`pt-BR`)** para aprendizagem e prática de digitação com tema visual **verde pastel de árvores e frutos tipográficos**, teclas esculpidas por área e abas dedicadas: **Jornada de 55 níveis**, **Livros**, **Teste de Velocidade**, **Guardiões do Viveiro** (`/canteiro`, defesa de trilhas original), **Type RPG Fight** (`/rpg`, RPG solo por turnos), **Jardim de Glifos**, **Corrida** com cinco mapas e bots simulados claramente identificados, **CodingLab**, **Estúdio 2D/2.5D/3D** (com preview 3D lazy em Three.js), **Social** e **Catálogo Determinístico**.

## Stack

- **Frontend**: TypeScript, **Astro** (rotas e layout estático/seletivo), **Solid.js 2.0** (ilhas interativas), Tailwind CSS v4 e Three.js carregado sob demanda (`import()`).
- **Backend**: Monólito modular em **Rust estável**, **Tokio**, **Axum**, **SQLx** e **PostgreSQL** como fonte de verdade durável.
- **Cache/Efêmero**: **Redis/Valkey** apenas para rate limit, presença e fan-out efêmero em tempo real (sem armazenamento durável).

## Estrutura Principal

- `src/domain/`: regras puras determinísticas (Jornada, digitação, economia, privacidade/menores, Viveiro `/canteiro`, Type RPG Fight `/rpg`, Jardim, Corrida, Estúdio, CodingLab, Livros) e testes (`src/domain/domain.test.ts`).
- `src/pages/`: rotas Astro (`/`, `/jornada`, `/livros`, `/velocidade`, `/canteiro`, `/rpg`, `/jardim`, `/corrida`, `/estudio`, `/codinglab`, `/social`, `/loja`).
- `src/components/`: ilhas interativas Solid.js 2.0 e ícones SVG em tecla (`Icons.tsx`, `NavIcon.astro`, `HomeAreaTabs.tsx`, `NurseryApp.tsx`, `RpgApp.tsx`).
- `src/lib/`: cliente HTTP seguro (`api.ts`), separação explícita entre estado de demonstração local e saldo/posse oficial da conta (`store.ts`), e cena Three.js lazy (`studio3d.ts`).
- `backend/`: monólito modular Rust + migrations PostgreSQL (`backend/migrations/0001_initial_schema.sql`, `0002_games_and_rpg.sql`) + testes (`backend/tests/integration_tests.rs`).
- `docs/ARCHITECTURE.md`: contratos, fluxos de segurança/privacidade e checklist de produção.

## Configuração Local

1. Copie `.env.example` para `.env` e preencha credenciais locais sem jamais versionar segredos.
2. Frontend (porta `3000`):
   ```bash
   npm install
   npm run test
   npm run lint
   npm run build
   npm run dev
   ```
3. Backend Rust (quando `rustc`, `cargo`, PostgreSQL e Redis/Valkey estiverem disponíveis no host):
   ```bash
   cd backend
   cargo test
   # Com PostgreSQL e Redis ativos:
   DATABASE_URL=... REDIS_URL=... cargo test -- --ignored
   cargo run
   ```

## Notas Importantes de Ambiente e Escopo

- Sem servidor Rust/PostgreSQL/Redis em execução no ambiente atual, o frontend opera em **Modo Demonstração Local** (`local_sandbox`), claramente distinguido no cabeçalho da posse e do saldo oficiais sincronizados em servidor.
- **Sem conformidade legal prometida**: regras de faixa etária (`under18|adult`, autodeclarada e não verificada), isolamento de salas privadas, redação `Jogador #N` e retenção mínima de denúncias devem passar por avaliação jurídica de counsel brasileiro antes da publicação em produção.
