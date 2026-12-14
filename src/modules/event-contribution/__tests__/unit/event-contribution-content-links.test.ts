import { describe, expect, it, vi } from "vitest";
import * as applyRelatedModule from "@/modules/content-link/application/apply-related-from-contribution";
import type { ReplaceContentLinksUseCase } from "@/modules/content-link/application/content-link.use-cases";
import type { CreateEventUseCase } from "@/modules/event/application/use-cases/event.use-cases";
import type { EventRepository } from "@/modules/event/domain/repositories/event.repository";
import type { RegionRepository } from "@/modules/region/domain/repositories/region.repository";
import { EventContributionUseCases } from "../../application/event-contribution.use-cases";
import type {
  EventContribution,
  EventContributionPayload,
} from "../../domain/entities/event-contribution.entity";
import type { EventContributionRepositoryImpl } from "../../infrastructure/event-contribution.repository.impl";
import { mapSubmitEventContributionBodyToPayload } from "../../presentation/v1/event-contribution.controller";
import { submitEventContributionBodySchema } from "../../presentation/v1/validators/event-contribution.validator";

const USER = "01USER00000000000000000001";
const CONTRIB_ID = "01CONTRIB0000000000000001";
const EVENT_ID = "01EVENT000000000000000001";

function basePayload(
  overrides: Partial<EventContributionPayload> = {},
): EventContributionPayload {
  return {
    name: "Pawai Blocks",
    description: "Deskripsi",
    categoryId: "budaya",
    startsAt: "2026-11-01T09:00:00.000Z",
    endsAt: null,
    locationText: "Lapangan",
    lat: null,
    lng: null,
    mapsUrl: null,
    posterUrls: [],
    organizer: null,
    sourceUrl: null,
    sourceType: null,
    sourceAttribution: null,
    regionId: null,
    villageId: null,
    placeIds: [],
    ...overrides,
  };
}

function pendingContrib(payload: EventContributionPayload): EventContribution {
  return {
    id: CONTRIB_ID,
    userId: USER,
    eventId: null,
    payload,
    status: "pending",
    revisionNote: null,
    rejectReasonCode: null,
    rejectReasonText: null,
    createdAt: new Date(),
    updatedAt: null,
    reviewedAt: null,
  };
}

function makeReplace(): ReplaceContentLinksUseCase {
  return { execute: vi.fn(async () => undefined) } as unknown as ReplaceContentLinksUseCase;
}

function makeUseCases(
  contrib: Partial<EventContributionRepositoryImpl>,
  createEvent: Partial<CreateEventUseCase>,
  replace: ReplaceContentLinksUseCase,
) {
  const events = {
    categoryRef: vi.fn(async () => ({ id: "budaya", name: "Budaya" })),
    validPlaceIds: vi.fn(async () => new Set<string>()),
    existingSlugs: vi.fn(async () => new Set<string>()),
  } as unknown as EventRepository;
  const regions = {} as RegionRepository;
  return new EventContributionUseCases(
    {
      findById: vi.fn(),
      setStatus: vi.fn(async () => undefined),
      ...contrib,
    } as unknown as EventContributionRepositoryImpl,
    events,
    regions,
    {
      execute: vi.fn(async () => ({ id: EVENT_ID })),
      ...createEvent,
    } as unknown as CreateEventUseCase,
    undefined,
    undefined,
    undefined,
    replace,
  );
}

const minimalWire = {
  name: "Acara",
  category_id: "budaya",
  starts_at: "2026-06-01T08:00:00.000Z",
} as const;

describe("EventContributionUseCases.approve content_links", () => {
  it("approve tanpa related tidak memanggil replace", async () => {
    const replace = makeReplace();
    const uc = makeUseCases(
      { findById: vi.fn(async () => pendingContrib(basePayload())) },
      {},
      replace,
    );

    await uc.approve(CONTRIB_ID);

    expect(replace.execute).not.toHaveBeenCalled();
  });

  it("approve dengan related memanggil replace", async () => {
    const replace = makeReplace();
    const payload = basePayload({
      related: [{ kind: "word", slug: "makan" }],
    });
    const uc = makeUseCases(
      { findById: vi.fn(async () => pendingContrib(payload)) },
      {},
      replace,
    );

    await uc.approve(CONTRIB_ID);

    expect(replace.execute).toHaveBeenCalledWith({
      anchor: { kind: "event", id: EVENT_ID },
      related: [{ kind: "word", slug: "makan" }],
      createdBy: USER,
    });
  });

  it("approve related [] memanggil replace dengan []", async () => {
    const replace = makeReplace();
    const payload = basePayload({ related: [] });
    const uc = makeUseCases(
      { findById: vi.fn(async () => pendingContrib(payload)) },
      {},
      replace,
    );

    await uc.approve(CONTRIB_ID);

    expect(replace.execute).toHaveBeenCalledWith({
      anchor: { kind: "event", id: EVENT_ID },
      related: [],
      createdBy: USER,
    });
  });
});

describe("submitEventContributionBodySchema related", () => {
  it("body tanpa related tidak menambah default []", () => {
    const parsed = submitEventContributionBodySchema.parse(minimalWire);
    expect(parsed.related).toBeUndefined();
  });

  it("body dengan related [] mempertahankan array kosong", () => {
    const parsed = submitEventContributionBodySchema.parse({
      ...minimalWire,
      related: [],
    });
    expect(parsed.related).toEqual([]);
  });

  it("body dengan related non-empty mempertahankan isi", () => {
    const parsed = submitEventContributionBodySchema.parse({
      ...minimalWire,
      related: [{ kind: "word", slug: "makan" }],
    });
    expect(parsed.related).toEqual([{ kind: "word", slug: "makan" }]);
  });
});

describe("mapSubmitEventContributionBodyToPayload related", () => {
  it("omit related saat key tidak ada di body ter-parse", () => {
    const body = submitEventContributionBodySchema.parse(minimalWire);
    const payload = mapSubmitEventContributionBodyToPayload(body);
    expect("related" in payload).toBe(false);
  });

  it("memetakan related [] ketika key ada", () => {
    const body = submitEventContributionBodySchema.parse({
      ...minimalWire,
      related: [],
    });
    const payload = mapSubmitEventContributionBodyToPayload(body);
    expect(payload).toEqual(expect.objectContaining({ related: [] }));
  });
});

describe("EventContributionUseCases.submit related omit", () => {
  it("submit tanpa key related menyimpan payload tanpa related", async () => {
    const replace = makeReplace();
    const create = vi.fn(async (input: { payload: EventContributionPayload }) =>
      pendingContrib(input.payload),
    );
    const events = {
      categoryRef: vi.fn(async () => ({ id: "budaya", name: "Budaya" })),
      validPlaceIds: vi.fn(async () => new Set<string>()),
      existingSlugs: vi.fn(async () => new Set<string>()),
    } as unknown as EventRepository;
    const uc = new EventContributionUseCases(
      {
        countPending: vi.fn(async () => 0),
        create,
        findById: vi.fn(),
      } as unknown as EventContributionRepositoryImpl,
      events,
      {} as RegionRepository,
      { execute: vi.fn() } as unknown as CreateEventUseCase,
      undefined,
      undefined,
      undefined,
      replace,
    );

    await uc.submit(USER, basePayload());

    const stored = (
      create.mock.calls[0] as unknown as [{ payload: EventContributionPayload }]
    )[0].payload;
    expect(stored.related).toBeUndefined();
    expect(stored.related).not.toEqual([]);
  });
});

describe("applyRelatedFromContribution integration", () => {
  it("approve memanggil applyRelatedFromContribution", async () => {
    const applySpy = vi.spyOn(applyRelatedModule, "applyRelatedFromContribution");
    const replace = makeReplace();
    const payload = basePayload({
      related: [{ kind: "article", slug: "sejarah-sambas" }],
    });
    const uc = makeUseCases(
      { findById: vi.fn(async () => pendingContrib(payload)) },
      {},
      replace,
    );

    await uc.approve(CONTRIB_ID);

    expect(applySpy).toHaveBeenCalledWith(replace, {
      anchorKind: "event",
      anchorId: EVENT_ID,
      related: [{ kind: "article", slug: "sejarah-sambas" }],
      createdBy: USER,
    });
    applySpy.mockRestore();
  });
});