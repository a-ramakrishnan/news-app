// Stories that run for days. The publish job keeps them in data/threads.json, long after
// their articles have dropped out of the edition. Shared by the pipeline and the page.
const DAY = 864e5, KEEP_DAYS = 45, MAX_THREADS = 300, MAX_STEPS = 60;

const short = a => ({ id: a.id, at: a.at, title: a.title, summary: (a.summary ?? '').slice(0, 220), url: a.url, source: a.source, ...(a.outlet && { outlet: a.outlet }) });
const last = t => t.items.at(-1).at;

/** Adds this edition's stories to the archive. A story continues a thread when they share an article. */
export function growThreads(threads, stories, now = Date.now()) {
  const out = threads.map(t => ({ ...t, items: [...t.items] })), home = new Map();
  for (const t of out) for (const a of t.items) home.set(a.id, t);
  for (const s of stories) {
    if (s.items.length < 2) continue;
    const votes = new Map();
    for (const a of s.items) { const t = home.get(a.id); if (t) votes.set(t, (votes.get(t) ?? 0) + 1); }
    let t = [...votes].sort((x, y) => y[1] - x[1] || y[0].items.length - x[0].items.length)[0]?.[0];
    const fresh = s.items.filter(a => !home.has(a.id));
    if (!t) { t = { id: s.items.reduce((x, y) => y.at < x.at ? y : x).id, items: [] }; out.push(t); }
    for (const a of fresh) { t.items.push(short(a)); home.set(a.id, t); }
    t.section = s.section; t.title = s.items[0].title;
  }
  return prune(out, now);
}

function prune(threads, now) {
  for (const t of threads) {
    t.items.sort((x, y) => x.at - y.at);
    // Keep how it began and everything recent.
    if (t.items.length > MAX_STEPS) t.items = [...t.items.slice(0, 5), ...t.items.slice(5 - MAX_STEPS)];
  }
  const worth = t => (last(t) - t.items[0].at) / DAY + t.items.length / 10 - (now - last(t)) / DAY / 3;
  return threads.filter(t => t.items.length > 1 && now - last(t) < KEEP_DAYS * DAY).sort((x, y) => worth(y) - worth(x)).slice(0, MAX_THREADS);
}

/** Joins two copies of the archive, so losing one of them loses nothing. */
export function mergeThreads(a, b, now = Date.now()) {
  const out = a.map(t => ({ ...t, items: [...t.items] })), home = new Map();
  for (const t of out) for (const x of t.items) home.set(x.id, t);
  for (const t of b) {
    const mine = out.find(o => o.id === t.id) ?? home.get(t.items.find(x => home.has(x.id))?.id);
    const fresh = t.items.filter(x => !home.has(x.id));
    if (mine) mine.items.push(...fresh); else if (fresh.length) out.push({ ...t, items: fresh });
    for (const x of fresh) home.set(x.id, mine ?? out.at(-1));
  }
  return prune(out, now);
}

const words = s => new Set(s.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 3));
/** Folds near-identical reports of one development into a single step. */
export function steps(items) {
  const out = [];
  for (const a of [...items].sort((x, y) => x.at - y.at)) {
    const w = words(a.title), same = out.find(s => a.at - s.at < DAY * 1.5 && s.sets.some(o => { const both = [...w].filter(x => o.has(x)).length; return both / Math.max(1, Math.min(w.size, o.size)) >= 0.6; }));
    if (same) { same.also.push(a); same.sets.push(w); if (!same.summary) same.summary = a.summary; } else out.push({ ...a, also: [], sets: [w] });
  }
  return out.map(({ sets, ...s }) => s);
}
