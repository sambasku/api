import type { CommentAudio, CommentImage } from '@/modules/comment/domain/entities/comment.entity';
import type { PlaceCommentStatus } from '@/shared/database/drizzle/schema/place-comments.schema';
import type { ContentLinkKind } from '@/shared/database/drizzle/schema/content-links.schema';

/** Id slug di tabel `place_categories`. */
export type PlaceCategory = string;
export type PlaceType =
  | "sejarah"
  | "alam"
  | "religi"
  | "tirta"
  | "agro"
  | "bahari"
  | "budaya";
export type PlaceStatus = "draft" | "published" | "archived";

export interface PlaceSource {
  name: string;
  type: string;
  address: string;
  license?: string | null;
  licenseUrl?: string | null;
}

/** Mesh #468: selaras CONTENT_LINK_KINDS. */
export type PlaceRelationKind = ContentLinkKind;

export interface PlaceRelation {
  kind: PlaceRelationKind;
  slug: string;
  id?: string;
}

/** Kartu terkait (dulu "Didekat sini"; kini semua kinds mesh). */
export interface PlaceRelatedCard {
  kind: PlaceRelationKind;
  slug: string;
  id?: string;
  name: string | null;
  title?: string | null;
  category: string | null;
  type: string | null;
  coverUrl: string | null;
}

export interface PlaceImageAttribution {
  name: string;
  provider?: string;
  url?: string | null;
  license?: string | null;
  licenseUrl?: string | null;
  source?: string | null;
  authorId?: string | null;
}

export interface PlaceImage {
  id: string;
  url: string;
  isMain: boolean;
  sortOrder: number;
  attribution: PlaceImageAttribution | null;
}

/** Pengusul live (JOIN users). Null = anonim / akun hilang. */
export interface PlaceAuthorRef {
  id: string;
  username: string;
  displayName: string;
}

export interface Place {
  id: string;
  slug: string;
  name: string;
  category: PlaceCategory;
  type: PlaceType | null;
  lat: number | null;
  lng: number | null;
  mapsUrl: string | null;
  shortDescription: string;
  regionId: string | null;
  /** ULID desa di `regions`. Null kalau place masih di level kecamatan. */
  villageId: string | null;
  hours: string | null;
  contact: string | null;
  authorId: string | null;
  /** Diisi di path detail publik; list boleh null. */
  author: PlaceAuthorRef | null;
  sources: PlaceSource[];
  related: PlaceRelation[];
  /** Nama sehari-hari untuk search (#451). List/detail tetap pakai `name`. */
  alternativeNames: string[];
  images: PlaceImage[];
  status: PlaceStatus;
  createdAt: Date;
  updatedAt: Date | null;
  replies?: PlaceComment[];
}

export interface PlaceComment {
  id: string;
  placeId: string;
  parentId: string | null;
  userId: string;
  username: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  userRole: string | null;
  sponsorTier: string | null;
  displayedRoleBadge: string | null;
  authorDeletedAt: Date | null;
  body: string;
  stickerId: string | null;
  audio: CommentAudio | null;
  image: CommentImage | null;
  status: PlaceCommentStatus;
  isEdited: boolean;
  createdAt: Date;
  updatedAt: Date | null;
}
