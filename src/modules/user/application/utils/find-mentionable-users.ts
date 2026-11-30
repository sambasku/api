import type { MentionUserRow } from '../../domain/entities/public-profile.entity';

/**
 * Cari user untuk fitur mention (@username). Exact-match batch:
 * satu query `IN` lewat `findMentionableByUsernames` (bukan N x findByUsername).
 * Hanya user aktif, belum soft-delete. Tanpa email/phone/hash.
 * `avatarUrl` tidak diisi di jalur notifikasi (null); suggest autocomplete
 * pakai `suggestByUsernamePrefix` yang membawa avatar.
 */
export async function findMentionableUsers(
  findMentionableByUsernames: (
    usernames: string[],
  ) => Promise<Array<{ id: string; username: string; displayName: string }>>,
  usernames: string[],
): Promise<MentionUserRow[]> {
  if (usernames.length === 0) return [];
  const found = await findMentionableByUsernames(usernames);
  return found.map((u) => ({
    id: u.id,
    username: u.username,
    displayName: u.displayName,
    avatarUrl: null,
  }));
}
