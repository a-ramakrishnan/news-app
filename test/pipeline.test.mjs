import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { clip, cleanUrl, parseFeed, plain } from '../scripts/parse.mjs';
import { buildEdition, cluster } from '../scripts/edition.mjs';
import { demoEdition } from '../scripts/demo.mjs';

const now = Date.parse('2026-01-02T12:00:00Z');
const feed = { source: 'x', section: 'world', url: 'https://x.test/rss' };
const rss = item => `<?xml version="1.0"?><rss version="2.0" xmlns:media="m"><channel><title>T</title>${item}</channel></rss>`;
const art = (title, source, hours, extra = {}) => ({ id: title + source, url: `https://${source}.test/${encodeURIComponent(title)}`, title, summary: '', source, section: 'world', image: '', at: now - hours * 36e5, rank: 5, ...extra });

test('reads RSS: entities, markup, tracking params, widest image', () => {
  const [a] = parseFeed(rss(`<item><title><![CDATA[AT&amp;T &#8217;wins&#8217;]]></title><link>https://x.test/a?utm_source=rss&amp;id=2#top</link>
    <description>&lt;p&gt;Hello &lt;b&gt;there&lt;/b&gt;&lt;/p&gt;&lt;script&gt;bad()&lt;/script&gt;</description><pubDate>Fri, 02 Jan 2026 10:00:00 GMT</pubDate>
    <media:content url="http://i.test/s.jpg?a=1&amp;s=sig" width="100"/><media:content url="http://i.test/l.jpg?a=1&amp;s=sig" width="700"/></item>`), feed, now);
  assert.equal(a.title, 'AT&T ’wins’');
  assert.equal(a.url, 'https://x.test/a?id=2');
  assert.equal(a.summary, 'Hello there');
  assert.equal(a.image, 'https://i.test/l.jpg?a=1&s=sig');
});

test('reads Atom and RDF', () => {
  const [a] = parseFeed(`<feed xmlns="a"><entry><title type="html">One</title><link rel="self" href="https://x.test/self"/><link rel="alternate" href="https://x.test/1"/><published>2026-01-02T09:00:00Z</published><content type="html">&lt;img src="https://i.test/1.jpg"&gt;Body</content></entry></feed>`, feed, now);
  assert.deepEqual([a.url, a.image, a.summary], ['https://x.test/1', 'https://i.test/1.jpg', 'Body']);
  const [b] = parseFeed(`<rdf:RDF xmlns:rdf="r"><item><title>Two</title><link>https://x.test/2</link><dc:date>2026-01-02T08:00:00Z</dc:date></item></rdf:RDF>`, feed, now);
  assert.equal(b.title, 'Two');
});

test('drops unsafe links and undated items, clamps future dates, rejects HTML', () => {
  assert.equal(parseFeed(rss(`<item><title>A</title><link>javascript:alert(1)</link><pubDate>Fri, 02 Jan 2026 10:00:00 GMT</pubDate></item><item><title>B</title><link>https://x.test/b</link></item>`), feed, now).length, 0);
  assert.equal(parseFeed(rss(`<item><title>C</title><link>https://x.test/c</link><pubDate>Fri, 09 Jan 2026 10:00:00 GMT</pubDate></item>`), feed, now)[0].at, now);
  assert.throws(() => parseFeed('<html><body>Blocked</body></html>', feed, now));
  assert.equal(cleanUrl('data:text/html,x'), '');
});

test('text helpers', () => {
  assert.equal(plain('5 &lt; 6 &amp;amp; rising'), '5 < 6 & rising');
  assert.ok(clip('word '.repeat(200)).length <= 321);
});

test('groups the same event and keeps different events apart', () => {
  const groups = cluster([
    art('Central bank holds interest rates and hints at spring cut', 'a', 3), art('Interest rates held as central bank signals spring cut', 'b', 2),
    art('Bank robbery suspects held after chase', 'c', 2), art('Telescope finds water vapour on distant planet', 'a', 1),
    art('Interest in distant galaxies rises', 'b', 1), art('Night trains return to northern line', 'c', 1),
  ]);
  assert.equal(groups.length, 5);
  assert.equal(Math.max(...groups.map(g => g.length)), 2);
});

test('similar wording about different places is not one event', () => {
  assert.equal(cluster([
    art('At least 14 elderly people killed in retirement home fire in Brazil', 'a', 3), art('Israeli fire kills at least 4 people in Gaza, and other Mideast news', 'b', 2),
    art('Dragons end 22-game losing streak against Cardiff', 'a', 3), art('Ipswich end four-match losing streak with draw against Brentford', 'b', 2),
    art('Boko Haram attack kills dozens of Chadian soldiers', 'a', 3), art('Boko Haram kills 56 Chad soldiers near Niger border, army says', 'b', 2),
  ]).length, 5);
});

test('edition removes duplicates and stale items, and ranks wide coverage first', () => {
  const e = buildEdition({ now, config: { sections: [], sources: { a: 'A', b: 'B' } }, articles: [
    art('Alone but newer headline', 'a', 1), art('Treaty protects high seas', 'a', 2), art('High seas treaty protects ocean', 'b', 2),
    art('Treaty protects high seas', 'a', 2), art('Ancient history entirely', 'a', 100)] });
  assert.equal(e.stories.length, 2);
  assert.equal(e.stories[0].outlets, 2);
});

test('topic searches name the real publisher and drop ticker pages', () => {
  const body = rss(['Enzyme plant opens', 'Enzyme Co Stock Forecast'].map((t, i) => `<item><title>${t} - Food &amp;amp; Co</title><link>https://news.test/${i}</link><pubDate>Fri, 02 Jan 2026 10:00:00 GMT</pubDate><description>x</description><source url="https://f.test">Food &amp;amp; Co</source></item>`).join(''));
  const items = parseFeed(body, { ...feed, search: 'enzymes', drop: 'stock' }, now);
  assert.deepEqual(items.map(a => [a.title, a.outlet, a.summary]), [['Enzyme plant opens', 'Food & Co', '']]);
});

test('slower sections keep stories longer', () => {
  const config = { sections: [{ id: 'slow', maxAgeHours: 336 }], sources: { a: 'A' } };
  const e = buildEdition({ now, config, articles: [art('Centre opens in Pune', 'a', 200, { section: 'slow' }), art('Old world story', 'a', 200)] });
  assert.deepEqual(e.stories.map(s => s.section), ['slow']);
});

test('puzzles rank below news and one outlet cannot fill the top', () => {
  const e = buildEdition({ now, config: { sections: [], sources: { a: 'A', b: 'B' } }, articles: [
    art('Sunday Puzzle: new names', 'a', 1, { rank: 0 }), art('Ministers resign overnight', 'a', 1), art('Harbour reopens', 'a', 1), art('Glacier retreats', 'a', 1), art('Parliament votes', 'b', 2)] });
  const lead = e.stories.map(s => s.items[0]);
  assert.equal(lead.at(-1).title, 'Sunday Puzzle: new names');
  assert.ok(lead.slice(0, 2).some(a => a.source === 'b'));
});

test('feed config is consistent', async () => {
  const c = JSON.parse(await readFile(new URL('../feeds.json', import.meta.url)));
  for (const f of c.feeds) {
    assert.ok(c.sources[f.source], f.source); assert.ok(c.sections.some(s => s.id === f.section), f.section); assert.match(f.url ?? 'https:search', /^https:/); assert.ok(f.url || f.search); if (f.drop) new RegExp(f.drop);
  }
  assert.ok(demoEdition(c, now).stories.some(s => s.outlets >= 4));
});
