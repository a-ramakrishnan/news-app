// Builds dist/: the static site plus data/news.json.
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { parseFeed } from './parse.mjs';
import { buildEdition } from './edition.mjs';

const root = new URL('../', import.meta.url), dist = new URL('dist/', root);
const config = JSON.parse(await readFile(new URL('feeds.json', root), 'utf8'));
// A feed can be a search instead of a URL: Google News serves any search as RSS.
for (const f of config.feeds) if (f.search) f.url = `https://news.google.com/rss/search?hl=en-US&gl=US&ceid=US:en&q=${encodeURIComponent(f.search)}`;

async function get(url, tries = 2) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(15000), headers: { 'user-agent': 'Mozilla/5.0 (compatible; HalftoneReader/1.0; RSS)', accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*' } });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.text();
    } catch (e) { if (i >= tries) throw e; await new Promise(r => setTimeout(r, 1500)); }
  }
}

async function collect() {
  // The edition already online fills in for any feed that is down right now.
  let previous = [];
  if (process.env.PREVIOUS_URL) {
    try { previous = JSON.parse(await get(process.env.PREVIOUS_URL)).stories.flatMap(s => s.items); }
    catch (e) { console.log(`No previous edition (${e.message})`); }
  }
  const results = await Promise.all(config.feeds.map(async feed => {
    try {
      const items = parseFeed(await get(feed.url), feed);
      if (!items.length) throw new Error('no usable items');
      return { feed, items, ok: true };
    } catch (e) {
      return { feed, ok: false, error: e.cause?.code || e.message, items: previous.filter(a => a.source === feed.source && a.section === feed.section) };
    }
  }));
  for (const r of results) console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${String(r.items.length).padStart(3)}  ${r.feed.source}/${r.feed.section}${r.ok ? '' : `  ${r.error}`}`);
  if (!results.some(r => r.ok)) throw new Error('Every feed failed. Not publishing, so the current edition stays online.');
  return {
    articles: results.flatMap(r => r.items),
    health: results.map(r => ({ source: r.feed.source, section: r.feed.section, ok: r.ok, count: r.items.length })),
  };
}

let edition;
if (process.argv.includes('--demo')) edition = (await import('./demo.mjs')).demoEdition(config);
else edition = buildEdition({ ...(await collect()), config });

await rm(dist, { recursive: true, force: true });
await cp(new URL('site/', root), dist, { recursive: true });
await mkdir(new URL('data/', dist), { recursive: true });
await writeFile(new URL('data/news.json', dist), JSON.stringify(edition));
console.log(`\n${edition.stories.length} stories, ${edition.stories.filter(s => s.outlets > 1).length} covered by more than one outlet`);
