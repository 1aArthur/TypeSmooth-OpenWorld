-- Ícone geométrico do perfil e novos espaços para cosméticos de identidade.
ALTER TABLE users
    ADD COLUMN IF NOT EXISTS profile_icon JSONB NOT NULL
    DEFAULT '{"shape":"circle","color":"violet","symbol":"none"}'::jsonb;

ALTER TABLE player_economy
    ADD COLUMN IF NOT EXISTS equipped_avatar_frame TEXT NOT NULL DEFAULT 'avatar-frame-classic',
    ADD COLUMN IF NOT EXISTS equipped_name_effect TEXT NOT NULL DEFAULT 'name-effect-none',
    ADD COLUMN IF NOT EXISTS equipped_title TEXT NOT NULL DEFAULT 'typing-title-none';

-- Todos os perfis recebem os itens básicos, sem custo e sem aleatoriedade.
INSERT INTO owned_cosmetics (user_id, cosmetic_id)
SELECT user_id, 'avatar-frame-classic' FROM player_economy
ON CONFLICT (user_id, cosmetic_id) DO NOTHING;

INSERT INTO owned_cosmetics (user_id, cosmetic_id)
SELECT user_id, 'name-effect-none' FROM player_economy
ON CONFLICT (user_id, cosmetic_id) DO NOTHING;

INSERT INTO owned_cosmetics (user_id, cosmetic_id)
SELECT user_id, 'typing-title-none' FROM player_economy
ON CONFLICT (user_id, cosmetic_id) DO NOTHING;
