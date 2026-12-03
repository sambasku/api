export interface UserBlock {
  blockerId: string;
  blockedId: string;
  createdAt: Date;
  /** Diisi saat list (JOIN users). */
  blockedUsername?: string | null;
  blockedDisplayName?: string | null;
  blockedAvatarUrl?: string | null;
}
