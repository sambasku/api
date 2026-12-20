import { describe, it, expect } from 'vitest';
import { ANONIM_USER_ID } from '@/shared/constants/anonim';
import { CSV_IMPORTER_USER_ID } from '@/shared/constants/csv-importer';
import { resolveDiscussionNotifyRecipients } from '../../application/utils/resolve-discussion-notify-recipients';

describe('resolveDiscussionNotifyRecipients', () => {
  const actor = '01ACTOR0000000000000000000';
  const owner = '01OWNER0000000000000000000';
  const parentAuthor = '01PARENTAUTHOR000000000000';

  it('top-level: pemilik saja, buang aktor', () => {
    expect(
      resolveDiscussionNotifyRecipients({
        actorId: actor,
        ownerUserId: owner,
      }).sort(),
    ).toEqual([owner].sort());
    expect(
      resolveDiscussionNotifyRecipients({
        actorId: owner,
        ownerUserId: owner,
      }),
    ).toEqual([]);
  });

  it('balasan: pemilik + penulis induk (dedupe)', () => {
    expect(
      resolveDiscussionNotifyRecipients({
        actorId: actor,
        ownerUserId: owner,
        parentAuthorUserId: parentAuthor,
      }).sort(),
    ).toEqual([owner, parentAuthor].sort());
    expect(
      resolveDiscussionNotifyRecipients({
        actorId: actor,
        ownerUserId: owner,
        parentAuthorUserId: owner,
      }),
    ).toEqual([owner]);
  });

  it('skip anonim dan pengimpor CSV', () => {
    expect(
      resolveDiscussionNotifyRecipients({
        actorId: actor,
        ownerUserId: CSV_IMPORTER_USER_ID,
        parentAuthorUserId: parentAuthor,
      }),
    ).toEqual([parentAuthor]);
    expect(
      resolveDiscussionNotifyRecipients({
        actorId: actor,
        ownerUserId: owner,
        parentAuthorUserId: ANONIM_USER_ID,
      }),
    ).toEqual([owner]);
  });

  it('owner null top-level → kosong', () => {
    expect(
      resolveDiscussionNotifyRecipients({
        actorId: actor,
        ownerUserId: null,
      }),
    ).toEqual([]);
  });

  it('hanya parent (tanpa owner) → penulis induk', () => {
    expect(
      resolveDiscussionNotifyRecipients({
        actorId: actor,
        parentAuthorUserId: parentAuthor,
      }),
    ).toEqual([parentAuthor]);
  });
});