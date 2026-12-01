export const APP_ICON_BADGE_MAX = 99;

export function clampAppIconBadge(count: number): number {
  if (!Number.isFinite(count) || count <= 0) return 0;
  return Math.min(Math.floor(count), APP_ICON_BADGE_MAX);
}