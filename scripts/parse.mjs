// Turns RSS 2.0, RSS 1.0 (RDF) and Atom into one flat article shape.
import { XMLParser } from 'fast-xml-parser';
import { createHash } from 'node:crypto';

const xml = new XMLParser({
  ignoreAttributes: false, attributeNamePrefix: '@', textNodeName: '#',
  parseTagValue: false, parseAttributeValue: false, trimValues: true,
  processEntities: false, // decoded below; the parser caps expansions, which long feeds exceed
});

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', mdash: '—', ndash: '–', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', eacute: 'é', pound: '£', euro: '€', copy: '©', bull: '•' };
export const decode = s => String(s).replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (all, e) => {
  if (e[0] !== '#') return NAMED[e] ?? NAMED[e.toLowerCase()] ?? all;
  const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1));
  return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
});

const list = v => v == null ? [] : Array.isArray(v) ? v : [v];
const text = v => { const x = list(v)[0]; return x == null ? '' : typeof x === 'object' ? String(x['#'] ?? '') : String(x); };

/** Markup or escaped markup in, plain text out. */
export const plain = v => decode(decode(text(v)).replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<\/?[a-z!][^>]*>/gi, ' ')).replace(/\s+/g, ' ').trim();

export function clip(s, max = 320) {
  if (s.length <= max) return s;
  const cut = s.slice(0, max), stop = cut.lastIndexOf('. ');
  return stop > max * 0.5 ? cut.slice(0, stop + 1) : cut.slice(0, cut.lastIndexOf(' ')).replace(/[,;:–—-]$/, '') + '…';
}

/** http(s) only, tracking parameters removed. Returns '' for anything else. */
export function cleanUrl(raw, base) {
  try {
    const u = new URL(decode(raw).trim(), base);
    if (!/^https?:$/.test(u.protocol)) return '';
    for (const k of [...u.searchParams.keys()]) if (/^(utm_|at_|cmp$|ref$|traffic_source$|ftcamp$|partner$|emc$|smid$)/i.test(k)) u.searchParams.delete(k);
    u.hash = '';
    return u.href;
  } catch { return ''; }
}

function image(item) {
  const found = [];
  const add = (n, type) => { if (n?.['@url'] && (type || /^image/.test(n['@type'] ?? '') || n['@medium'] === 'image' || /\.(jpe?g|png|webp|avif)/i.test(n['@url']))) found.push({ url: n['@url'], w: Number(n['@width']) || 1 }); };
  const media = node => {
    list(node?.['media:content']).forEach(n => { add(n); list(n['media:thumbnail']).forEach(t => add(t, true)); });
    list(node?.['media:thumbnail']).forEach(n => add(n, true));
  };
  media(item); list(item['media:group']).forEach(media);
  list(item.enclosure).forEach(n => add(n));
  if (!found.length) {
    const html = decode(text(item['content:encoded']) || text(item.content) || text(item.description) || text(item.summary));
    const m = html.match(/<img[^>]+src=["']([^"']+)["'][^>]*>/i);
    if (m && !/width=["']1["']|pixel|tracking/i.test(m[0])) found.push({ url: m[1], w: 1 });
  }
  let url = found.sort((a, b) => b.w - a.w)[0]?.url;
  if (!url) return '';
  // Keep the query string whole: some publishers sign their image URLs.
  try { url = new URL(decode(url)); } catch { return ''; }
  if (!/^https?:$/.test(url.protocol)) return '';
  url.protocol = 'https:';
  return url.href.replace(/(ichef\.bbci\.co\.uk\/(?:ace\/)?(?:standard|news)\/)\d+\//, '$1976/')
    .replace(/(npr\.brightspotcdn\.com\/dims3\/.*?\/resize\/)\d+x\d+!?\//, '$11100/'); // originals run to 5,000 px
}

const link = item => {
  const links = list(item.link);
  const pick = links.find(l => typeof l === 'object' && (l['@rel'] ?? 'alternate') === 'alternate' && l['@href']);
  return pick?.['@href'] || text(item.link) || (/^https?:/.test(text(item.guid)) ? text(item.guid) : '');
};

export const idFor = url => createHash('sha1').update(url).digest('hex').slice(0, 10);

export function parseFeed(body, feed, now = Date.now()) {
  const doc = xml.parse(body);
  const items = list(doc.rss?.channel?.item ?? doc.feed?.entry ?? doc['rdf:RDF']?.item);
  if (!doc.rss && !doc.feed && !doc['rdf:RDF']) throw new Error('not an RSS or Atom feed');
  const drop = feed.drop && new RegExp(feed.drop, 'i');
  return items.map((item, rank) => {
    const url = cleanUrl(link(item), feed.url);
    let title = plain(item.title);
    // Topic searches mix many publishers: "Headline - Publisher", with the publisher named separately.
    const outlet = feed.search ? plain(item.source) : '';
    if (outlet && title.endsWith(` - ${outlet}`)) title = title.slice(0, -outlet.length - 3);
    if (drop?.test(title)) return null;
    const at = Date.parse(text(item.pubDate) || text(item.published) || text(item['dc:date']) || text(item.updated));
    if (!url || !title || !Number.isFinite(at)) return null;
    let summary = feed.noSummary || feed.search ? '' : clip(plain(item.description ?? item.summary ?? item['content:encoded'] ?? item.content).replace(/\s*(Continue reading\.*|Read more\.*|\[…\]|\[\.\.\.\])\s*$/i, ''));
    if (summary === title) summary = '';
    return { id: idFor(url), title, url, ...(outlet && { outlet: outlet.replace(/^https?:\/\/(www\.)?|\/$/g, '') }), summary, source: feed.source, section: feed.section, at: Math.min(at, now), image: image(item), rank };
  }).filter(Boolean);
}
