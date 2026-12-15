/** Maks slide yang ikut ring. Lebih tua dari ini tetap di feed, tidak di circle. */
export const CIRCLE_SLIDE_CAP = 20;

export function takeNewestCircleSlides<T extends { createdAt: Date; id: string }>(
  rows: readonly T[],
  cap = CIRCLE_SLIDE_CAP,
): T[] {
  const sorted = [...rows].sort((a, b) => {
    const byTime = a.createdAt.getTime() - b.createdAt.getTime();
    if (byTime !== 0) return byTime;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
  if (sorted.length <= cap) return sorted;
  return sorted.slice(sorted.length - cap);
}
