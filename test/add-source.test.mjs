import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { check, findFeed, format, readRequest, suggest } from '../scripts/add-source.mjs';

const text = await readFile(new URL('../feeds.json', import.meta.url), 'utf8'), config = JSON.parse(text);
const now = Date.parse('2026-01-02T12:00:00Z');
const rss = (title, day = '02') => `<rss><channel><item><title>${title}</title><link>https://n.test/1</link><pubDate>${day} Jan 2026 08:00:00 GMT</pubDate></item></channel></rss>`;
const web = pages => async url => { if (!(url in pages)) throw new Error('HTTP 404'); if (pages[url] instanceof Error) throw pages[url]; return pages[url]; };
const ask = (over, pages, opts) => check({ name: 'News Test', address: 'https://n.test/rss', category: 'World', ...over }, config, { now, fetchText: web(pages), ...opts });

test('feeds.json keeps its layout when rewritten', () => assert.equal(format(config), text));

test('reads the request written by the app and by the GitHub form', () => {
  assert.deepEqual(readRequest('### Name\r\n\r\nThe Hindu\r\n\r\n### Address\r\n\r\nhttps://a.test\r\n\r\n### Category\r\n\r\nWorld'), { name: 'The Hindu', address: 'https://a.test', category: 'World' });
  assert.equal(readRequest('### Name\n\n_No response_').name, '');
});

test('adds a working feed under the chosen category', async () => {
  const r = await ask({}, { 'https://n.test/rss': rss('Talks resume') });
  assert.ok(r.ok, r.report);
  assert.deepEqual(r.config.feeds.at(-1), { source: 'newstest', section: 'world', url: 'https://n.test/rss' });
  assert.equal(r.config.sources.newstest, 'News Test');
  assert.equal(config.sources.newstest, undefined);
});

test('finds the feed a website links to', async () => {
  const f = await findFeed('n.test', web({ 'https://n.test/': '<html><link rel="alternate" type="application/rss+xml" href="/world.xml"></html>', 'https://n.test/world.xml': rss('Hello') }));
  assert.equal(f.url, 'https://n.test/world.xml');
});

test('explains each kind of failure', async () => {
  const no = async (over, pages, re) => { const r = await ask(over, pages); assert.equal(r.ok, false); assert.match(r.report, re); };
  await no({}, { 'https://n.test/rss': new Error('HTTP 403') }, /refuses automated requests/);
  await no({}, { 'https://n.test/rss': '<html>Hi</html>' }, /No RSS or Atom feed/);
  await no({}, { 'https://n.test/rss': rss('Old').replace('2026', '2024') }, /abandoned.*2024-01-02/);
  await no({ category: 'Gardening' }, { 'https://n.test/rss': rss('Hi') }, /no category called/);
  await no({ name: '' }, {}, /a name/);
  for (const address of ['http://127.0.0.1/x', 'https://[::1]/', 'https://localhost/', 'file:///etc/passwd', 'https://x.internal/']) await no({ address }, {}, /public https|web address/);
  await no({ address: 'http://www.france24.com/en/rss/' }, { 'https://www.france24.com/en/rss/': rss('Hi') }, /already in Halftone, under World/);
});

test('chooses a category from the headlines, or asks when unsure', async () => {
  const story = (section, title) => ({ section, items: [{ title, summary: '' }] });
  const stories = [story('science', 'Telescope spots twin planets orbiting faint star'), story('science', 'Astronomers map planets near a dying star'), story('business', 'Retailer profits fall as shoppers cut back'), story('world', 'Parliament dissolved after vote')];
  assert.equal(suggest([{ title: 'Astronomers find planets around star', summary: '' }], stories, config.sections).best.id, 'science');
  const pages = t => ({ 'https://n.test/rss': rss(t) });
  assert.equal((await ask({ category: 'Choose for me' }, pages('Astronomers find planets around star'), { stories })).section, 'Science');
  assert.match((await ask({ category: 'Choose for me' }, pages('Zebra xylophone'), { stories })).report, /Pick one/);
});

test('strips markup from names and headlines before they reach GitHub', async () => {
  const r = await ask({ name: 'Evil <b>@team</b> [x](y)' }, { 'https://n.test/rss': rss('Hi @everyone `code`') });
  assert.ok(r.ok); assert.doesNotMatch(r.report, /@|<b>|\]\(/);
});
