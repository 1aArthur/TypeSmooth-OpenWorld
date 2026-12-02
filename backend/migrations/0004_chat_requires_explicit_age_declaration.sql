-- O tier adulto provisionado no login OAuth não representa uma declaração explícita.
-- Contas adultas existentes precisam confirmar a faixa pelo fluxo de perfil antes do chat.
ALTER TABLE users
    ALTER COLUMN age_tier_self_declared SET DEFAULT FALSE;

UPDATE users
SET age_tier_self_declared = FALSE
WHERE age_tier = 'adult';
