/** Warna story Jinye: hex #RRGGBB (uppercase di wire). */
const HEX_RE = /^#[0-9A-F]{6}$/;

export function normalizeJinyeHexColor(input: string): string | null {
  const trimmed = input.trim().toUpperCase();
  if (!HEX_RE.test(trimmed)) return null;
  return trimmed;
}