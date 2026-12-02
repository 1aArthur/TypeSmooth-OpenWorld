import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_PROFILE_ICON,
  isProfileIconAppearance,
  normalizeProfileIconAppearance,
  PROFILE_ICON_COLORS,
  PROFILE_ICON_SHAPES,
  PROFILE_ICON_SYMBOLS,
} from './profile-icon.ts';

test('o catálogo de ícone inclui formas geométricas e foguinho, estrela e lua', () => {
  assert.deepEqual(
    PROFILE_ICON_SHAPES.map(({ id }) => id),
    ['circle', 'roundedSquare', 'diamond', 'hexagon', 'triangle']
  );
  assert.deepEqual(
    PROFILE_ICON_SYMBOLS.map(({ id }) => id),
    ['none', 'fire', 'star', 'moon']
  );
  assert.ok(PROFILE_ICON_COLORS.length >= 6);
});

test('aparência válida é aceita e valores malformados voltam ao padrão seguro', () => {
  const appearance = { shape: 'hexagon', color: 'mint', symbol: 'moon' };
  assert.equal(isProfileIconAppearance(appearance), true);
  assert.deepEqual(normalizeProfileIconAppearance(appearance), appearance);

  assert.equal(isProfileIconAppearance({ ...appearance, color: 'url(javascript:alert(1))' }), false);
  assert.equal(isProfileIconAppearance({ ...appearance, symbol: '<script>' }), false);
  assert.deepEqual(normalizeProfileIconAppearance(null), DEFAULT_PROFILE_ICON);
  assert.deepEqual(normalizeProfileIconAppearance(['circle', 'violet', 'none']), DEFAULT_PROFILE_ICON);
});
