import { generateId } from '@/shared/utils/ulid';

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

export function extensionForImageMime(mimeType: string): string {
  return MIME_TO_EXT[mimeType] ?? 'jpg';
}

/** Path kata: assets/words/<ulid>.<ext> - ULID sebelum kata tersimpan. */
export function buildWordImagePath(mimeType: string): string {
  return `assets/words/${generateId()}.${extensionForImageMime(mimeType)}`;
}

/** Path avatar: assets/avatars/<userId>/<ulid>.<ext> */
export function buildAvatarImagePath(userId: string, mimeType: string): string {
  const safeUser = userId.replace(/[^a-zA-Z0-9_-]/g, '');
  return `assets/avatars/${safeUser}/${generateId()}.${extensionForImageMime(mimeType)}`;
}

/** Path ruang diskusi: assets/discussions/<ulid>.<ext> */
export function buildDiscussionImagePath(mimeType: string): string {
  return `assets/discussions/${generateId()}.${extensionForImageMime(mimeType)}`;
}

/** Path campaign notifikasi: assets/campaigns/<ulid>.<ext> */
export function buildCampaignImagePath(mimeType: string): string {
  return `assets/campaigns/${generateId()}.${extensionForImageMime(mimeType)}`;
}

/** Path foto place: assets/places/<ulid>.<ext> */
export function buildPlaceImagePath(mimeType: string): string {
  return `assets/places/${generateId()}.${extensionForImageMime(mimeType)}`;
}

/** Path poster acara: assets/events/<ulid>.<ext> */
export function buildEventImagePath(mimeType: string): string {
  return `assets/events/${generateId()}.${extensionForImageMime(mimeType)}`;
}

/** Path foto kuliner: assets/culinary/<ulid>.<ext> */
export function buildCulinaryImagePath(mimeType: string): string {
  return `assets/culinary/${generateId()}.${extensionForImageMime(mimeType)}`;
}

/** Path foto usaha: assets/usahas/<ulid>.<ext> */
export function buildUsahaImagePath(mimeType: string): string {
  return `assets/usahas/${generateId()}.${extensionForImageMime(mimeType)}`;
}

/** Path logo layanan publik: assets/layanans/<ulid>.<ext> */
export function buildLayananImagePath(mimeType: string): string {
  return `assets/layanans/${generateId()}.${extensionForImageMime(mimeType)}`;
}

/** Path foto komentar lemma: assets/comments/<ulid>.<ext> */
export function buildCommentImagePath(mimeType: string): string {
  return `assets/comments/${generateId()}.${extensionForImageMime(mimeType)}`;
}

/** Path gambar isi artikel ensiklopedia: assets/encyclopedia/<ulid>.<ext> */
export function buildEncyclopediaImagePath(mimeType: string): string {
  return `assets/encyclopedia/${generateId()}.${extensionForImageMime(mimeType)}`;
}

/** Path media Baleho: assets/baleho/<ulid>.<ext> */
export function buildBalehoImagePath(mimeType: string): string {
  return `assets/baleho/${generateId()}.${extensionForImageMime(mimeType)}`;
}

/** Path stiker katalog: assets/stickers/<ulid>.<ext> (png/webp/gif). */
export function buildStickerImagePath(mimeType: string): string {
  return `assets/stickers/${generateId()}.${extensionForImageMime(mimeType)}`;
}

/** Path border Lottie achievement: assets/achievements/<ulid>.json|.lottie */
export function buildAchievementLottiePath(kind: 'json' | 'dotlottie'): string {
  const ext = kind === 'json' ? 'json' : 'lottie';
  return `assets/achievements/${generateId()}.${ext}`;
}

/** Path logo komunitas: assets/community/<ulid>.<ext> */
export function buildCommunityImagePath(mimeType: string): string {
  return `assets/community/${generateId()}.${extensionForImageMime(mimeType)}`;
}

/** Path cover/poster karya: assets/karyas/<ulid>.<ext> */
export function buildKaryaImagePath(mimeType: string): string {
  return `assets/karyas/${generateId()}.${extensionForImageMime(mimeType)}`;
}

/** Path foto Jinye (post + komentar): assets/jinye/<ulid>.<ext> */
export function buildJinyeImagePath(mimeType: string): string {
  return `assets/jinye/${generateId()}.${extensionForImageMime(mimeType)}`;
}

/** Path foto Bekesah (isi markdown): assets/bekesah/<ulid>.<ext> */
export function buildBekesahImagePath(mimeType: string): string {
  return `assets/bekesah/${generateId()}.${extensionForImageMime(mimeType)}`;
}

/** Path grid Tujuman yang dibagikan: assets/tujuman/<ulid>.<ext> */
export function buildTujumanImagePath(mimeType: string): string {
  return `assets/tujuman/${generateId()}.${extensionForImageMime(mimeType)}`;
}

/** Path kartu kosakata yang dibagikan ke linimasa: assets/word-card/<ulid>.<ext> */
export function buildWordCardShareImagePath(mimeType: string): string {
  return `assets/word-card/${generateId()}.${extensionForImageMime(mimeType)}`;
}
