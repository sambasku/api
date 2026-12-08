/** Warna latar teks-only Jinye (hex). Null di DB = hitam di klien. */
export const JINYE_CANVAS_COLORS = [
  '#000000',
  '#1E3A5F',
  '#5C1A1A',
  '#1B4332',
  '#4A1942',
  '#5C3D1A',
  '#2D3142',
] as const;

export type JinyeCanvasColor = (typeof JINYE_CANVAS_COLORS)[number];

export function isJinyeCanvasColor(value: string): value is JinyeCanvasColor {
  return (JINYE_CANVAS_COLORS as readonly string[]).includes(value);
}