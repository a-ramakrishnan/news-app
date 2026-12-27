// Groups articles about the same event, ranks the groups, and shapes the JSON the site reads.
const HOUR = 36e5;
const STOP = new Set('a an and are as at be been but by can could did do does for from had has have he her his how i if in into is it its may more most new no not of off on one or our out over says said say she should so some than that the their them then there these they this to under up us was we were what when where which who why will with would you your after before about against amid during first last year years day days week time people man woman world news live update updates watch video report reports latest two three today here just like get make back set could now least dozen end start kill killed dead die'.split(' '));

const stem = w => w.length > 4 ? w.replace(/(ies)$/, 'y').replace(/([^s])s$/, '$1') : w;
export const tokens = s => s.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replace(/[’']s\b/g, '')
  .split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 1 && !STOP.has(w)).map(stem);

/** Capitalised words that aren't opening a sentence: mostly people, places and organisations. */
const names = a => new Set([a.title, a.summary].flatMap(s => [...s.matchAll(/(?<=[\p{L}\p{N},’'] )\p{Lu}[\p{L}]+/gu)].flatMap(m => tokens(m[0]))));

export function cluster(articles, { threshold = 0.25, windowHours = 40 } = {}) {
  const docs = articles.map(a => {
    const title = new Set(tokens(a.title)), v = new Map();
    for (const t of title) v.set(t, 2);
    for (const t of new Set(tokens(a.summary.slice(0, 220)))) v.set(t, (v.get(t) ?? 0) + 0.8);
    return { a, title, v, names: names(a) };
  });
  const df = new Map();
  for (const d of docs) for (const t of d.v.keys()) df.set(t, (df.get(t) ?? 0) + 1);
  for (const d of docs) {
    let len = 0;
    for (const [t, w] of d.v) { const x = w * Math.log(1 + docs.length / df.get(t)); d.v.set(t, x); len += x * x; }
    len = Math.sqrt(len) || 1;
    for (const [t, x] of d.v) d.v.set(t, x / len);
  }
  docs.sort((x, y) => x.a.at - y.a.at);
  const groups = [];
  for (const d of docs) {
    let best = null, score = threshold;
    for (const g of groups) {
      if (d.a.at - g.latest > windowHours * HOUR) continue;
      // Average similarity to every member, so one loose link can't chain two events together.
      let dot = 0;
      for (const [t, x] of d.v) dot += x * (g.sum.get(t) ?? 0);
      const s = dot / g.docs.length;
      if (s <= score) continue;
      if (!g.docs.some(o => [...d.title].filter(t => o.title.has(t)).length >= 2)) continue;
      // Both name names but none in common: probably two similar events, so ask for much closer wording.
      if (s < 0.5 && d.names.size && g.docs.every(o => o.names.size && ![...d.names].some(n => o.title.has(n) || o.names.has(n)) && ![...o.names].some(n => d.title.has(n)))) continue;
      best = g; score = s;
    }
    if (!best) groups.push(best = { docs: [], sum: new Map(), latest: 0 });
    best.docs.push(d); best.latest = Math.max(best.latest, d.a.at);
    for (const [t, x] of d.v) best.sum.set(t, (best.sum.get(t) ?? 0) + x);
  }
  return groups.map(g => g.docs.map(d => d.a));
}

// How much a lone story from each section counts towards the front page, unless feeds.json sets "front".
const FRONT = { world: 1, business: 0.9, culture: 0.65, sport: 0.65 };
const SOFT = /\bnews wrap\b|\btop headlines\b|\b(quiz|puzzle|crossword|sign up|newsletter|podcast|recipes?|gift guide|staffers recommend|our (favou?rite|picks)|in pictures|horoscope|wait wait)\b/i;

/** Orders by score, marking an outlet down each time it leads so no single one fills the page. */
function spread(stories) {
  const left = [...stories].sort((x, y) => y.score - x.score), out = [], used = {};
  const now = s => s.score * 0.86 ** (used[s.items[0].source] ?? 0);
  while (left.length && out.length < 40) {
    let b = 0;
    for (let i = 1; i < left.length; i++) if (now(left[i]) > now(left[b])) b = i;
    const [s] = left.splice(b, 1), src = s.items[0].source;
    used[src] = (used[src] ?? 0) + 1; out.push(s);
  }
  return [...out, ...left];
}

export function buildEdition({ articles, config, health = [], now = Date.now(), maxAgeHours = 72, sample = false }) {
  const sections = Object.fromEntries(config.sections.map(s => [s.id, s]));
  const limit = id => sections[id]?.maxAgeHours ?? maxAgeHours;
  const outletOf = a => (a.outlet ?? config.sources[a.source] ?? a.source).toLowerCase();
  const seen = new Map(), titles = new Set();
  for (const a of articles) {
    const title = `${outletOf(a)} ${a.title.toLowerCase()}`;
    // An outlet may list one article under both World and India: a section marked "prefer" keeps it.
    if (seen.has(a.url) && sections[a.section]?.prefer && now - a.at < limit(a.section) * HOUR) seen.get(a.url).section = a.section;
    if (now - a.at >= limit(a.section) * HOUR || seen.has(a.url) || titles.has(title)) continue;
    seen.set(a.url, { ...a }); titles.add(title);
  }
  const order = Object.keys(config.sources);

  const stories = cluster([...seen.values()]).map(items => {
    const outlets = new Set(items.map(outletOf)).size;
    const value = a => (a.image ? 3 : 0) + (a.summary ? 2 : 0) - order.indexOf(a.source) * 0.15 - (a.rank ?? 20) * 0.03;
    const lead = items.reduce((x, y) => value(y) > value(x) ? y : x);
    const votes = {};
    for (const a of items) votes[a.section] = (votes[a.section] ?? 0) + 1;
    const section = Object.keys(votes).reduce((x, y) => votes[y] > votes[x] ? y : x, lead.section);
    const age = (now - Math.max(...items.map(a => a.at))) / HOUR;
    const rank = Math.min(...items.map(a => a.rank ?? 20));
    const score = (1 + 1.1 * Math.log2(outlets) + 0.7 * Math.max(0, 1 - rank / 8) + (lead.image ? 0.25 : 0)) * Math.exp(-age / 20 * maxAgeHours / limit(section)) // slower topics fade more slowly
      * (outlets > 1 ? 1 : sections[section]?.front ?? FRONT[section] ?? 0.85) * (SOFT.test(lead.title) ? 0.3 : 1);
    const rest = items.filter(a => a !== lead).sort((x, y) => y.at - x.at);
    return { id: lead.id, section, outlets, score: +score.toFixed(3), items: [lead, ...rest].map(({ rank, ...a }) => a) };
  });

  return { generatedAt: now, sample, sections: config.sections, sources: config.sources, health, stories: spread(stories) };
}
