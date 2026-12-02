export const PROFILE_ICON_SHAPES = [
  { id: 'circle', label: 'Círculo' },
  { id: 'roundedSquare', label: 'Quadrado arredondado' },
  { id: 'diamond', label: 'Losango' },
  { id: 'hexagon', label: 'Hexágono' },
  { id: 'triangle', label: 'Triângulo' },
] as const;

export const PROFILE_ICON_COLORS = [
  { id: 'violet', label: 'Violeta', hex: '#7c3aed' },
  { id: 'blue', label: 'Azul', hex: '#2563eb' },
  { id: 'teal', label: 'Turquesa', hex: '#0f766e' },
  { id: 'mint', label: 'Menta', hex: '#059669' },
  { id: 'amber', label: 'Âmbar', hex: '#d97706' },
  { id: 'rose', label: 'Rosa', hex: '#e11d48' },
] as const;

export const PROFILE_ICON_SYMBOLS = [
  { id: 'none', label: 'Sem símbolo', glyph: '' },
  { id: 'fire', label: 'Foguinho', glyph: '🔥' },
  { id: 'star', label: 'Estrela', glyph: '⭐' },
  { id: 'moon', label: 'Lua', glyph: '🌙' },
] as const;

export type ProfileIconShape = (typeof PROFILE_ICON_SHAPES)[number]['id'];
export type ProfileIconColor = (typeof PROFILE_ICON_COLORS)[number]['id'];
export type ProfileIconSymbol = (typeof PROFILE_ICON_SYMBOLS)[number]['id'];

export interface ProfileIconAppearance {
  shape: ProfileIconShape;
  color: ProfileIconColor;
  symbol: ProfileIconSymbol;
}

export const DEFAULT_PROFILE_ICON: ProfileIconAppearance = {
  shape: 'circle',
  color: 'violet',
  symbol: 'none',
};

export function isProfileIconAppearance(value: unknown): value is ProfileIconAppearance {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const appearance = value as Record<string, unknown>;
  return (
    PROFILE_ICON_SHAPES.some((shape) => shape.id === appearance.shape) &&
    PROFILE_ICON_COLORS.some((color) => color.id === appearance.color) &&
    PROFILE_ICON_SYMBOLS.some((symbol) => symbol.id === appearance.symbol)
  );
}

export function normalizeProfileIconAppearance(value: unknown): ProfileIconAppearance {
  return isProfileIconAppearance(value) ? value : { ...DEFAULT_PROFILE_ICON };
}
