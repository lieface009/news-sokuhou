import { describe, expect, it } from 'vitest';
import { decode, parseFeed, stripHtml, toText, trimSiteName } from '../api/_lib/parseFeed';
import { checkUrl, isPublicAddress } from '../api/_lib/safeFetch';
import { GET, resolveTarget } from '../api/feed';

const rss = (items: string) => `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>テスト新聞</title>${items}</channel></rss>`;

describe('RSSの読み取り', () => {
  it('RSS 2.0：日時・紹介文・画像を本物の値で取る', () => {
    const f = parseFeed(rss(`<item><title><![CDATA[A&amp;B社が新工場]]></title><link>https://example.com/1</link>
      <description><![CDATA[<img src="https://example.com/a.jpg" alt=""><p>熊本に新しい工場を建てると発表した。</p><a>続きを読む...</a>]]></description>
      <pubDate>Tue, 22 Dec 2026 08:00:00 +0900</pubDate></item>`), 'テスト');
    expect(f.items).toEqual([{
      title: 'A&B社が新工場', url: 'https://example.com/1', source: 'テスト', excerpt: '熊本に新しい工場を建てると発表した。',
      publishedAt: Date.UTC(2026, 11, 21, 23), image: 'https://example.com/a.jpg',
    }]);
  });
  it('RSS 1.0（RDF）：エスケープされたHTMLも読む', () => {
    const f = parseFeed(`<?xml version="1.0"?><rdf:RDF xmlns:rdf="x"><channel><title>CNN</title></channel>
      <item><title>見出し</title><link>https://example.com/2</link><dc:date>2026-12-21T18:33:00+09:00</dc:date>
      <description>&lt;img src="https://example.com/b.jpg"/&gt;これは記事の紹介文です。...</description></item></rdf:RDF>`);
    expect(f.items[0]).toMatchObject({ source: 'CNN', publishedAt: Date.UTC(2026, 11, 21, 9, 33), image: 'https://example.com/b.jpg', excerpt: 'これは記事の紹介文です。...' });
  });
  it('Atom：alternateのリンクを選ぶ', () => {
    const f = parseFeed(`<feed><title>P</title><entry><title>T1</title><link rel="edit" href="https://example.com/x"/><link rel="alternate" href="https://example.com/3"/>
      <published>2026-12-21T15:05:17Z</published><summary>要約がここに入ります。</summary></entry></feed>`);
    expect(f.items[0]).toMatchObject({ url: 'https://example.com/3', publishedAt: Date.UTC(2026, 11, 21, 15, 5, 17) });
  });
  it('Googleニュース：媒体名を分け、リンク集の説明欄は使わない', () => {
    const f = parseFeed(rss(`<item><title>AI - 新時代 - 日本新聞</title><link>https://news.google.com/rss/articles/abc?oc=5</link>
      <description>&lt;a href="x"&gt;AI - 新時代&lt;/a&gt; 日本新聞</description><source url="https://n.example">日本新聞</source></item>`));
    expect(f.items[0]).toMatchObject({ title: 'AI - 新時代', source: '日本新聞', excerpt: null, image: null, publishedAt: null });
  });
  it('危ないリンクと空の見出しは捨てる', () => {
    const f = parseFeed(rss('<item><title>x</title><link>javascript:alert(1)</link></item><item><title></title><link>https://example.com</link></item>'));
    expect(f.items).toEqual([]);
  });
  it('見出しの後ろの媒体名と分野を外す。本文の区切りは残す', () => {
    const cut = (s: string) => trimSiteName(s, ['東洋経済オンライン']);
    expect(cut('AIの話 | ビジネス | 東洋経済オンライン')).toBe('AIの話');
    expect(cut('AIの話 | 東洋経済オンライン')).toBe('AIの話');
    expect(cut('A｜B')).toBe('A｜B');
  });
  it('海外の報道は、英語版のGoogleニュースで探す', () => {
    expect(resolveTarget(new URLSearchParams({ en: 'chip smuggling' }))?.url).toMatch(/chip%20smuggling.*hl=en-US/);
  });
  it('RSSでないものは断る', () => expect(() => parseFeed('<html><body>x</body></html>')).toThrow('RSS'));
  it('文字参照とタグ', () => {
    expect(decode('&#12354;&#x3044;&amp;&unknown;&#99999999;')).toBe('あい&&unknown;');
    expect(stripHtml('<script>bad()</script>本文<br>次')).toBe('本文 次');
  });
  it('Shift_JISも読める', () => {
    const bytes = Buffer.concat([Buffer.from('<?xml version="1.0" encoding="Shift_JIS"?><a>'), Buffer.from([0x93, 0xfa, 0x96, 0x7b]), Buffer.from('</a>')]);
    expect(toText(bytes, 'text/xml')).toContain('日本');
  });
});

describe('取得先の安全確認', () => {
  it.each(['127.0.0.1', '10.1.2.3', '169.254.169.254', '192.168.0.1', '172.20.0.1', '100.100.0.1', '0.0.0.0', '::1', '::ffff:127.0.0.1', 'fd00::1', 'fe80::1', '64:ff9b::7f00:1', '2002:7f00:1::', '255.255.255.255'])(
    '%s へは行かない', (ip) => expect(isPublicAddress(ip)).toBe(false));
  it.each(['8.8.8.8', '2606:4700::1111'])('%s は通す', (ip) => expect(isPublicAddress(ip)).toBe(true));
  it.each(['http://example.com/', 'file:///etc/passwd', 'https://127.0.0.1/', 'https://2130706433/', 'https://[::1]/', 'https://a:b@example.com/', 'https://example.com:8080/', 'なにか'])(
    '%s は断る', (u) => expect(() => checkUrl(u)).toThrow());
  it('名前が自分自身を指す時も断る', async () => {
    const r = await GET(new Request('http://localhost/api/feed?url=https%3A%2F%2Flocalhost%2Ffeed'));
    expect(r.status).toBe(502);
    expect(await r.json()).toEqual({ error: 'このURLは使えません' });
  });
  it('指定の解釈', async () => {
    const r = (q: string) => resolveTarget(new URLSearchParams(q));
    expect(r('src=cnn')?.name).toBe('CNN.co.jp');
    expect(r('src=nope')).toBeNull();
    expect(r(`q=${'あ'.repeat(61)}`)).toBeNull();
    expect(r('q=A%26B')?.url).toContain('A%26B');
    expect((await GET(new Request('http://localhost/api/feed'))).status).toBe(400);
  });
});
