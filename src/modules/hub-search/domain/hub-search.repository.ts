export interface HubHashtagHit {
  id: string;
  tag: string;
}

export interface HubContentHit {
  sourceKind: 'jinye' | 'chat' | 'pantun' | 'discussion';
  id: string;
  preview: string;
  createdAt: Date;
}

export interface HubSearchRepository {
  searchHashtags(prefix: string, limit: number): Promise<HubHashtagHit[]>;
  searchContent(needle: string, limit: number): Promise<HubContentHit[]>;
}
