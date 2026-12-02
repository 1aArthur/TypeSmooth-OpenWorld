-- Preferência da meta de tempo ativo; separada da meta diária de níveis da Jornada.
CREATE TABLE IF NOT EXISTS user_daily_game_playtime_settings (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    target_minutes SMALLINT NOT NULL DEFAULT 30 CHECK (target_minutes IN (0, 5, 10, 15, 30)),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
