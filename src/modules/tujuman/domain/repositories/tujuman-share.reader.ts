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
  };
};

export interface TujumanShareReader {
  findById(id: string): Promise<TujumanShareDetail | null>;
}
