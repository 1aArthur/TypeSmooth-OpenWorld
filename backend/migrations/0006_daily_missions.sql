-- Missões diárias sincronizadas por conta, usando a data local enviada pelo cliente.
CREATE TABLE IF NOT EXISTS user_daily_goal_settings (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    target SMALLINT NOT NULL DEFAULT 1 CHECK (target IN (1, 2, 3, 5)),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS journey_daily_completions (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    local_date DATE NOT NULL,
    level_id TEXT NOT NULL CHECK (char_length(level_id) BETWEEN 1 AND 64),
    completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, local_date, level_id)
);
CREATE INDEX IF NOT EXISTS idx_journey_daily_completions_user_date
    ON journey_daily_completions (user_id, local_date);

-- Cada instalação atualiza seu total cumulativo; GREATEST torna retries/ordenação idempotentes.
CREATE TABLE IF NOT EXISTS daily_game_playtime (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    local_date DATE NOT NULL,
    device_id UUID NOT NULL,
    seconds INT NOT NULL DEFAULT 0 CHECK (seconds BETWEEN 0 AND 28800),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, local_date, device_id)
);
