import type {
  NewSponsorship,
  Sponsorship,
  SponsorshipKind,
  TeamMember,
  UpdateSponsorship,
} from '../../domain/entities/about.entity';
import type {
  AboutRepository,
  ListContributorsPage,
} from '../../domain/repositories/about.repository';
import { NotFoundError, ValidationError } from '@/shared/errors/app-error';

function normalizeSponsorshipInput(input: {
  kind: SponsorshipKind;
  logoUrl: string | null | undefined;
  usahaId: string | null | undefined;
}): { kind: SponsorshipKind; logoUrl: string | null; usahaId: string | null } {
  const kind = input.kind;
  const logoUrl = input.logoUrl?.trim() ? input.logoUrl.trim() : null;
  if (kind === 'usaha') {
    if (!logoUrl) {
      throw new ValidationError([
        { field: 'logo_url', message: 'Logo wajib untuk sponsor usaha' },
      ]);
    }
    return {
      kind,
      logoUrl,
      usahaId: input.usahaId ?? null,
    };
  }
  return {
    kind: 'perorangan',
    logoUrl,
    usahaId: null,
  };
}

export class ListTeamUseCase {
  constructor(private readonly repo: AboutRepository) {}
  execute(): Promise<TeamMember[]> {
    return this.repo.listTeam();
  }
}

export class ListPublicSponsorshipsUseCase {
  constructor(private readonly repo: AboutRepository) {}
  execute(): Promise<Sponsorship[]> {
    return this.repo.listSponsorships();
  }
}

export class ListSplashSponsorshipsUseCase {
  constructor(private readonly repo: AboutRepository) {}
  execute(): Promise<Sponsorship[]> {
    return this.repo.listSplashSponsorships();
  }
}

export class ListAdminSponsorshipsUseCase {
  constructor(private readonly repo: AboutRepository) {}
  execute(input: { limit: number; cursor?: string }) {
    return this.repo.listSponsorshipsAdmin(input.limit, input.cursor);
  }
}

export class CreateSponsorshipUseCase {
  constructor(private readonly repo: AboutRepository) {}
  execute(data: NewSponsorship): Promise<Sponsorship> {
    const normalized = normalizeSponsorshipInput({
      kind: data.kind ?? 'perorangan',
      logoUrl: data.logoUrl,
      usahaId: data.usahaId,
    });
    return this.repo.createSponsorship({
      ...data,
      kind: normalized.kind,
      logoUrl: normalized.logoUrl,
      usahaId: normalized.usahaId,
    });
  }
}

export class UpdateSponsorshipUseCase {
  constructor(private readonly repo: AboutRepository) {}
  async execute(id: string, data: UpdateSponsorship): Promise<Sponsorship> {
    const existing = await this.repo.findSponsorshipById(id);
    if (!existing) {
      throw new NotFoundError('NOT_FOUND', 'Sponsorship tidak ditemukan');
    }

    const kind = data.kind ?? existing.kind;
    const logoUrl =
      data.logoUrl !== undefined ? data.logoUrl : existing.logoUrl;
    const usahaId =
      data.usahaId !== undefined ? data.usahaId : existing.usahaId;
    const normalized = normalizeSponsorshipInput({ kind, logoUrl, usahaId });

    const updated = await this.repo.updateSponsorship(id, {
      ...data,
      kind: normalized.kind,
      logoUrl: normalized.logoUrl,
      usahaId: normalized.usahaId,
    });
    if (!updated) {
      throw new NotFoundError('NOT_FOUND', 'Sponsorship tidak ditemukan');
    }
    return updated;
  }
}

export class DeleteSponsorshipUseCase {
  constructor(private readonly repo: AboutRepository) {}
  async execute(id: string): Promise<void> {
    const ok = await this.repo.softDeleteSponsorship(id);
    if (!ok) {
      throw new NotFoundError('NOT_FOUND', 'Sponsorship tidak ditemukan');
    }
  }
}

export class SetUserSponsorUseCase {
  constructor(private readonly repo: AboutRepository) {}
  execute(userId: string, isSponsor: boolean): Promise<Sponsorship | null> {
    return this.repo.setUserSponsor(userId, isSponsor);
  }
}

export class ListContributorsUseCase {
  constructor(private readonly repo: AboutRepository) {}
  execute(input: { limit: number; cursor?: string }): Promise<ListContributorsPage> {
    return this.repo.listContributors(input.limit, input.cursor);
  }
}

export class ListVerifiersUseCase {
  constructor(private readonly repo: AboutRepository) {}
  execute(input: { limit: number; cursor?: string }) {
    return this.repo.listVerifiers(input.limit, input.cursor);
  }
}
