// Works out what the tools show from headlines and summaries alone. No guessing: everything
// here is counted or quoted from what the outlets published.
import { topics, places } from './tags.js';

/* ---------- agree ---------- */
const WORDS = Object.fromEntries('two three four five six seven eight nine ten eleven twelve'.split(' ').map((w, i) => [w, i + 2]));
const VALUE = '(?<![\\p{L}\\p{N}.,-])(?:[$€£₹]|Rs\\.? ?)?(\\d[\\d,]*(?:\\.\\d+)?|' + Object.keys(WORDS).join('|') + ')';
const TOLL = [['killed', '(?:kill(?:s|ed|ing)?|dead|die[sd]?|deaths?|lives|toll(?: \\p{Ll}+){0,2} to)'], ['injured', '(?:injur(?:es?|ed|ing)|wounded|wounds|hurt)'], ['arrested', '(?:arrest(?:s|ed)?|detained|held)'], ['missing', '(?:missing)']];
const TOLLS = TOLL.map(([name, re]) => [name, new RegExp(`${VALUE}(?: (?:people|others|more|civilians|children|soldiers|workers|men|women|passengers|were|are|have been|left|feared|killed and))* ${re}(?![\\p{L}])`, 'giu'), new RegExp(`(?<![\\p{L}])${re} (?:at least |over |more than |nearly |about |around |up to )?${VALUE}(?!\\d|[,.]\\d|%| ?(?:years?|months?|days?|hours?|am|pm|km|times)\\b)`, 'giu')]);
const AMOUNT = new RegExp(`((?:[$€£₹]|Rs\\.? ?)?\\d[\\d,]*(?:\\.\\d+)?(?:[ -]?(?:million|billion|trillion|lakh|crore|bn|mn)(?: crore)?| ?%| per ?cent| percent))`, 'giu');
const num = s => WORDS[s.toLowerCase()] ?? Number(s.replace(/,/g, ''));
const sentences = a => [a.title, ...(a.summary ?? '').split(/(?<=[.!?])\s+(?=\p{Lu})/u)].filter(Boolean);
const titleCase = s => { const w = (s.match(/[\p{L}’']+/gu) ?? []).filter(x => x.length > 3).slice(1); return w.length > 2 && w.filter(x => /^\p{Lu}/u.test(x)).length / w.length > 0.65; };
const fold = s => ` ${s.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replace(/[’']s\b/g, '').replace(/[^\p{L}\p{N}$€£₹%.]+/gu, ' ').replace(/\.(?=\s|$)/g, '').trim()} `;
const LOOSE = /^(the|a|an|this|that|these|those|he|she|it|we|they|his|her|its|in|on|at|but|and|or|for|from|with|after|before|when|while|what|why|how|who|if|as|is|are|was|here|there|former|president|prime|minister|mr|mrs|ms|dr|january|february|march|april|may|june|july|august|september|october|november|december|monday|tuesday|wednesday|thursday|friday|saturday|sunday|boxing|new|ex|ousted|acting|pm|cm|please|victim|sir|chief|senior)$/i;

/** Compares what each outlet's headline and summary mention. Returns facts, most widely reported first. */
export function compare(story, outletName) {
  const by = new Map();
  for (const a of story.items) { const n = outletName(a); if (!by.has(n)) by.set(n, []); by.get(n).push(a); }
  const outlets = [...by].map(([name, items]) => ({ name, id: name, items, lines: items.flatMap(a => sentences(a).map(text => ({ text, a, key: fold(text) }))) }));
  const facts = [], quote = (o, test) => o.lines.find(l => test(l));
  const add = (text, kind, test, extra = {}) => {
    const says = outlets.map(o => { const l = quote(o, test); return l ? { state: 1, text: l.text, a: l.a } : { state: 0 }; }), n = says.filter(s => s.state).length;
    if (n) facts.push({ text, kind, n, says, ...extra });
  };

  // Tolls: the one kind of figure that can safely be compared between outlets.
  for (const [name, before, after] of TOLLS) {
    const says = outlets.map(o => {
      for (const l of [...o.lines].sort((x, y) => y.a.at - x.a.at)) for (const re of [before, after]) for (const m of l.text.matchAll(re)) { const v = num(m[1]); if (v > 0 && !(v >= 1900 && v <= 2100)) return { state: 1, v, text: l.text, a: l.a }; }
      return { state: 0 };
    }), told = says.filter(s => s.state);
    if (!told.length) continue;
    // A toll from an article about another country is another event.
    const where = says.map(s => s.state ? places([{ items: [s.a] }]).map(p => p.name) : []), main = where.find(w => w.length) ?? [];
    says.forEach((s, i) => { if (s.state && where[i].length && main.length && !where[i].some(p => main.includes(p))) { told.splice(told.indexOf(s), 1); says[i] = { state: 0 }; } });
    const count = new Map(); for (const s of told) count.set(s.v, (count.get(s.v) ?? 0) + 1);
    const common = [...count].sort((x, y) => y[1] - x[1] || y[0] - x[0])[0][0], n = count.get(common), differ = count.size > 1;
    for (const s of told) if (s.v !== common) s.state = 2;
    facts.push({ text: `${common.toLocaleString('en')} ${name}`, kind: 'Figure', n, differ, says });
  }
  const amounts = new Set(outlets.flatMap(o => o.lines.flatMap(l => [...l.text.matchAll(AMOUNT)].map(m => m[1].trim()))));
  const heard = new Set();
  for (const t of amounts) { const k = fold(t).trim(); if (heard.has(k)) continue; heard.add(k); add(t, 'Figure', l => l.key.includes(` ${k} `)); }

  // Names and places, plus phrases that more than one outlet uses.
  const own = new Set(outlets.flatMap(o => fold(o.name).trim())), names = new Map();
  const offer = (name, kind) => { const k = fold(name).trim(); if (k.length > 2 && !own.has(k) && !names.has(k)) names.set(k, { name, kind }); };
  for (const p of places(outlets)) names.set(fold(p.name).trim(), { name: p.name, kind: 'Place', test: l => p.stories.some(o => o.lines.includes(l)) && new RegExp(fold(p.name).trim().slice(0, 4), 'i').test(l.key) });
  for (const o of outlets) for (const l of o.lines) {
    if (titleCase(l.text)) continue;
    for (const m of l.text.matchAll(/\p{Lu}[\p{L}\p{N}’'-]*(?:\s+\p{Lu}[\p{L}\p{N}’'-]*)*/gu)) {
      let w = m[0].replace(/[’']s$/, '').split(/\s+/); const start = m.index < 2 && !/^(?:Mr|Mrs|Ms|Dr|Sir) /.test(m[0]);
      while (w.length && LOOSE.test(w[0])) w = w.slice(1);
      while (w.length && LOOSE.test(w.at(-1))) w = w.slice(0, -1);
      if (!w.length || w.length > 4 || (start && w.length === 1)) continue;
      // Nationalities repeat the place; compounds such as "pro-Government" aren't names.
      if (w.length === 1 && /-|(?:ian|ish|ese|eli|qi)s?$/u.test(w[0])) continue;
      offer(w.join(' '), 'Name');
    }
  }
  for (const t of topics(outlets, { min: 2, limit: 12 })) if (!t.name.split(' ').every(w => LOOSE.test(w))) offer(t.name, 'Phrase');
  // "Hasina" and "Sheikh Hasina" are one person: match on the surname, show the full name.
  const keys = [...names.keys()];
  for (const [k, { name, kind, test }] of names) {
    if (!k.includes(' ') && keys.some(o => o !== k && o.endsWith(` ${k}`))) continue;
    const surname = kind === 'Name' && k.includes(' ') && keys.includes(k.split(' ').at(-1)) ? k.split(' ').at(-1) : k;
    add(name, kind, test ?? (l => l.key.includes(` ${surname} `)));
  }

  // Drop anything that says no more than a fact already listed, for exactly the same outlets.
  facts.sort((x, y) => (y.differ ?? 0) - (x.differ ?? 0) || y.n - x.n || (x.kind === 'Figure' ? -1 : 1) - (y.kind === 'Figure' ? -1 : 1));
  const kept = [];
  for (const f of facts) {
    const k = fold(f.text);
    if (kept.some(o => { const j = fold(o.text); return (j.includes(k) || k.includes(j)) && o.says.every((s, i) => !f.says[i].state || s.state); })) continue;
    kept.push(f);
  }
  const single = kept.filter(f => f.n === 1 && !f.differ), shared = kept.filter(f => f.n > 1 || f.differ);
  return { outlets: outlets.map(o => ({ name: o.name, items: o.items })), facts: [...shared.slice(0, 9), ...single.slice(0, 6)] };
}

/* ---------- minutes ---------- */
// One minute is a summary, three an article, five or more an article plus a second outlet's version.
export const PLANS = [[2, 'Kettle', [1, 1]], [5, 'Coffee', [3, 1, 1]], [10, 'Commute', [4, 3, 1, 1, 1]], [20, 'Lunch', [6, 5, 4, 3, 2]]];
/** Fills a plan from the ranked stories: unread first, at most two from one section. */
export function fill(minutes, stories, isRead, skip = new Set()) {
  const pool = stories.filter(s => !skip.has(s.id)), order = [...pool.filter(s => !isRead(s)), ...pool.filter(isRead)], per = {}, picks = [];
  for (const s of order) { if (picks.length === minutes.length) break; if ((per[s.section] ?? 0) >= 2) continue; per[s.section] = (per[s.section] ?? 0) + 1; picks.push(s); }
  // The longest slots go to the stories with most to compare.
  picks.sort((x, y) => y.outlets - x.outlets);
  return picks.map((s, i) => ({ s, min: minutes[i] }));
}

/* ---------- weight ---------- */
const INDIA = /(?<![\p{L}])(?:India|Indian|Indians|Bharat|Modi|Rupees?|Lok Sabha|Rajya Sabha|BJP|RBI|ISRO|Sensex|Nifty|crore|lakh|Delhi|Mumbai|Bengaluru|Bangalore|Hyderabad|Chennai|Kolkata|Pune|Ahmedabad|Jaipur|Lucknow|Kochi|Goa|Gurugram|Noida|Kerala|Keralam|Karnataka|Tamil Nadu|Telangana|Andhra Pradesh|Maharashtra|Gujarat|Rajasthan|Punjab|Haryana|Uttar Pradesh|Bihar|Odisha|Assam|Manipur|Kashmir|Ladakh|Jharkhand|Chhattisgarh|Uttarakhand|Himachal|West Bengal|Madhya Pradesh)(?![\p{L}])/u;
const HOUR = 36e5;
export const MEASURES = [
  ['Press coverage', s => s.outlets, n => `${n} ${n === 1 ? 'outlet' : 'outlets'}`],
  ['Closest to India', s => { const hit = s.items.filter(a => INDIA.test(a.title) || INDIA.test(a.summary ?? '')).length; return (hit + (s.section === 'india' ? s.items.length : 0)) / (2 * s.items.length) * Math.min(1.5, 1 + Math.log2(s.outlets) / 5); }, (_, s) => { const n = s.items.filter(a => INDIA.test(a.title) || INDIA.test(a.summary ?? '')).length; return n ? `India named in ${n} of ${s.items.length} ${s.items.length === 1 ? 'article' : 'articles'}` : s.section === 'india' ? 'From an India news feed' : 'No link to India found'; }],
  ['Moving fastest', (s, now) => s.items.filter(a => now - a.at < 6 * HOUR).length, n => n ? `${n} ${n === 1 ? 'article' : 'articles'} in 6 hours` : 'Nothing in 6 hours'],
];
/** Nine stories, three from the top of each measure, so changing the measure visibly changes the page. */
const ROUNDUP = /\bnews wrap\b|\btop headlines\b|\bother .{0,20}news\b/i;
export const isRoundup = s => ROUNDUP.test(s.items[0].title);
export function contenders(all, now) {
  const out = [], stories = all.filter(s => !isRoundup(s));
  for (let round = 0; out.length < 9 && round < 9; round++) for (const [, value] of MEASURES) {
    const s = [...stories].filter(x => !out.includes(x)).sort((x, y) => value(y, now) - value(x, now) || y.score - x.score)[0];
    if (s && out.length < 9) out.push(s);
  }
  return out;
}

/* ---------- dial ---------- */
/** Stories with a beginning and an end in the past day, each given a ring where it overlaps no other. */
export function arcs(stories, now, { rings = 6, limit = 10 } = {}) {
  const from = now - 24 * HOUR, out = [], lanes = Array.from({ length: rings }, () => []);
  const list = stories.map(s => { const at = s.items.map(a => a.at).filter(t => t >= from && t <= now).sort((x, y) => x - y); return { s, a: at[0], b: at.at(-1), n: at.length }; })
    .filter(x => x.n > 1 && x.b - x.a > 0.4 * HOUR).sort((x, y) => y.s.outlets - x.s.outlets || y.n - x.n).slice(0, limit).sort((x, y) => (y.b - y.a) - (x.b - x.a));
  for (const x of list) {
    const lane = lanes.findIndex(l => l.every(o => x.a > o.b + HOUR * 1.2 || x.b < o.a - HOUR * 1.2));
    if (lane < 0) continue;
    lanes[lane].push(x); out.push({ ...x, lane });
  }
  return out;
}
