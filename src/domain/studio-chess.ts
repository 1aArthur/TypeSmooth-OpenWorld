export const STUDIO_CHESS_PIECES = [
  { id: 'king', label: 'Rei', glyphWhite: '♔', glyphBlack: '♚' },
  { id: 'queen', label: 'Rainha', glyphWhite: '♕', glyphBlack: '♛' },
  { id: 'rook', label: 'Torre', glyphWhite: '♖', glyphBlack: '♜' },
  { id: 'bishop', label: 'Bispo', glyphWhite: '♗', glyphBlack: '♝' },
  { id: 'knight', label: 'Cavalo', glyphWhite: '♘', glyphBlack: '♞' },
  { id: 'pawn', label: 'Peão', glyphWhite: '♙', glyphBlack: '♟' },
] as const;

export type StudioChessPieceType = (typeof STUDIO_CHESS_PIECES)[number]['id'];

export const STUDIO_CHESS_XP_MULTIPLIERS = [1.05, 1.1, 1.15, 1.2] as const;
export const STUDIO_CHESS_CRYSTAL_MULTIPLIERS = [1.05, 1.1, 1.15, 1.2, 1.25] as const;
export const STUDIO_CHESS_MULTIPLIERS = STUDIO_CHESS_CRYSTAL_MULTIPLIERS;
export type StudioChessMultiplier = (typeof STUDIO_CHESS_CRYSTAL_MULTIPLIERS)[number];
export const STUDIO_CHESS_XP_MULTIPLIER = STUDIO_CHESS_XP_MULTIPLIERS[0];

export interface StudioChessTexture {
  id: string;
  name: string;
  background: string;
  color: string;
  roughness: number;
  metalness: number;
}

export const STUDIO_CHESS_TEXTURES: readonly StudioChessTexture[] = [
  { id: 'jade-polished', name: 'Jade polido', background: 'radial-gradient(circle at 32% 24%, #bbf7d0, #10b981 54%, #064e3b)', color: '#10b981', roughness: 0.24, metalness: 0.2 },
  { id: 'royal-oak', name: 'Carvalho real', background: 'linear-gradient(135deg, #f3c98b, #8b4513 52%, #422006)', color: '#a16207', roughness: 0.72, metalness: 0.04 },
  { id: 'obsidian', name: 'Obsidiana', background: 'radial-gradient(circle at 30% 20%, #64748b, #1e293b 45%, #020617)', color: '#334155', roughness: 0.16, metalness: 0.45 },
  { id: 'celestial-porcelain', name: 'Porcelana celeste', background: 'linear-gradient(145deg, #f8fafc, #93c5fd 55%, #1d4ed8)', color: '#60a5fa', roughness: 0.2, metalness: 0.08 },
  { id: 'sun-bronze', name: 'Bronze solar', background: 'linear-gradient(135deg, #fef3c7, #d97706 48%, #78350f)', color: '#d97706', roughness: 0.3, metalness: 0.62 },
  { id: 'cosmic-violet', name: 'Nebulosa violeta', background: 'radial-gradient(circle at 28% 24%, #f0abfc, #9333ea 48%, #312e81)', color: '#a855f7', roughness: 0.25, metalness: 0.32 },
  { id: 'mint-glass', name: 'Vidro menta', background: 'linear-gradient(145deg, #ecfdf5, #6ee7b7 52%, #047857)', color: '#34d399', roughness: 0.12, metalness: 0.16 },
  { id: 'ember-enamel', name: 'Esmalte de brasa', background: 'radial-gradient(circle at 30% 20%, #fed7aa, #ea580c 48%, #7f1d1d)', color: '#f97316', roughness: 0.22, metalness: 0.28 },
  { id: 'moon-silver', name: 'Prata lunar', background: 'linear-gradient(135deg, #fff, #cbd5e1 48%, #475569)', color: '#cbd5e1', roughness: 0.18, metalness: 0.72 },
  { id: 'prism-spectrum', name: 'Prisma espectral', background: 'conic-gradient(from 35deg, #ef4444, #f59e0b, #22c55e, #06b6d4, #6366f1, #d946ef, #ef4444)', color: '#c084fc', roughness: 0.22, metalness: 0.38 },
] as const;

export interface StudioChessTheme {
  id: string;
  name: string;
  description: string;
  accentColor: string;
  boardLight: string;
  boardDark: string;
  crystalMultiplier: StudioChessMultiplier;
}

export const STUDIO_CHESS_THEMES: readonly StudioChessTheme[] = [
  { id: 'jade-guardians', name: 'Guardiões de Jade', description: 'Formas entalhadas com acabamento verde profundo.', accentColor: '#047857', boardLight: '#e8f5e9', boardDark: '#49745d', crystalMultiplier: 1.05 },
  { id: 'oak-kingdom', name: 'Reino de Carvalho', description: 'Silhuetas clássicas em madeira quente.', accentColor: '#92400e', boardLight: '#f4e5c9', boardDark: '#7c5534', crystalMultiplier: 1.05 },
  { id: 'moonlit-court', name: 'Corte Lunar', description: 'Peças claras com detalhes prateados.', accentColor: '#64748b', boardLight: '#f1f5f9', boardDark: '#64748b', crystalMultiplier: 1.1 },
  { id: 'ember-forge', name: 'Forja de Brasa', description: 'Contornos fortes inspirados em metal aquecido.', accentColor: '#c2410c', boardLight: '#ffedd5', boardDark: '#9a3412', crystalMultiplier: 1.1 },
  { id: 'sky-temple', name: 'Templo Celeste', description: 'Torres altas e detalhes azul-claros.', accentColor: '#1d4ed8', boardLight: '#dbeafe', boardDark: '#315b91', crystalMultiplier: 1.15 },
  { id: 'obsidian-crown', name: 'Coroa de Obsidiana', description: 'Peças escuras com presença mineral.', accentColor: '#334155', boardLight: '#cbd5e1', boardDark: '#334155', crystalMultiplier: 1.15 },
  { id: 'violet-nebula', name: 'Nebulosa Violeta', description: 'Formas facetadas com brilho cósmico.', accentColor: '#7e22ce', boardLight: '#f3e8ff', boardDark: '#6b3c86', crystalMultiplier: 1.2 },
  { id: 'mint-crystal', name: 'Cristal Menta', description: 'Silhuetas translúcidas e tons frescos.', accentColor: '#059669', boardLight: '#d1fae5', boardDark: '#34735c', crystalMultiplier: 1.2 },
  { id: 'solar-regalia', name: 'Insígnias Solares', description: 'Coroas e bases com acabamento dourado.', accentColor: '#b45309', boardLight: '#fef3c7', boardDark: '#8a5a21', crystalMultiplier: 1.25 },
  { id: 'prismatic-legends', name: 'Lendas Prismáticas', description: 'Coleção de equipe com acentos multicoloridos.', accentColor: '#7c3aed', boardLight: '#ede9fe', boardDark: '#55418b', crystalMultiplier: 1.25 },
] as const;
