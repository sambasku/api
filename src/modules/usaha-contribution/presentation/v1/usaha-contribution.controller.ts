import type { Context } from 'hono';
import type { AppVariables } from '@/shared/types';
import type { z } from 'zod';
import type { UsahaContributionUseCases } from '../../application/usaha-contribution.use-cases';
import { ANONIM_USER_ID } from '@/shared/constants/anonim';
import type {
  NewUsahaPayload,
  ProfilePayload,
  UsahaContribution,
  UsahaContributionPayload,
  UsahaContributionWithUsaha,
} from '../../domain/usaha-contribution.entity';
import type {
  listUsahaContributionsQuerySchema,
  submitManagerChangeBodySchema,
  submitSuggestEditBodySchema,
  submitUsahaContributionBodySchema,
} from './validators/usaha-contribution.validator';

function serialize(r: UsahaContribution | UsahaContributionWithUsaha) {
  const withUsaha = r as UsahaContributionWithUsaha;
  return {
    id: r.id,
    kind: r.kind,
    status: r.status,
    usaha_id: r.usahaId,
    usaha_slug: withUsaha.usahaSlug ?? null,
    usaha_name: withUsaha.usahaName ?? null,
    item_id: r.itemId,
    fields: r.lockedFields ? r.lockedFields.split(',') : [],
    payload: r.payload as Record<string, unknown>,
    wants_claim: r.wantsClaim,
    result_usaha_id: r.resultUsahaId,
    revision_note: r.revisionNote,
    reject_reason_code: r.rejectReasonCode,
    reject_reason_text: r.rejectReasonText,
    created_at: r.createdAt.toISOString(),
    updated_at: r.updatedAt ? r.updatedAt.toISOString() : null,
    reviewed_at: r.reviewedAt ? r.reviewedAt.toISOString() : null,
  };
}

export function toNewPayload(
  body: z.infer<typeof submitUsahaContributionBodySchema>,
): NewUsahaPayload {
  const phone = body.phone?.trim() || null;
  const base: NewUsahaPayload = {
    name: body.name,
    regionId: body.region_id,
    description: body.description ?? null,
    categoryId: body.category_id ?? null,
    kind: body.kind,
    villageId: body.village_id ?? null,
    addressText: body.address_text ?? null,
    lat: body.lat ?? null,
    lng: body.lng ?? null,
    phone,
    // Satu nomor HP untuk telepon + WhatsApp (form hanya isi satu field).
    whatsapp: body.whatsapp?.trim() || phone,
    website: body.website ?? null,
    socialUrl: body.social_url ?? null,
    coverUrl: body.cover_url ?? null,
    items: body.items?.map((it) => ({
      name: it.name,
      description: it.description ?? null,
      priceText: it.price_text ?? null,
      imageUrl: it.image_url ?? null,
    })),
  };
  if (body.related !== undefined) {
    return {
      ...base,
      related: body.related.map((r) => ({
        kind: r.kind,
        slug: r.slug,
        id: r.id,
      })),
    };
  }
  return base;
}

export function mapSuggestEditBodyToProfilePayload(
  body: z.infer<typeof submitSuggestEditBodySchema>,
): ProfilePayload {
  const payload: ProfilePayload = {};
  if (body.name !== undefined) payload.name = body.name;
  if (body.description !== undefined) payload.description = body.description;
  if (body.category_id !== undefined) payload.categoryId = body.category_id;
  if (body.kind !== undefined) payload.kind = body.kind;
  if (body.village_id !== undefined) payload.villageId = body.village_id;
  if (body.region_id !== undefined) payload.regionId = body.region_id;
  if (body.address_text !== undefined) payload.addressText = body.address_text;
  if (body.lat !== undefined) payload.lat = body.lat ?? null;
  if (body.lng !== undefined) payload.lng = body.lng ?? null;
  if (body.phone !== undefined) payload.phone = body.phone;
  if (body.whatsapp !== undefined) payload.whatsapp = body.whatsapp;
  if (body.website !== undefined) payload.website = body.website;
  if (body.social_url !== undefined) payload.socialUrl = body.social_url;
  if (body.cover_url !== undefined) payload.coverUrl = body.cover_url;
  if (body.related !== undefined) {
    payload.related = body.related.map((r) => ({
      kind: r.kind,
      slug: r.slug,
      id: r.id,
    }));
  }
  return payload;
}

export class UsahaContributionController {
  constructor(private readonly uc: UsahaContributionUseCases) {}

  private actorId(c: Context<{ Variables: AppVariables }>): string {
    return c.get('user')?.user_id ?? ANONIM_USER_ID;
  }

  private requestId(c: Context<{ Variables: AppVariables }>): string | null {
    return c.get('requestId') ?? null;
  }

  submit(
    c: Context<{ Variables: AppVariables }>,
    body: z.infer<typeof submitUsahaContributionBodySchema>,
  ) {
    const roles = c.get('user')?.roles;
    return this.uc
      .submit(this.actorId(c), {
        payload: toNewPayload(body),
        wantsClaim: body.wants_claim ?? false,
      }, roles)
      .then((r) => c.json({ success: true as const, data: serialize(r) }));
  }

  mine(c: Context<{ Variables: AppVariables }>) {
    return this.uc
      .mine(this.actorId(c))
      .then((items) =>
        c.json({
          success: true as const,
          data: { items: items.map(serialize) },
        }),
      );
  }

  cancel(c: Context<{ Variables: AppVariables }>, id: string) {
    return this.uc
      .cancel(this.actorId(c), id)
      .then(() => c.json({ success: true as const, data: null }));
  }

  resubmit(
    c: Context<{ Variables: AppVariables }>,
    id: string,
    body: z.infer<typeof submitUsahaContributionBodySchema>,
  ) {
    return this.uc
      .resubmit(this.actorId(c), id, {
        payload: toNewPayload(body),
        wantsClaim: body.wants_claim ?? false,
      })
      .then((r) => c.json({ success: true as const, data: serialize(r) }));
  }

  managerChange(
    c: Context<{ Variables: AppVariables }>,
    body: z.infer<typeof submitManagerChangeBodySchema>,
  ) {
    const user = c.get('user');
    const roles = user?.roles;
    return this.uc
      .submitManagerChange(user?.user_id ?? '', {
        kind: body.kind,
        usahaId: body.usaha_id,
        itemId: body.item_id ?? null,
        payload: body.payload as UsahaContributionPayload,
        fields: body.fields,
      }, roles)
      .then((r) => c.json({ success: true as const, data: serialize(r) }));
  }

  suggestEdit(
    c: Context<{ Variables: AppVariables }>,
    body: z.infer<typeof submitSuggestEditBodySchema>,
  ) {
    const roles = c.get('user')?.roles;
    const payload = mapSuggestEditBodyToProfilePayload(body);

    return this.uc
      .submitSuggestEdit(this.actorId(c), {
        slug: body.usaha_slug,
        payload,
        fields: body.fields,
      }, roles)
      .then((r) => c.json({ success: true as const, data: serialize(r) }));
  }

  listAdmin(
    c: Context<{ Variables: AppVariables }>,
    query: z.infer<typeof listUsahaContributionsQuerySchema>,
  ) {
    return this.uc
      .list({
        status: query.status,
        kind: query.kind,
        usahaId: query.usaha_id,
      })
      .then((items) =>
        c.json({
          success: true as const,
          data: { items: items.map(serialize) },
        }),
      );
  }

  approve(c: Context<{ Variables: AppVariables }>, id: string) {
    return this.uc
      .approve(
        id,
        c.get('user')?.user_id,
        this.requestId(c),
      )
      .then(() => c.json({ success: true as const, data: null }));
  }

  reject(
    c: Context<{ Variables: AppVariables }>,
    id: string,
    body: { reason_code: string; reason_text?: string | null },
  ) {
    return this.uc
      .reject(
        id,
        body.reason_code,
        body.reason_text,
        c.get('user')?.user_id,
        this.requestId(c),
      )
      .then(() => c.json({ success: true as const, data: null }));
  }

  requestRevision(
    c: Context<{ Variables: AppVariables }>,
    id: string,
    body: { note: string },
  ) {
    return this.uc
      .requestRevision(
        id,
        body.note,
        c.get('user')?.user_id,
        this.requestId(c),
      )
      .then(() => c.json({ success: true as const, data: null }));
  }
}
