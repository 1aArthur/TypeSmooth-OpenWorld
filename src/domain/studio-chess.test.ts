import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STUDIO_CHESS_CRYSTAL_MULTIPLIERS,
  STUDIO_CHESS_MULTIPLIERS,
  STUDIO_CHESS_PIECES,
  STUDIO_CHESS_THEMES,
  STUDIO_CHESS_TEXTURES,
  STUDIO_CHESS_XP_MULTIPLIERS,
  STUDIO_CHESS_XP_MULTIPLIER,
} from './studio-chess.ts';

test('catálogo do Studio contém apenas peças oficiais e dez conjuntos e texturas da equipe', () => {
  assert.equal(STUDIO_CHESS_PIECES.length, 6);
  assert.equal(STUDIO_CHESS_THEMES.length, 10);
  assert.equal(STUDIO_CHESS_TEXTURES.length, 10);
  assert.ok(STUDIO_CHESS_THEMES.every((theme) => theme.id && theme.name && theme.description));
  assert.ok(STUDIO_CHESS_TEXTURES.every((texture) => texture.id && texture.name && texture.background));
});

test('multiplicadores planejados correspondem aos valores definidos para XP e cristais', () => {
  assert.deepEqual(STUDIO_CHESS_MULTIPLIERS, [1.05, 1.1, 1.15, 1.2, 1.25]);
  assert.deepEqual(STUDIO_CHESS_CRYSTAL_MULTIPLIERS, [1.05, 1.1, 1.15, 1.2, 1.25]);
  assert.deepEqual(STUDIO_CHESS_XP_MULTIPLIERS, [1.05, 1.1, 1.15, 1.2]);
  assert.equal(STUDIO_CHESS_XP_MULTIPLIER, 1.05);
  assert.deepEqual(new Set(STUDIO_CHESS_THEMES.map((theme) => theme.crystalMultiplier)), new Set(STUDIO_CHESS_MULTIPLIERS));

  const xpAllowlist: readonly number[] = STUDIO_CHESS_XP_MULTIPLIERS;
  const crystalAllowlist: readonly number[] = STUDIO_CHESS_CRYSTAL_MULTIPLIERS;
  assert.equal(xpAllowlist.includes(1.25), false);
  assert.equal(crystalAllowlist.includes(1.25), true);
  for (const unapproved of [1.0, 1.5, 2.0, 3.0]) {
    assert.equal(xpAllowlist.includes(unapproved), false);
    assert.equal(crystalAllowlist.includes(unapproved), false);
  }
});
