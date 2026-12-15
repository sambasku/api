import type { WelcomeCommentStatus } from '@/shared/database/drizzle/schema/welcome-comments.schema';

export interface WelcomeComment {
  id: string;
  joinedUserId: string;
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
  status: WelcomeCommentStatus;
  isEdited: boolean;
  createdAt: Date;
  updatedAt: Date | null;
  replies?: WelcomeComment[];
}
