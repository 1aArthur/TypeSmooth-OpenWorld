-- TypeSmooth-OpenWorld — Migração Inicial Versionada (PostgreSQL)
-- Nunca armazena idade exata, data de nascimento, texto digitado, keylogs ou histórico de chat.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    google_sub TEXT UNIQUE NOT NULL,
    display_name TEXT NOT NULL CHECK (char_length(display_name) BETWEEN 2 AND 32),
    age_tier TEXT NOT NULL CHECK (age_tier IN ('under18', 'adult')),
    age_tier_self_declared BOOLEAN NOT NULL DEFAULT TRUE,
    age_tier_verified BOOLEAN NOT NULL DEFAULT FALSE,
    revision BIGINT NOT NULL DEFAULT 1,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash BYTEA UNIQUE NOT NULL,
    csrf_token TEXT NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_sessions_user_active ON sessions (user_id, expires_at) WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS player_economy (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    crystals BIGINT NOT NULL DEFAULT 100 CHECK (crystals >= 0),
    xp BIGINT NOT NULL DEFAULT 0 CHECK (xp >= 0),
    energy INT NOT NULL DEFAULT 14 CHECK (energy BETWEEN 0 AND 20),
    last_energy_regen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    manual_boost_active_until TIMESTAMPTZ,
    manual_boost_generated_count INT NOT NULL DEFAULT 0 CHECK (manual_boost_generated_count BETWEEN 0 AND 2),
    manual_boost_last_tick_at TIMESTAMPTZ,
    equipped_chassis TEXT NOT NULL DEFAULT 'chassis-brisa',
    equipped_paint TEXT NOT NULL DEFAULT 'paint-cobalto',
    equipped_wheels TEXT NOT NULL DEFAULT 'wheels-padrao',
    revision BIGINT NOT NULL DEFAULT 1,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS booster_queue (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('xp', 'crystals')),
    multiplier DOUBLE PRECISION NOT NULL CHECK (multiplier >= 1.0 AND multiplier <= 3.0),
    remaining_seconds INT NOT NULL CHECK (remaining_seconds >= 0),
    seq_order BIGINT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_booster_fifo ON booster_queue (user_id, kind, seq_order);

CREATE TABLE IF NOT EXISTS owned_cosmetics (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    cosmetic_id TEXT NOT NULL,
    acquired_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, cosmetic_id)
);

-- Jornada (55 níveis em 11 trilhas, preservando IDs e content_version)
CREATE TABLE IF NOT EXISTS journey_completions (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    level_id TEXT NOT NULL,
    content_version TEXT NOT NULL,
    best_wpm INT NOT NULL CHECK (best_wpm >= 0),
    best_accuracy INT NOT NULL CHECK (best_accuracy BETWEEN 0 AND 100),
    stars SMALLINT NOT NULL CHECK (stars BETWEEN 1 AND 3),
    completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, level_id)
);

-- Livros (apenas posição e métricas agregadas; nunca texto digitado)
CREATE TABLE IF NOT EXISTS book_progress (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    book_id TEXT NOT NULL,
    chapter_index INT NOT NULL CHECK (chapter_index >= 0),
    char_offset INT NOT NULL CHECK (char_offset >= 0),
    best_wpm INT NOT NULL CHECK (best_wpm >= 0),
    best_accuracy INT NOT NULL CHECK (best_accuracy BETWEEN 0 AND 100),
    completed_chapters TEXT[] NOT NULL DEFAULT '{}',
    revision BIGINT NOT NULL DEFAULT 1,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, book_id)
);

-- Teste de velocidade (apenas métricas agregadas; nunca keylogs)
CREATE TABLE IF NOT EXISTS speed_metrics (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    duration_sec INT NOT NULL CHECK (duration_sec IN (15, 30, 60, 120)),
    difficulty TEXT NOT NULL,
    wpm INT NOT NULL CHECK (wpm >= 0),
    accuracy INT NOT NULL CHECK (accuracy BETWEEN 0 AND 100),
    error_count INT NOT NULL CHECK (error_count >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_speed_metrics_user ON speed_metrics (user_id, created_at DESC);

-- Estúdio 2D/2.5D/3D (privado por padrão; sem publicação pública)
CREATE TABLE IF NOT EXISTS studio_projects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 80),
    visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility = 'private'),
    active_mode TEXT NOT NULL CHECK (active_mode IN ('2d', '2.5d', '3d')),
    scene_json JSONB NOT NULL,
    revision BIGINT NOT NULL DEFAULT 1,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_studio_owner ON studio_projects (owner_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS friendships (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    peer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status TEXT NOT NULL CHECK (status IN ('pending', 'accepted', 'following')),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, peer_id),
    CHECK (user_id <> peer_id)
);

CREATE TABLE IF NOT EXISTS user_blocks (
    blocker_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    blocked_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (blocker_id, blocked_id),
    CHECK (blocker_id <> blocked_id)
);

-- Denúncias armazenam somente IDs, categoria e contexto; nunca histórico de chat
CREATE TABLE IF NOT EXISTS safety_reports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reporter_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    target_user_id UUID,
    target_slot_number INT,
    room_id TEXT,
    category TEXT NOT NULL CHECK (category IN ('linguagem_impropria', 'assedio', 'trapaca', 'privacidade_menor')),
    context_note TEXT NOT NULL CHECK (char_length(context_note) BETWEEN 4 AND 280),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Rankings server-authoritative da Corrida
CREATE TABLE IF NOT EXISTS race_rankings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    map_id TEXT NOT NULL,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    wpm INT NOT NULL CHECK (wpm >= 0),
    duration_ms INT NOT NULL CHECK (duration_ms > 0),
    rank_position INT NOT NULL CHECK (rank_position >= 1),
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_race_rankings_map ON race_rankings (map_id, duration_ms ASC);

-- Idempotência para todas as mutações
CREATE TABLE IF NOT EXISTS idempotency_keys (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    endpoint TEXT NOT NULL,
    key_hash BYTEA NOT NULL,
    response_status SMALLINT NOT NULL,
    response_body JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, endpoint, key_hash)
);
