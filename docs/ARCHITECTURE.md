# Arquitetura e Contratos — TypeSmooth-OpenWorld

## 1. Monólito Modular Backend (`backend/src/`)

- **`modules/security.rs`**:
  - Autenticação por cookie `HttpOnly`, `Secure` (configurável em dev via `COOKIE_SECURE`), `SameSite=Lax`, com hash HMAC-SHA256 validado contra `sessions` (`revoked_at IS NULL AND expires_at > NOW()`).
  - Validação de `Origin` contra `ALLOWED_ORIGINS` e proteção CSRF (`X-CSRF-Token` comparado em tempo constante com `sessions.csrf_token`).
  - Rate limit por janela deslizante em Redis (`rl:<bucket>:<user_id>`).
  - Idempotência transacional via `X-Idempotency-Key` armazenado na tabela `idempotency_keys`.
- **`modules/auth.rs`**:
  - Fluxo Google OAuth 2.0 com PKCE (`S256`) e `state` em cookie `HttpOnly`.
  - Rotação limpa de sessão ao autenticar/trocar conta.
- **`modules/economy.rs`**:
  - Energia regenera no servidor a **1 por hora** até o teto **20**.
  - Boost manual 5× dura **30 minutos**, gera **1 energia a cada 12 minutos**, no máximo **+2**, não acumula, não excede o teto `20` e não se estende quando cheio.
  - Filas FIFO independentes para boosters de XP e cristais (`booster_queue`), aplicados apenas a ganhos positivos validados e sem multiplicação empilhada.
  - Catálogo determinístico produzido exclusivamente pela equipe (`COSMETIC_CATALOG`), sem upload UGC e sem caixas aleatórias. Compras ficam desabilitadas (`403`) para `under18`.
  - Contrato explícito `/api/garden/sessions` com `energyDebited: 0` para Jardim de Glifos e minijogos.
- **`modules/progress.rs`**:
  - `#[serde(deny_unknown_fields)]` em endpoints de mutação garantindo que **nunca sejam enviados ou persistidos texto digitado ou keylogs**, somente métricas agregadas (`wpm`, `accuracy`, `errorCount`, `stars`, posição de leitura).
  - `/api/rpg/progress` (`GET`/`PUT`) e `/api/games/sessions` (`POST`) sincronizam capítulos, classes (`guerreiro|mago|arqueiro`), habilidades desbloqueadas e recompensas determinísticas limitadas no servidor para **Type RPG Fight** e **Guardiões do Viveiro**, mantendo modo solo sem chat/multiplayer no RPG.
  - Projetos do Estúdio 2D/2.5D/3D exigem `visibility = 'private'` no schema e na camada de aplicação.
- **`modules/social.rs` e `modules/race_ws.rs`**:
  - Faixa etária estritamente `under18 | adult` (autodeclarada, `age_tier_verified = false`), sem idade exata ou data de nascimento.
  - `under18` não entra em salas públicas da Corrida/CodingLab (`403`) e tem chat 1:1 por emoji bloqueado (`403`).
  - Salas privadas validam amizade mútua `accepted` e ausência de `user_blocks` entre todos os participantes.
  - Chat da Corrida é puramente efêmero (`broadcast` em memória). Mensagens de adultos destinadas a destinatários `under18` são redigidas no servidor para `Jogador #N` com `text: null`, `senderId: null` e `senderPseudonym: null`.
  - `POST /api/social/blocks` persiste o bloqueio, remove amizades e publica em `revoke_tx` para derrubar WebSockets ativos imediatamente.
  - `POST /api/social/reports` registra apenas IDs, categoria e nota de contexto, mantendo zero histórico de chat.

## 2. Desempenho e Carregamento Sob Demanda

- O frontend Astro usa `client:load` somente na ilha ativa de cada rota; páginas de digitação e o Estúdio não carregam WebGL/Three.js no bundle inicial.
- `src/lib/studio3d.ts` é importado dinamicamente via `import('../lib/studio3d.ts')` apenas quando o usuário clica em **Preview 3D (Lazy)** no Estúdio.

## 3. Gates Pendentes Antes de Produção

1. Compilar e executar `cargo test` e `cargo test -- --ignored` em ambiente com `rustc`, `PostgreSQL` e `Redis/Valkey`.
2. Configurar TLS obrigatório em PostgreSQL (`sslmode=require`) e Redis (`rediss://` com ACL).
3. Registrar credenciais reais de Google OAuth e `SESSION_HMAC_SECRET` (>= 32 bytes aleatórios) no gerenciador de segredos.
4. Revisão jurídica com counsel brasileiro sobre coleta autodeclarada de faixa etária (`under18|adult`), moderação e retenção de denúncias.
