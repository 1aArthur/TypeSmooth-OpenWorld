-- TypeSmooth-OpenWorld — Migração 0002: Progresso do Type RPG Fight e Métricas Agregadas de Jogos
-- Privacidade estrita: nunca armazena texto digitado, keylogs, chat ou idade exata.

CREATE TABLE IF NOT EXISTS rpg_progress (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    selected_class TEXT NOT NULL CHECK (selected_class IN ('guerreiro', 'mago', 'arqueiro')),
    difficulty TEXT NOT NULL CHECK (difficulty IN ('acessivel', 'aventura', 'heroico')),
    chapter_index INT NOT NULL CHECK (chapter_index >= 0 AND chapter_index <= 10),
    area_index INT NOT NULL CHECK (area_index >= 0 AND area_index <= 10),
    xp_total INT NOT NULL DEFAULT 0 CHECK (xp_total >= 0),
    unlocked_skills TEXT[] NOT NULL DEFAULT '{}',
    completed_quests TEXT[] NOT NULL DEFAULT '{}',
    defeated_bosses TEXT[] NOT NULL DEFAULT '{}',
    best_wpm INT NOT NULL DEFAULT 0 CHECK (best_wpm BETWEEN 0 AND 300),
    best_accuracy INT NOT NULL DEFAULT 0 CHECK (best_accuracy BETWEEN 0 AND 100),
    revision BIGINT NOT NULL DEFAULT 1,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS game_session_metrics (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    game_key TEXT NOT NULL CHECK (game_key IN ('nursery', 'rpg', 'garden')),
    stage_or_chapter_id TEXT NOT NULL,
    difficulty TEXT NOT NULL,
    outcome TEXT NOT NULL CHECK (outcome IN ('victory', 'gameover')),
    score INT NOT NULL DEFAULT 0 CHECK (score >= 0),
    wpm INT NOT NULL DEFAULT 0 CHECK (wpm BETWEEN 0 AND 300),
    accuracy INT NOT NULL DEFAULT 100 CHECK (accuracy BETWEEN 0 AND 100),
    errors INT NOT NULL DEFAULT 0 CHECK (errors >= 0),
    granted_xp BIGINT NOT NULL DEFAULT 0 CHECK (granted_xp >= 0),
    granted_crystals BIGINT NOT NULL DEFAULT 0 CHECK (granted_crystals >= 0),
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_game_sessions_user ON game_session_metrics (user_id, recorded_at DESC);
