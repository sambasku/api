export interface JinyeAuthorMute {
  muterId: string;
  mutedId: string;
  createdAt: Date;
  /** Diisi saat list (JOIN users). */
  mutedUsername?: string | null;
  mutedDisplayName?: string | null;
  mutedAvatarUrl?: string | null;
}
