import { describe, expect, it, vi } from 'vitest';
import {
  BUG_REPORT_GROUP_EVENT_KEY,
  contentReportSubtitle,
  formatUgcReportGroupText,
  notifyReportToGroup,
  UGC_REPORT_GROUP_EVENT_KEY,
} from '../../application/notify-report-to-group';

describe('formatUgcReportGroupText', () => {
  it('heading + subtitle dua baris', () => {
    expect(formatUgcReportGroupText('Komentar')).toBe(
      'Ada laporan baru.\nKomentar',
    );
  });
});

describe('contentReportSubtitle', () => {
  it('map target content-report ke label ID', () => {
    expect(contentReportSubtitle('chat_message')).toBe('Chat');
    expect(contentReportSubtitle('voice_participant')).toBe('Voice');
    expect(contentReportSubtitle('place_comment')).toBe('Komentar wisata');
  });
});

describe('notifyReportToGroup', () => {
  it('noop bila notifier undefined', async () => {
    await expect(
      notifyReportToGroup(undefined, { subtitle: 'Jinye', userId: 'u1' }),
    ).resolves.toBeUndefined();
  });

  it('kirim text pendek + eventKey default', async () => {
    const notify = vi.fn().mockResolvedValue(undefined);
    await notifyReportToGroup(
      { notify },
      { subtitle: 'Pantun', userId: 'u1' },
    );
    expect(notify).toHaveBeenCalledWith({
      jenis: 'Pantun',
      name: '-',
      userId: 'u1',
      text: 'Ada laporan baru.\nPantun',
      eventKey: UGC_REPORT_GROUP_EVENT_KEY,
    });
  });

  it('boleh eventKey bug + gagal notifier tidak throw', async () => {
    const notify = vi.fn().mockRejectedValue(new Error('wa down'));
    await expect(
      notifyReportToGroup(
        { notify },
        {
          subtitle: 'Masalah',
          userId: null,
          eventKey: BUG_REPORT_GROUP_EVENT_KEY,
        },
      ),
    ).resolves.toBeUndefined();
    expect(notify).toHaveBeenCalled();
  });
});
