export const DEFAULT_SKIN_COLOR = '#bf9070';

export interface SkinColorOption {
  id: string;
  name: string;
  hex: string;
}

export const SKIN_COLOR_OPTIONS: SkinColorOption[] = [
  { id: 'fair', name: 'Fair Peach', hex: '#fbd3b6' },
  { id: 'cream', name: 'Light Cream', hex: '#f0b892' },
  { id: 'sand', name: 'Warm Sand', hex: '#d9a17a' },
  { id: 'classic', name: 'Classic Tan', hex: '#bf9070' },
  { id: 'olive', name: 'Golden Olive', hex: '#c2935b' },
  { id: 'caramel', name: 'Caramel', hex: '#9e6b48' },
  { id: 'umber', name: 'Deep Umber', hex: '#754930' },
  { id: 'cocoa', name: 'Rich Cocoa', hex: '#4f3122' },
  { id: 'frost', name: 'Frost Blue', hex: '#7cc6f5' },
  { id: 'mint', name: 'Mint Emerald', hex: '#63d6a2' },
  { id: 'rose', name: 'Coral Rose', hex: '#ee889f' },
  { id: 'violet', name: 'Starlight', hex: '#a98cf2' },
];

export function normalizeSkinColor(input?: string | null): string {
  if (!input || typeof input !== 'string') return DEFAULT_SKIN_COLOR;
  const cleaned = input.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(cleaned)) return cleaned;
  return DEFAULT_SKIN_COLOR;
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = normalizeSkinColor(hex).slice(1);
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  return (
    '#' +
    [clampByte(r), clampByte(g), clampByte(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
  );
}

function mixRgb(
  rgb: [number, number, number],
  target: [number, number, number],
  ratio: number,
): string {
  return rgbToHex(
    rgb[0] + (target[0] - rgb[0]) * ratio,
    rgb[1] + (target[1] - rgb[1]) * ratio,
    rgb[2] + (target[2] - rgb[2]) * ratio,
  );
}

export interface DerivedSkinPalette {
  S: string; // base skin
  H: string; // highlight
  M: string; // mid shadow / border
  D: string; // dark outline / mouth / neck
  W: string; // pure white (eyes / undies highlight)
  U: string; // soft off-white (eyelid / undies)
  G: string; // undies gray shadow
  K: string; // pupil black
}

export function deriveSkinPalette(baseHex?: string | null): DerivedSkinPalette {
  const norm = normalizeSkinColor(baseHex);
  const rgb = hexToRgb(norm);
  // Subtle warm-shadow tinting so dark and light skin tones both look crisp & legible
  return {
    S: norm,
    H: mixRgb(rgb, [255, 240, 224], 0.22),
    M: mixRgb(rgb, [46, 28, 18], 0.18),
    D: mixRgb(rgb, [24, 14, 10], 0.42),
    W: '#ffffff',
    U: '#e5e7eb',
    G: '#9ca3af',
    K: '#09090b',
  };
}
