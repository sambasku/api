import { describe, expect, it } from 'vitest';

import { buildFcmMessagePayload } from '../fcm-payload';
import { pushBodyText } from '../push-body';

describe('pushBodyText', () => {
  it('plain dan tanpa body_type tidak diubah', () => {
    const body = 'Nilai 3 < 5, *bukan* <b>tebal</b>  &amp; ';
    expect(pushBodyText(body, 'plain')).toBe(body);
    expect(pushBodyText(body, undefined)).toBe(body);
  });

  it('html jadi teks: style dan komentar dibuang, list jadi bullet, referensi didecode', () => {
    const html = `<!-- catatan --><head><title>x</title></head>
      <style>p { color: red; }</style>
      <p>Halo <b>Budak</b>&nbsp;Sambas</p>
      <ul><li>Satu &amp; dua</li><li>Tiga &#8226; &#x41;</li></ul>baris<br/>baru`;
    expect(pushBodyText(html, 'html')).toBe(
      'Halo Budak Sambas\n• Satu & dua\n• Tiga • A\nbaris\nbaru',
    );
  });

  it('referensi didecode sekali; yang tak dikenal atau tidak valid dibiarkan', () => {
    expect(pushBodyText('&amp;lt;b&amp;gt; &lt;i&gt;', 'html')).toBe('&lt;b&gt; <i>');
    expect(pushBodyText('&foo; &constructor; &#0; &#x110000; &#x10FFFF;', 'html')).toBe(
      '&foo; &constructor; &#0; &#x110000; \u{10FFFF}',
    );
  });

  it('md: heading, tebal, dan link jadi teks', () => {
    expect(pushBodyText('# Judul\n**Tebal** [tautan](https://sambasku.com)', 'md')).toBe(
      'Judul\nTebal tautan',
    );
  });

  it('webview: URL jadi kosong, markup jadi teks', () => {
    expect(pushBodyText('https://sambasku.com/promo', 'webview')).toBe('');
    expect(pushBodyText('sambasku.com/promo', 'webview')).toBe('');
    expect(pushBodyText('<h1>Promo</h1><p>Isi</p>', 'webview')).toBe('Promo\nIsi');
  });
});

describe('buildFcmMessagePayload', () => {
  it('body tray teks polos, data tetap membawa body_type html', () => {
    const { message } = buildFcmMessagePayload(
      { token: 'tok' },
      { title: 'Judul', body: '<p>Isi <b>tebal</b></p>', bodyType: 'html' },
    );
    expect(message.notification.body).toBe('Isi tebal');
    expect(message.data).toEqual({ body_type: 'html' });
  });
});
