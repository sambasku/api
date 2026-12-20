import type { MerangkaiMode } from '@/shared/database/drizzle/schema/merangkai.schema';

export function isTimedChallengeMode(mode: MerangkaiMode): boolean {
  return mode === 'challenge' || mode === 'challenge_daily';
}

export function parseViewerUserId(viewerKey: string): string | null {
  if (viewerKey.startsWith('u:')) return viewerKey.slice(2);
  return null;
}