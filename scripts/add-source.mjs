// Checks a proposed news source and, if its feed is usable, adds it to feeds.json.
// Run by .github/workflows/add-source.yml, or by hand:
//   node scripts/add-source.mjs --name "The Hindu" --address https://www.thehindu.com --category World [--check]
import { appendFile, readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { get } from './fetch.mjs';
import { parseFeed, plain } from './parse.mjs';
import { tokens } from './edition.mjs';

const HOUR = 36e5, AUTO = /^(choose for me|)$/i;

/** Reads the "### Label" sections that both the app and the GitHub form write. */
export function readRequest(body = '') {
  const field = label => (body.match(new RegExp(`###\\s*${label}\\s*\\n+([^\\n]*)`, 'i'))?.[1] ?? '').replace(/^_No response_$/, '').trim();
  return { name: field('Name'), address: field('Address'), category: field('Category') };
}

const slug = s => s.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replace(/[^a-z0-9]+/g, '').slice(0, 24);
const same = u => u.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '').toLowerCase();

/** The feed at this address, or the first working one a web page there points to. */
export async function findFeed(address, fetchText = get) {
  let url;
  try { url = new URL(/^[a-z]+:/i.test(address) ? address : `https://${address}`); } catch { throw new Error('That isn’t a web address.'); }
  if (url.protocol === 'http:') url.protocol = 'https:';
  if (url.protocol !== 'https:' || !url.hostname.includes('.') || /^[\d.]+$|^\[|\.(local|internal|localhost)$/.test(url.hostname) || url.port || url.username) throw new Error('Use a public https:// address.');
  const attempt = async href => { const body = await fetchText(href); return { url: href, body, items: parseFeed(body, { url: href, source: 'x', section: 'x' }) }; };
  let page;
  try { page = await fetchText(url.href); }
  catch (e) {
    const code = e.cause?.code || e.message;
    throw new Error(/HTTP (401|403|429)/.test(code) ? `The site refuses automated requests from GitHub (${code}), so its news can’t be collected.` : /HTTP 404/.test(code) ? 'There’s no page at that address (HTTP 404).' : `The site didn’t answer (${code}).`);
  }
  try { return { url: url.href, items: parseFeed(page, { url: url.href, source: 'x', section: 'x' }) }; } catch { /* a web page: look for its feed */ }
  const linked = [...page.matchAll(/<link\b[^>]*>/gi)].map(m => m[0]).filter(t => /type=["']?application\/(rss|atom)\+xml/i.test(t) && !/comments/i.test(t))
    .map(t => t.match(/href=["']?([^"'\s>]+)/i)?.[1]).filter(Boolean);
  const guesses = ['feed', 'rss', 'rss.xml', 'feed.xml', 'atom.xml', 'index.xml'].map(p => `/${p}`);
  for (const c of [...new Set([...linked, ...guesses])].slice(0, 10)) {
    try {
      const u = new URL(plain(c), url); if (u.protocol === 'http:') u.protocol = 'https:';
      if (u.protocol !== 'https:') continue;
      const hit = await attempt(u.href); if (hit.items.length) return hit;
    } catch { /* try the next one */ }
  }
  throw new Error('No RSS or Atom feed was found there. Look for an “RSS” link on the site and use that address.');
}

/** The section whose current stories share the most distinctive words with these headlines. */
export function suggest(items, stories, sections) {
  const bags = new Map(sections.map(s => [s.id, new Map()])), df = new Map();
  for (const s of stories) for (const t of new Set(s.items.flatMap(a => tokens(`${a.title} ${a.summary}`)))) { const b = bags.get(s.section); if (b) b.set(t, (b.get(t) ?? 0) + 1); }
  for (const b of bags.values()) for (const t of b.keys()) df.set(t, (df.get(t) ?? 0) + 1);
  const mine = new Map();
  for (const a of items) for (const t of new Set(tokens(`${a.title} ${a.summary}`))) mine.set(t, (mine.get(t) ?? 0) + 1);
  const idf = t => Math.log(1 + sections.length / (df.get(t) ?? sections.length));
  const ranked = sections.map(s => {
    let dot = 0, len = 0; const b = bags.get(s.id);
    for (const [t, n] of b) { const w = Math.log(1 + n) * idf(t); len += w * w; if (mine.has(t)) dot += w * Math.log(1 + mine.get(t)) * idf(t); }
    return { ...s, score: len ? dot / Math.sqrt(len) : 0 };
  }).sort((x, y) => y.score - x.score);
  return { best: ranked[0], sure: ranked[0].score > 0 && ranked[0].score > 1.2 * (ranked[1]?.score ?? 0) };
}

/** Same layout as the hand-written file: one entry per line. */
export function format(c) {
  const line = o => `    { ${Object.entries(o).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(', ')} }`;
  return `{\n  "sections": [\n${c.sections.map(line).join(',\n')}\n  ],\n  "sources": {\n${Object.entries(c.sources).map(([k, v]) => `    ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n')}\n  },\n  "feeds": [\n${c.feeds.map(line).join(',\n')}\n  ]\n}\n`;
}

/** Returns { ok, report, config }. Never throws for a bad source: the report says what is wrong. */
export async function check(request, config, { stories = [], now = Date.now(), fetchText } = {}) {
  const name = plain(request.name ?? '').replace(/[<>[\]`|*_@#\\]/g, '').trim().slice(0, 40), fail = why => ({ ok: false, report: `### ❌ Not added\n\n${why}\n\nEdit this request to correct it, and the check runs again.` });
  if (!name) return fail('Give the source a name.');
  let feed;
  try { feed = await findFeed((request.address ?? '').trim(), fetchText); } catch (e) { return fail(e.message); }
  const known = config.feeds.find(f => f.url && same(f.url) === same(feed.url));
  if (known) return fail(`That feed is already in Halftone, under ${config.sections.find(s => s.id === known.section).name}.`);
  const { items } = feed;
  if (!items.length) return fail(`There’s a feed at \`${feed.url}\`, but it has no dated articles.`);

  const guess = suggest(items, stories, config.sections);
  const asked = (request.category ?? '').trim(), auto = AUTO.test(asked);
  const section = auto ? (guess.sure ? guess.best : null) : config.sections.find(s => [s.id, s.name.toLowerCase()].includes(asked.toLowerCase()));
  if (!section) return fail(auto ? `The feed works, but it isn’t clear which category fits${guess.best.score ? ` (closest: ${guess.best.name})` : ''}. Pick one.` : `There’s no category called “${plain(asked).replace(/[<>[\]`|*_@#\\]/g, '')}”.`);

  const hours = config.sections.find(s => s.id === section.id).maxAgeHours ?? 72, fresh = items.filter(a => now - a.at < hours * HOUR), newest = Math.max(...items.map(a => a.at));
  if (!fresh.length) return fail(`The feed works but looks abandoned: its newest article is from ${new Date(newest).toISOString().slice(0, 10)}, and ${section.name} only shows the last ${hours / 24} days.`);

  const share = f => `${items.filter(f).length} of ${items.length}`;
  const id = Object.entries(config.sources).find(([, n]) => n.toLowerCase() === name.toLowerCase())?.[0] ?? (config.sources[slug(name)] || !slug(name) ? `${slug(name)}${config.feeds.length}` : slug(name));
  const next = structuredClone(config), topics = next.sources.topics;
  next.sources[id] ??= name;
  if (topics) { delete next.sources.topics; next.sources.topics = topics; }
  next.feeds.push({ source: id, section: section.id, url: feed.url });
  const quote = a => `- ${a.title.replace(/[<>[\]`|*_@#\\]/g, '').slice(0, 140)}`;
  return { ok: true, config: next, name, section: section.name, report: [`### ✅ ${name} works`, '', '| Check | Result |', '|---|---|', `| Feed | \`${feed.url}\` |`, `| Category | ${section.name}${auto ? ' (chosen from its headlines)' : ''} |`, `| Recent enough to show | ${fresh.length} of ${items.length} articles |`, `| Newest article | ${new Date(newest).toISOString().slice(0, 16).replace('T', ' ')} UTC |`, `| With a photo | ${share(a => a.image)} |`, `| With a summary | ${share(a => a.summary)} |`,
    '', ...(!auto && guess.sure && guess.best.id !== section.id ? [`Its headlines look closer to **${guess.best.name}**. It’s filed under ${section.name}, as you asked.`, ''] : []), 'Latest headlines:', '', ...[...fresh].sort((x, y) => y.at - x.at).slice(0, 3).map(quote)].join('\n') };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const arg = k => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : undefined; };
  const file = new URL('../feeds.json', import.meta.url), config = JSON.parse(await readFile(file, 'utf8'));
  const request = process.env.REQUEST_BODY ? readRequest(process.env.REQUEST_BODY) : { name: arg('name') ?? process.env.NAME, address: arg('address') ?? process.env.ADDRESS, category: arg('category') ?? process.env.CATEGORY };
  let stories = [];
  try { stories = JSON.parse(await get('https://a-ramakrishnan.github.io/news-app/data/news.json')).stories; } catch { /* no suggestion without the current edition */ }
  const result = await check(request, config, { stories });
  const dry = process.argv.includes('--check') || process.env.CHECK_ONLY === 'true';
  if (result.ok && !dry) await writeFile(file, format(result.config));
  const report = result.ok ? `${result.report}\n\n${dry ? 'This was only a check. Nothing was added.' : 'Added. It appears on the site in about two minutes.'}` : result.report;
  console.log(report);
  await writeFile(process.env.REPORT_FILE ?? '/dev/null', report);
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, report);
  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `added=${result.ok && !dry}\n`);
}
