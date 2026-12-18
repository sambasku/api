import type { TujumanShareMode } from '../tujuman-share-payload';

export type TujumanShareDetail = {
  id: string;
  mode: TujumanShareMode;
  copy: string;
  caption?: string;
  imageUrl: string | null;
  occurredAt: Date;
  actor: {
    username: string;
    displayName: string | null;
    avatarUrl: string | null;
    /** #525: lencana di detail share (sama wire feed). */
    isVerifier: boolean;
    isSponsor: boolean;
    sponsorTier: string | null;
    displayedRoleBadge: string | null;
  };
};

export interface TujumanShareReader {
  findById(id: string): Promise<TujumanShareDetail | null>;
}
