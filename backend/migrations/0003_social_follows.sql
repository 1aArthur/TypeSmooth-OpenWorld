-- Follows têm vida própria e não podem sobrescrever solicitações/amizades aceitas.
CREATE TABLE IF NOT EXISTS follows (
    follower_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    followed_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (follower_id, followed_id),
    CHECK (follower_id <> followed_id)
);
CREATE INDEX IF NOT EXISTS idx_follows_followed_follower
    ON follows (followed_id, follower_id);
CREATE INDEX IF NOT EXISTS idx_friendships_peer_status
    ON friendships (peer_id, status);

-- Preserva a relação semântica dos follows anteriores antes de removê-los da tabela de amizades.
INSERT INTO follows (follower_id, followed_id, created_at)
SELECT user_id, peer_id, updated_at
FROM friendships
WHERE status = 'following'
ON CONFLICT (follower_id, followed_id) DO NOTHING;
DELETE FROM friendships WHERE status = 'following';
