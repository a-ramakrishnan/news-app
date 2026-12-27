// Finds what the news is concentrated on: names and recurring phrases, and countries.
import { PLACES } from './geo.js';

const STOP = new Set('a an and are as at be been being but by can could did do does for from had has have he her hers his how i if in into is it its may might more most new no nor not of off on or our out over own she should so some than that the their them then there these they this those to too under up us very was we were what when where which while who whom why will with would you your about above after again against all also am among amid any around because before below between both during each ever every few further here him himself itself just let like many me much must my never now off once one only other ours same such through until upon via yet says said say saying told according first second last next two three four five six seven eight nine ten year years month months week weeks day days time times today tonight yesterday tomorrow back get gets got go goes going make makes made take takes taken taking come comes set see sees seen show shows use used uses using way ways part people man men woman women news latest live update updates watch video report reports reported announces announced appointed including early late least set earlier later ago near across since still well good best big old high low top long little another even may per vs percent million billion trillion'.split(' '));
const BAN = new Set('january february march april may june july august september october november december monday tuesday wednesday thursday friday saturday sunday mr mrs ms dr sir boxing here’s it’s i’m inc ltd plc ceo lakh crore test'.split(' '));
const norm = w => w.replace(/^(\p{Lu}{2,})s$/u, '$1').toLowerCase().replace(/’/g, "'").replace(/'s$/, '').replace(/^'|'$/g, '').replace(/\.(?=.)|\.$/g, '');
const stem = w => w.length > 4 ? w.replace(/centre/, 'center').replace(/([^s])s$/, '$1') : w;
const words = s => s.match(/[\p{L}\p{N}][\p{L}\p{N}.&’'-]*/gu) ?? [];
const keyOf = ws => ws.map(w => stem(norm(w))).filter(w => /[\p{L}\p{N}]/u.test(w)).join(' ');
// Countries and nationalities belong on the world map, not among the topics.
const COUNTRY = new RegExp(`^(?:${PLACES.map(p => p[0].replace(/[.()]/g, '\\$&')).join('|')}|UK|US|U\\.S\\.|\\p{Lu}\\p{Ll}+(?:ian|ians|ish|ese|nch|eli|elis|qi|rab)|Dutch|German|Germans|African|American|Americans|European|Europe|Africa|Asia)$`, 'u');
const titleCase = s => { const w = words(s).filter(x => x.length > 3).slice(1); return w.length > 2 && w.filter(x => /^\p{Lu}/u.test(x)).length / w.length > 0.65; };

export function topics(stories, { ignore = [], limit = 36, min = 3 } = {}) {
  const skip = new Set(ignore.map(n => keyOf(words(n)))), outlets = [...skip].filter(Boolean), docs = [], forms = new Map(), middle = new Set();
  const offer = (ws, atStart) => {
    while (ws.length && (STOP.has(norm(ws[0])) || BAN.has(norm(ws[0])))) { ws = ws.slice(1); atStart = false; }
    while (ws.length && (STOP.has(norm(ws.at(-1))) || BAN.has(norm(ws.at(-1))))) ws = ws.slice(0, -1);
    if (!ws.length || ws.length > 4 || (ws.length === 1 && norm(ws[0]).length < 2) || /^\d/.test(ws[0])) return;
    const key = keyOf(ws), form = ws.join(' ').replace(/[’']s$/, '').replace(/[.'’-]+$/, '');
    if (!key || skip.has(key) || outlets.some(o => key.startsWith(`${o} `)) || COUNTRY.test(form)) return;
    if (!forms.has(key)) forms.set(key, new Map());
    const f = forms.get(key); f.set(form, (f.get(form) ?? 0) + 1);
    if (!atStart || ws.length > 1) middle.add(key);
  };
  for (const story of stories) for (const a of story.items) {
    docs.push({ story, raw: `${a.title} ${a.summary}`, text: ` ${keyOf(words(`${a.title} . ${a.summary}`))} ` });
    const parts = [...(titleCase(a.title) ? [] : [a.title]), ...a.summary.split(/(?<=[.!?])\s+/)];
    for (const p of parts) for (const m of p.matchAll(/\p{Lu}[\p{L}\p{N}.&’'-]*(?:\s+(?:(?:of|de|al|bin|&)\s+)?\p{Lu}[\p{L}\p{N}.&’'-]*)*/gu)) offer(m[0].split(/\s+/), m.index < 2);
    // Recurring two and three word phrases catch subjects that aren't proper names.
    for (const p of [a.title, a.summary]) {
      const w = words(p);
      for (const n of [2, 3]) for (let i = 0; i + n <= w.length; i++) {
        const g = w.slice(i, i + n);
        if (g.every(x => !STOP.has(norm(x)) && !BAN.has(norm(x)) && !/^\d/.test(x) && x.length > 2)) offer(g, false);
      }
    }
  }
  const found = [];
  for (const [key, f] of forms) {
    if (!middle.has(key)) continue;
    const hits = docs.filter(d => d.text.includes(` ${key} `)); if (hits.length < min) continue;
    const phrase = key.includes(' '), set = new Set(hits.map(d => d.story));
    if (set.size < 2) continue; // one event's wording, not a recurring subject
    const name = [...f].sort((x, y) => y[0].includes('&') - x[0].includes('&') || y[1] - x[1])[0][0];
    // A lone word that also turns up uncapitalised is ordinary vocabulary ("Hit", "World").
    if (!phrase && hits.some(d => words(d.raw).includes(name.toLowerCase()))) continue;
    found.push({ key, name: name[0].toUpperCase() + name.slice(1), articles: hits.length, stories: [...set], docs: new Set(hits), rank: hits.length * (phrase ? 1.3 : 1) });
  }
  // An abbreviation and its full name are one subject: "Global Capability Centres (GCC)".
  for (const s of found.filter(t => /^\p{Lu}{2,5}$/u.test(t.name))) {
    const full = found.find(t => t.key.includes(' ') && t.key.split(' ').map(w => w[0]).join('') === s.name.toLowerCase());
    if (!full) continue;
    full.docs = new Set([...full.docs, ...s.docs]); full.stories = [...new Set([...full.stories, ...s.stories])];
    full.name += ` (${s.name})`; full.articles = full.docs.size; full.rank = full.articles * 1.3; s.rank = 0;
  }
  found.sort((x, y) => y.rank - x.rank || y.key.length - x.key.length);
  const out = [];
  for (const t of found) {
    if (!t.rank) continue;
    // "Trump" and "Donald Trump", or two phrases for one event, are one subject.
    if (out.some(o => { const both = [...t.docs].filter(d => o.docs.has(d)).length, less = Math.min(t.docs.size, o.docs.size), kin = t.key.split(' ').some(w => o.key.split(' ').includes(w)); return both >= less * (kin ? 0.5 : 0.8); })) continue;
    out.push(t); if (out.length === limit) break;
  }
  return out.sort((x, y) => y.articles - x.articles);
}

const FINDERS = PLACES.map(([name, lon, lat, re]) => ({ name, lon, lat, re: new RegExp(`(?<![\\p{L}\\p{N}])(?:${re})(?![\\p{L}\\p{N}])`, 'u') }));
export function places(stories) {
  return FINDERS.map(({ re, ...p }) => {
    const set = new Set(); let articles = 0;
    for (const s of stories) for (const a of s.items) if (re.test(a.title) || re.test(a.summary)) { articles++; set.add(s); }
    return { ...p, articles, stories: [...set] };
  }).filter(p => p.articles).sort((x, y) => y.articles - x.articles);
}

/** Squarified treemap: rectangles whose area matches each value, kept close to square. */
export function treemap(values, W, H) {
  const total = values.reduce((a, b) => a + b, 0) || 1, areas = values.map(v => v / total * W * H), out = [];
  let x = 0, y = 0, w = W, h = H, row = [];
  const worst = (r, side) => { const s = r.reduce((a, b) => a + b, 0); return Math.max(side * side * Math.max(...r) / (s * s), s * s / (side * side * Math.min(...r))); };
  const lay = () => {
    const s = row.reduce((a, b) => a + b, 0);
    if (w >= h) { const d = s / h; let t = y; for (const a of row) { out.push({ x, y: t, w: d, h: a / d }); t += a / d; } x += d; w -= d; }
    else { const d = s / w; let t = x; for (const a of row) { out.push({ x: t, y, w: a / d, h: d }); t += a / d; } y += d; h -= d; }
    row = [];
  };
  for (const a of areas) {
    const side = Math.min(w, h);
    if (row.length && worst([...row, a], side) > worst(row, side)) lay();
    row.push(a);
  }
  if (row.length) lay();
  return out;
}
