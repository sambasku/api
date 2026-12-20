export interface HubHashtagHit {
  id: string;
  tag: string;
}

export interface HubContentHit {
  sourceKind: 'jinye' | 'chat' | 'discussion';
  id: string;
  preview: string;
  createdAt: Date;
}

export type HubExploreSourceKind =
  | 'komunitas'
  | 'acara'
  | 'kuliner'
  | 'usaha'
  | 'layanan'
  | 'pantun'
  | 'tutur_adat'
  | 'bekesah';

export interface HubExploreHit {
  sourceKind: HubExploreSourceKind;
  id: string;
  preview: string;
  slug: string | null;
  createdAt: Date;
}

export interface HubSearchRepository {
  searchHashtags(prefix: string, limit: number): Promise<HubHashtagHit[]>;
  searchContent(needle: string, limit: number): Promise<HubContentHit[]>;
  searchExplore(needle: string, limit: number): Promise<HubExploreHit[]>;
}
