import { art } from './art.js';
import { mindmap, BRANCH } from './map.js';
import { topics, places, treemap } from './tags.js';
import { LAND } from './geo.js';
import { toolsPage } from './tools.js';
import { Player, canSpeak } from './player.js';

/* ---------- helpers ---------- */
const $ = s => document.querySelector(s);
/** Builds elements. Strings always become text nodes, so feed content can never inject markup. */
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(9).filter(k => k != null && k !== false && k !== ''));
  return el;
}
const icon = d => { const t = document.createElement('template'); t.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`; return t.content.firstChild; };
const SAVE = 'M6 3.5h12v17l-6-4.5-6 4.5z', SHARE = 'M12 15V3.5M7.5 8 12 3.5 16.5 8M5 12.5V20h14v-7.5';
const COMMENT = 'M20.5 12a8.5 8.5 0 1 1-3.4-6.8A8.5 8.5 0 0 1 20.5 12zM17 17l3.5 3.5', phone = matchMedia('(max-width: 760px)');
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const safe = url => /^https?:\/\//i.test(url) ? url : '#/';

/* ---------- state, kept in this browser only ---------- */
const KEY = 'halftone';
const store = { prefs: { theme: 'auto', size: '', font: '', view: 'page' }, hidden: [], read: [], saved: [], visit: 0 };
try { Object.assign(store, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { /* private mode or damaged data */ }
const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { /* not persisted; still works this session */ } };
const read = new Set(store.read);

// "New" means published since the previous visit. A reload within half an hour is the same visit.
let since = 0;
try {
  since = Number(sessionStorage.getItem('since')) || store.visit;
  sessionStorage.setItem('since', since);
} catch { since = store.visit; }
const stamp = () => { store.visit = Date.now(); persist(); };

let data = null, stories = [], shown = 24;
const outletName = a => a.outlet ?? data.sources[a.source] ?? a.source;
const sectionName = id => data.sections.find(s => s.id === id)?.name ?? id[0].toUpperCase() + id.slice(1);

/** Applies hidden outlets. A story survives while at least one visible outlet covers it. */
function visible() {
  const hidden = new Set(store.hidden);
  return data.stories.map(s => {
    const items = s.items.filter(a => !hidden.has(a.source));
    if (!items.length) return null;
    return items.length === s.items.length ? s : { ...s, items, outlets: new Set(items.map(outletName)).size };
  }).filter(Boolean);
}
const lead = s => s.items[0];
const outletKey = name => name.toLowerCase().replace(/^www\./, '').normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
const byline = a => h('a', { class: 'by', href: `#/source/${outletKey(outletName(a))}`, title: `More from ${outletName(a)}` }, outletName(a));
/** Every outlet with its stories, newest first, each led by that outlet's own article. */
let shelf = { from: null, map: new Map() };
function outlets() {
  if (shelf.from === stories) return shelf.map;
  const map = new Map();
  for (const s of stories) for (const name of new Set(s.items.map(outletName))) {
    const key = outletKey(name), own = s.items.find(a => outletName(a) === name);
    if (!map.has(key)) map.set(key, { key, name, main: false, stories: [] });
    map.get(key).stories.push(own === s.items[0] ? s : { ...s, items: [own, ...s.items.filter(a => a !== own)] });
  }
  for (const [id, name] of Object.entries(data.sources)) if (map.has(outletKey(name)) && id !== 'topics') map.get(outletKey(name)).main = true;
  for (const o of map.values()) o.stories.sort((x, y) => lead(y).at - lead(x).at);
  shelf = { from: stories, map };
  return map;
}
const outletList = () => [...outlets().values()].filter(o => o.main || o.stories.length > 1).sort((x, y) => y.main - x.main || (x.main ? x.name.replace(/^The /, '').localeCompare(y.name.replace(/^The /, '')) : y.stories.length - x.stories.length));
const isRead = s => s.items.some(a => read.has(a.id));
const isNew = s => since > 0 && !isRead(s) && Math.min(...s.items.map(a => a.at)) > since;
const isSaved = s => store.saved.some(x => x.id === s.id);

function markRead(id) {
  read.delete(id); read.add(id);
  store.read = [...read].slice(-1500); persist();
  document.querySelectorAll(`[data-ids~="${id}"]`).forEach(e => e.classList.add('read'));
}
function toggleSave(s, btn) {
  const on = !isSaved(s);
  store.saved = on ? [{ ...s, savedAt: Date.now() }, ...store.saved] : store.saved.filter(x => x.id !== s.id);
  persist();
  document.querySelectorAll(`[data-save="${s.id}"]`).forEach(b => { b.setAttribute('aria-pressed', on); });
  toast(on ? 'Saved' : 'Removed from saved', { label: 'Undo', run: () => toggleSave(s, btn) });
  if (route().page === 'saved') render(false);
}
async function share(a) {
  if (navigator.share) { try { await navigator.share({ title: a.title, url: a.url }); } catch { /* dismissed */ } return; }
  try { await navigator.clipboard.writeText(a.url); toast('Link copied'); } catch { toast('Couldn’t copy the link'); }
}

/* ---------- time ---------- */
function ago(t) {
  const m = Math.max(0, Math.round((Date.now() - t) / 6e4));
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  if (m < 60 * 24) return `${Math.floor(m / 60)} hr ago`;
  return new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}
const when = t => h('time', { datetime: new Date(t).toISOString(), title: new Date(t).toLocaleString(), 'data-t': t }, ago(t));
setInterval(() => document.querySelectorAll('time[data-t]').forEach(e => { e.textContent = ago(+e.dataset.t); }), 6e4);

/* ---------- story pieces ---------- */
function picture(s, eager) {
  const a = s.items.find(x => x.image), box = h('div', { class: 'pic' });
  const draw = () => box.replaceChildren(art(s.id, s.section));
  if (!a) { draw(); return box; }
  const img = h('img', { src: a.image, alt: '', loading: eager ? 'eager' : 'lazy', fetchpriority: eager ? 'high' : null, decoding: 'async', referrerpolicy: 'no-referrer' });
  img.addEventListener('error', draw, { once: true });
  box.append(img);
  return box;
}
const headline = (a, props) => h('a', { ...props, href: safe(a.url), target: '_blank', rel: 'noopener', onclick: () => markRead(a.id), onauxclick: e => e.button === 1 && markRead(a.id) }, a.title);
const saveButton = s => h('button', { class: 'icon', 'data-save': s.id, 'aria-pressed': String(isSaved(s)), 'aria-label': `Save: ${lead(s).title}`, title: 'Save', onclick: e => toggleSave(s, e.currentTarget) }, icon(SAVE));

function meta(s) {
  const a = lead(s);
  return h('div', { class: 'meta' },
    isNew(s) && h('b', { class: 'new' }, 'New'),
    byline(a), when(a.at),
    s.items.length > 1 && h('button', { class: 'cover', onclick: () => openCoverage(s) }, s.outlets > 1 ? plural(s.outlets, 'outlet') : `${s.items.length} articles`),
    saveButton(s));
}
function card(s, { kind = '', pic = false, summary = false, level = 'h3', eager = false } = {}) {
  const a = lead(s);
  return h('article', { class: `story ${kind} ${isRead(s) ? 'read' : ''}`, 'data-ids': s.items.map(x => x.id).join(' ') },
    pic && picture(s, eager),
    h('div', { class: 'words' }, h(level, null, headline(a)), summary && a.summary && h('p', null, a.summary), meta(s)));
}

// In a grid only real photos get a picture; the rest run as text, as a paper would set them.
const gridCard = s => { const pic = s.items.some(a => a.image); return card(s, { kind: pic ? '' : 'plain', pic, summary: true }); };

/* ---------- the interfaces ---------- */
const VIEWS = [['page', 'Standard'], ['map', 'Mindmap'], ['tags', 'Tag map'], ['play', 'Player'], ['tools', 'Tools']];
const view = () => VIEWS.some(([v]) => v === store.prefs.view) ? store.prefs.view : 'page';
function setView(v) {
  const was = view();
  // Choosing Tools again, while already there, goes back to the list of tools.
  if (v === 'tools' && was === 'tools' && route().page === 'front') store.prefs.tool = '';
  store.prefs.view = v; persist(); focus = null;
  const { page } = route();
  // Sections, sources and saved stories carry over between standard and player; the maps show everything.
  const carries = ['section', 'source', 'saved'].includes(page) ? v === 'play' || (v === 'page' && was === 'play') : page === 'list' && v === 'play';
  if (page === 'front' || carries) render(); else location.hash = '#/';
}
document.querySelectorAll('#views button').forEach(b => { b.onclick = () => setView(b.value); });
const mins = n => Math.max(1, Math.round(n));

/* ---------- pages ---------- */
function route() {
  const [page, arg] = location.hash.replace(/^#\/?/, '').split('/');
  if (page === 'section' && data?.sections.some(s => s.id === arg)) return { page, arg };
  if (page === 'source' && arg) return { page, arg: decodeURIComponent(arg) };
  if (page === 'sources') return { page };
  if (page === 'list' && LISTS[arg]) return { page, arg };
  return { page: page === 'saved' || page === 'about' ? page : 'front' };
}

function catchupBand() {
  const n = catchupList().length;
  const left = catchupList().filter(s => !isRead(s)).length;
  return h('section', { class: 'band catch' }, h('div', { class: 'inner' },
    h('div', null, h('h2', null, left ? `Catch up in ${plural(Math.max(1, Math.round(left * 0.35)), 'minute')}` : 'You’re caught up'),
      h('p', null, left ? `The ${left === n ? n : `${left} left of today’s ${n}`} biggest stories, one at a time, and then it ends.` : `You’ve been through today’s ${n} biggest stories.`)),
    h('button', { class: 'solid', onclick: openCatchup }, left ? 'Start' : 'Go again')));
}

function front() {
  const [top, ...rest] = stories;
  // The lead wants a picture; take the best-ranked story near the top that has one.
  const main = stories.slice(0, 4).find(s => s.items.some(a => a.image)) ?? top;
  const side = [top, ...rest].filter(s => s !== main).slice(0, 5);
  const used = new Set([main, ...side]);
  const wide = stories.filter(s => s.outlets > 1 && !used.has(s)).sort((a, b) => b.outlets - a.outlets || b.score - a.score).slice(0, 6);
  wide.forEach(s => used.add(s));
  const fresh = stories.filter(isNew).length;
  const today = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  return [
    h('div', { class: 'inner dateline' }, h('h1', null, today), h('p', null, 'Updated ', when(data.generatedAt), fresh > 0 && `, ${fresh} new since your last visit`)),
    h('section', { class: 'inner hero', 'aria-label': 'Top stories' },
      card(main, { kind: 'lead', pic: true, summary: true, level: 'h2', eager: true }),
      h('div', { class: 'rail' }, side.map((s, i) => card(s, { summary: i === 0 })))),
    catchupBand(),
    wide.length > 1 && h('section', { class: 'inner block' }, h('h2', { class: 'title' }, 'Most covered'),
      h('div', { class: 'wide' }, wide.map(s => h('div', { class: 'tally' }, h('button', { class: 'count', onclick: () => openCoverage(s), 'aria-label': `Compare ${s.outlets} outlets` }, h('strong', null, s.outlets), 'outlets'), card(s))))),
    data.sections.map((sec, i) => {
      const all = stories.filter(s => s.section === sec.id && !used.has(s)).slice(0, 5);
      if (!all.length) return null;
      const hero = all.find(s => s.items.some(a => a.image)) ?? all[0], others = all.filter(s => s !== hero);
      return h('section', { class: 'inner block' }, h('h2', { class: 'title' }, h('a', { href: `#/section/${sec.id}` }, sec.name)),
        h('div', { class: `split ${i % 2 ? 'flip' : ''}` }, card(hero, { kind: 'big', pic: true, summary: true }),
          others.length > 0 && h('div', { class: `pairs ${others.length < 3 ? 'few' : ''}` }, others.map(s => card(s, { summary: true })))));
    }),
  ];
}

/* ---------- mindmap: the front page on larger screens ---------- */
let focus = null;
const inkFor = section => BRANCH[Math.max(0, data.sections.findIndex(s => s.id === section)) % BRANCH.length];
/** An outlet's initial on its section's ink, standing in for a logo. */
function avatar(s, a = lead(s), colour = inkFor(s.section)) {
  const el = h('span', { class: 'avatar', 'aria-hidden': 'true' }, outletName(a).replace(/^(the|www\.)\s*/i, '')[0].toUpperCase());
  el.style.background = colour; el.style.color = colour === '#ffd400' || colour === '#00a7e1' ? '#121212' : '#fff';
  return el;
}
function thumb(s, colour) {
  const a = s.items.find(x => x.image); if (!a) return avatar(s, lead(s), colour);
  const img = h('img', { class: 'avatar', src: a.image, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' });
  img.addEventListener('error', () => img.replaceWith(avatar(s, lead(s), colour)), { once: true });
  return img;
}
function mapPage() {
  const n = catchupList().filter(s => !isRead(s)).length, now = new Date(), fresh = stories.filter(isNew).length;
  return h('section', { class: 'mapwrap' }, h('div', { class: 'mapbar' }, h('p', null, 'Updated ', when(data.generatedAt), fresh > 0 && `, ${fresh} new since your last visit`),
      focus && h('a', { class: 'line', href: `#/section/${focus}` }, `All ${stories.filter(s => s.section === focus).length} in ${sectionName(focus)}`)),
    mindmap({ h, sections: data.sections, stories, badge: thumb, isRead, openStory: openCoverage, focus, narrow: phone.matches,
      onFocus: id => { const from = document.activeElement?.dataset.section; focus = id; render(false); if (from) $(`.branch[data-section=${from}]`)?.focus({ preventScroll: true }); },
      centre: h('button', { onclick: openCatchup }, h('h1', null, now.toLocaleDateString(undefined, { weekday: 'long' }), h('br'), now.toLocaleDateString(undefined, { day: 'numeric', month: 'long' })), h('span', null, n ? `Catch up on ${n}` : 'You’re caught up')) }));
}

/* ---------- phone: a feed of posts under a tray of section stories ---------- */
let posts = 10, watcher;
function tray() {
  const ring = (label, face, seen, run, name) => h('button', { class: `ring ${seen ? 'seen' : ''}`, onclick: run, 'aria-label': name }, h('span', null, face), label);
  const big = catchupList(), a = big.find(s => s.items.some(x => x.image));
  const face = s => picture(s);
  return h('div', { class: 'tray', role: 'group', 'aria-label': 'Stories by section' },
    big.length > 0 && ring('Top 10', face(a ?? big[0]), big.every(isRead), openCatchup, 'Catch up on the top stories'),
    h('a', { class: 'ring seen', href: '#/sources' }, h('span', null, h('i', { class: 'srcs' }, icon('M4 6.5h16M4 12h16M4 17.5h10'))), 'Sources'),
    data.sections.map(sec => { const set = stories.filter(s => s.section === sec.id).slice(0, 8); return set.length ? ring(sec.name, face(set.find(s => s.items.some(x => x.image)) ?? set[0]), set.every(isRead), () => openCatchup(set), `${sec.name} stories`) : null; }));
}
function post(s, eager) {
  const a = lead(s), many = s.outlets > 1, slides = many ? s.items.filter((x, i) => i && outletName(x) !== outletName(a)).slice(0, 5) : [];
  const dots = slides.length > 0 && h('div', { class: 'dots', 'aria-hidden': 'true' }, [s, ...slides].map((_, i) => h('i', { class: i ? '' : 'on' })));
  let last = 0;
  const reel = h('div', { class: 'reel', onscroll: e => { if (dots) { const i = Math.round(e.target.scrollLeft / e.target.clientWidth); [...dots.children].forEach((d, k) => { d.className = k === i ? 'on' : ''; }); } },
    onclick: e => { if (e.target.closest('a')) return; if (e.timeStamp - last < 350) { if (!isSaved(s)) toggleSave(s); pop(reel.parentNode); last = 0; } else last = e.timeStamp; } },
    picture(s, eager), slides.map(x => { const q = h('div', { class: 'quote' }, h('b', null, outletName(x)), h('h3', null, headline(x)), when(x.at)); q.style.background = inkFor(s.section); q.style.color = ['#ffd400', '#00a7e1'].includes(inkFor(s.section)) ? '#121212' : '#fff'; return q; }));
  const text = a.summary && h('p', { class: 'caption' }, a.summary);
  if (text) text.addEventListener('click', () => text.classList.add('full'));
  return h('article', { class: `post ${isRead(s) ? 'read' : ''}`, 'data-ids': s.items.map(x => x.id).join(' ') },
    h('header', null, avatar(s), h('div', null, h('b', null, byline(a)), h('span', null, sectionName(s.section))), isNew(s) && h('b', { class: 'new' }, 'New')),
    h('div', { class: 'frame' }, reel),
    h('div', { class: 'acts' }, many && h('button', { onclick: () => openCoverage(s), 'aria-label': `Compare ${s.outlets} outlets` }, icon(COMMENT), h('b', null, s.outlets)), h('button', { onclick: () => share(a), 'aria-label': 'Share' }, icon(SHARE)), dots, saveButton(s)),
    h('h2', null, headline(a)), text,
    h('div', { class: 'under' }, many && h('button', { onclick: () => openCoverage(s) }, `See how ${s.outlets} outlets tell it`), when(a.at)));
}
function pop(frame) { const b = h('div', { class: 'pop' }, icon(SAVE)); frame.append(b); setTimeout(() => b.remove(), 800); }
function feed(list) {
  watcher?.disconnect();
  const box = h('section', { class: 'feed' }), end = h('div', { class: 'feedend' }); let n = 0;
  const more = to => { list.slice(n, to).forEach((s, i) => box.append(post(s, n + i === 0))); n = Math.min(to, list.length); posts = Math.max(posts, n); if (n >= list.length) { watcher.disconnect(); end.replaceChildren(h('h2', null, 'You’re all caught up'), h('p', null, `That’s everything in this edition, ${plural(list.length, 'story', 'stories')}.`)); } };
  watcher = new IntersectionObserver(e => { if (e[0].isIntersecting) more(n + 10); }, { rootMargin: '1200px' });
  more(posts); if (n < list.length) watcher.observe(end);
  return [box, end];
}

/* ---------- by source ---------- */
let sourceSection = '';
function sourcesPage() {
  const list = outletList(), box = o => h('a', { class: 'outlet', href: `#/source/${o.key}` }, avatar(o.stories[0]), h('div', null, h('h3', null, o.name), h('p', null, lead(o.stories[0]).title), h('small', null, plural(o.stories.length, 'story', 'stories'), ', latest ', when(lead(o.stories[0]).at))));
  const group = (title, set) => set.length > 0 && h('section', { class: 'inner block' }, h('h2', { class: 'title' }, title), h('div', { class: 'outlets' }, set.map(box)));
  return [h('div', { class: 'inner dateline' }, h('h1', null, 'Browse by source'), h('p', null, 'Newest stories first, one outlet at a time')), group('Outlets', list.filter(o => o.main)), group('Also found through topic searches', list.filter(o => !o.main).slice(0, 30))];
}
function sourcePage(key) {
  const o = outlets().get(key);
  if (!o) return [h('div', { class: 'inner empty' }, h('h1', null, 'No stories from this source'), h('p', null, 'It has nothing in this edition, or it’s turned off in settings.'), h('a', { class: 'solid', href: '#/sources' }, 'All sources'))];
  const kinds = data.sections.filter(x => o.stories.some(s => s.section === x.id)); if (!kinds.some(x => x.id === sourceSection)) sourceSection = '';
  const list = o.stories.filter(s => !sourceSection || s.section === sourceSection);
  const head = h('div', { class: 'inner dateline' }, h('div', null, h('a', { class: 'crumb', href: '#/sources' }, 'All sources'), h('h1', null, o.name)), h('p', null, plural(list.length, 'story', 'stories'), ', newest first'),
    kinds.length > 1 && h('div', { class: 'kinds', role: 'group', 'aria-label': 'Section' }, [{ id: '', name: 'All' }, ...kinds].map(x => h('button', { 'aria-pressed': String(sourceSection === x.id), onclick: () => { sourceSection = x.id; shown = 24; posts = 10; render(false); } }, x.name))));
  if (phone.matches) return [head, feed(list)];
  const first = list.slice(0, 6).find(s => lead(s).image) ?? list[0], rest = list.filter(s => s !== first);
  return [head, h('section', { class: 'inner' }, card(first, { kind: 'lead across', pic: true, summary: true, level: 'h2', eager: true })), h('section', { class: 'inner grid' }, rest.slice(0, shown).map(gridCard)),
    rest.length > shown && h('div', { class: 'inner more' }, h('button', { class: 'solid', onclick: () => { shown += 24; render(false); } }, `Show ${Math.min(24, rest.length - shown)} more`))];
}

/* ---------- tag map ---------- */
let tagMode = 'topics', tagSection = '';
const shade = (v, max) => Math.min(4, Math.floor(4.999 * Math.sqrt(v / max)));
function openList(title, list) {
  $('#sheet').replaceChildren(h('header', null, h('h2', null, title), closeButton()), h('div', { class: 'body listing' }, canSpeak && h('button', { class: 'line', onclick: () => { $('#sheet').close(); player.load(list, 0, title); } }, icon(PLAY), 'Listen to these'), list.map(s => card(s))));
  open($('#sheet'));
}
function treePicture(tags) {
  const max = tags[0].articles, box = h('div', { class: 'tree' });
  const tiles = tags.map(t => h('button', { class: `s${shade(t.articles, max)}`, title: `${t.name}: ${plural(t.articles, 'article')} in ${plural(t.stories.length, 'story', 'stories')}`, onclick: () => openList(t.name, t.stories) }, h('b', null, t.name), h('span', null, t.articles)));
  box.append(...tiles);
  new ResizeObserver(() => {
    const W = box.clientWidth, H = box.clientHeight; if (!W) return;
    treemap(tags.map(t => t.articles), W, H).forEach((r, i) => {
      const e = tiles[i], size = Math.max(12, Math.min(46, Math.sqrt(r.w * r.h) / 5.2, r.w / (Math.max(...tags[i].name.split(' ').map(w => w.length)) * 0.68 + 0.9)));
      Object.assign(e.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w - 2}px`, height: `${r.h - 2}px`, fontSize: `${size}px` });
      e.classList.toggle('tiny', r.w < 54 || r.h < 34);
    });
  }).observe(box);
  return box;
}
function worldPicture(spots) {
  const NS = 'http://www.w3.org/2000/svg', el = (n, at) => { const e = document.createElementNS(NS, n); for (const k in at) e.setAttribute(k, at[k]); return e; };
  const X = lon => (lon + 180) / 2.5, Y = lat => (79.25 - lat) / 2.5, max = spots[0].articles;
  const svg = el('svg', { viewBox: '0 0 144 54', role: 'group', 'aria-label': 'World map of coverage' });
  let d = '';
  LAND.forEach((row, y) => [...row].forEach((c, i) => { const v = parseInt(c, 16); for (let b = 0; b < 4; b++) if (v & (8 >> b)) d += `M${i * 4 + b + 0.5} ${y + 0.5}h0`; }));
  svg.append(el('path', { d, class: 'land' }));
  const shown = spots.slice(0, 60).map(p => ({ ...p, x: X(p.lon), y: Y(p.lat), r: Math.max(0.75, 5.6 * Math.sqrt(p.articles / max)) }));
  const taken = shown.map(({ x, y, r }) => ({ x: x - r, y: y - r, w: 2 * r, h: 2 * r })), names = el('g', { class: 'names' });
  shown.forEach((p, i) => {
    const { x, y, r } = p, g = el('g', { class: 'spot', tabindex: 0, role: 'button', 'aria-label': `${p.name}, ${plural(p.articles, 'article')}` });
    const go = () => openList(p.name, p.stories);
    g.addEventListener('click', go); g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
    const tip = el('title', {}); tip.textContent = `${p.name}: ${plural(p.articles, 'article')}`;
    g.append(tip, el('circle', { cx: x, cy: y, r: Math.max(r, 2), class: 'hit' }), el('circle', { cx: x, cy: y, r }));
    // Name the biggest places wherever a label has clear space.
    const w = p.name.length * 1.2, h = 2.2;
    const spot = i < 16 && [[x + r + 0.6, y - 1.1], [x - r - 0.6 - w, y - 1.1], [x - w / 2, y - r - 2.7], [x - w / 2, y + r + 0.5]].map(([bx, by]) => ({ x: bx, y: by, w, h }))
      .find(b => b.x > 0 && b.x + w < 144 && !taken.some(o => b.x < o.x + o.w && o.x < b.x + b.w && b.y < o.y + o.h && o.y < b.y + b.h));
    if (spot) { taken.push(spot); const t = el('text', { x: spot.x + w / 2, y: spot.y + 1.8, 'text-anchor': 'middle' }); t.textContent = p.name; names.append(t); }
    svg.append(g);
  });
  svg.append(names);
  return h('div', { class: 'world' }, svg);
}
function tagPage() {
  const pool = tagSection ? stories.filter(s => s.section === tagSection) : stories, total = pool.reduce((n, s) => n + s.items.length, 0);
  const ignore = [...Object.values(data.sources), ...new Set(pool.flatMap(s => s.items.map(a => a.outlet).filter(Boolean)))];
  let list = tagMode === 'places' ? places(pool) : topics(pool, { ignore, limit: phone.matches ? 10 : 32, min: 3 });
  if (tagMode === 'topics' && list.length < 6) list = topics(pool, { ignore, limit: 18, min: 2 });
  const top = list[0], again = f => { f(); const id = document.activeElement?.id; render(false); if (id) document.getElementById(id)?.focus({ preventScroll: true }); };
  const max = top?.articles ?? 1;
  return h('section', { class: 'inner tagpage' },
    h('div', { class: 'dateline' }, h('h1', null, top ? `Most in the news: ${top.name}` : 'Not enough coverage to map'), top && h('p', null, `Named in ${top.articles} of ${total} articles`)),
    h('div', { class: 'filters' }, h('div', { class: 'segments' }, [['topics', 'Topics'], ['places', 'Places']].map(([v, n]) => h('label', null, h('input', { type: 'radio', name: 'tagmode', id: `tag-${v}`, value: v, checked: tagMode === v, onchange: () => again(() => { tagMode = v; }) }), h('span', null, n)))),
      h('select', { id: 'tag-section', 'aria-label': 'Section', onchange: e => again(() => { tagSection = e.target.value; }) }, h('option', { value: '' }, 'All sections'), data.sections.map(s => h('option', { value: s.id, selected: s.id === tagSection }, s.name)))),
    top && h('div', { class: 'tagbody' }, tagMode === 'places' ? worldPicture(list) : treePicture(list),
      h('div', { class: `ranks ${tagMode}` }, h('h2', null, 'By number of articles'), h('ol', null, list.slice(0, 12).map(t => { const bar = h('i'); bar.style.width = `${t.articles / max * 100}%`; return h('li', null, h('button', { onclick: () => openList(t.name, t.stories) }, h('span', null, t.name), h('b', null, t.articles), bar)); })))),
    top && h('p', { class: 'fine' }, tagMode === 'places' ? 'Bigger circles mean more articles. Places are matched by country, city and leader names in headlines and summaries, so some will be missed.' : 'Bigger, stronger blocks mean more articles. Select any to see its stories.'));
}

/* ---------- player: browse like a music library, and listen ---------- */
const PLAY = 'M7 4.5v15l12.5-7.5z', PAUSE = 'M8 5v14M16 5v14', PREV = 'M18 5.5v13L8.5 12zM6 5.5v13', NEXT = 'M6 5.5v13l9.5-6.5zM18 5.5v13';
const LISTS = { top: 'Today’s top 10', covered: 'Most covered', new: 'New for you' };
const spoken = s => { const a = lead(s); return [`${outletName(a)}.`, `${a.title}.`, a.summary]; };
const minutes = list => mins(list.reduce((n, s) => n + spoken(s).join(' ').length, 0) / 900);
const listFor = id => id.startsWith('source/') ? outlets().get(id.slice(7))?.stories ?? [] : id === 'top' ? catchupList() : id === 'covered' ? stories.filter(s => s.outlets > 1).sort((a, b) => b.outlets - a.outlets || b.score - a.score).slice(0, 30) : id === 'new' ? stories.filter(s => since ? isNew(s) : !isRead(s)).slice(0, 30) : id === 'saved' ? store.saved : stories.filter(s => s.section === id);
const listName = id => id.startsWith('source/') ? outlets().get(id.slice(7))?.name ?? 'Source' : LISTS[id] ?? (id === 'saved' ? 'Saved' : sectionName(id));
const listHref = id => id.startsWith('source/') ? `#/${id}` : LISTS[id] ? `#/list/${id}` : id === 'saved' ? '#/saved' : `#/section/${id}`;
const player = new Player({ text: spoken, onchange: drawPlayer, onfinish: s => markRead(lead(s).id), onerror: () => toast('This browser has no voice available to read aloud') });
addEventListener('pagehide', () => player.pause());
function play(list, i, name) { if (!canSpeak) return toast('This browser can’t read aloud'); if (list.length) player.load(list, i, name); }
const isPlaying = (list, name) => player.name === name && player.playing && list.some(s => s.id === player.current?.id);
function playButton(id, cls = 'go') {
  const list = listFor(id), name = listName(id), on = isPlaying(list, name);
  return h('button', { class: cls, 'data-list': name, 'aria-label': `${on ? 'Pause' : 'Play'} ${name}`, onclick: e => { e.preventDefault(); isPlaying(list, name) ? player.pause() : player.name === name && player.current ? player.play() : play(list, 0, name); } }, icon(on ? PAUSE : PLAY));
}
const cover = id => { const s = listFor(id).find(x => x.items.some(a => a.image)) ?? listFor(id)[0]; return s ? picture(s) : h('div', { class: 'pic blank' }, icon(SAVE)); };
function library() {
  const r = route(), here = r.page === 'saved' ? 'saved' : r.page === 'source' ? `source/${r.arg}` : r.arg ?? '';
  const row = (id, sub) => h('a', { class: 'lib', href: listHref(id), 'aria-current': here === id ? 'page' : null }, cover(id), h('span', null, h('b', null, listName(id)), h('small', null, sub)));
  const count = id => plural(listFor(id).length, 'story', 'stories');
  return h('aside', { class: 'library', 'aria-label': 'Library' }, h('a', { class: 'home', href: '#/', 'aria-current': r.page === 'front' ? 'page' : null }, icon('M4 10.5 12 4l8 6.5V20h-5.5v-6h-5v6H4z'), 'Home'), h('button', { class: 'home', onclick: openSearch }, icon('M10.5 4a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13zM15.5 15.5l5 5'), 'Search'),
    h('h2', null, 'Your library'), [...Object.keys(LISTS), 'saved', ...data.sections.map(s => s.id)].filter(id => id === 'saved' || id === here || listFor(id).length).map(id => row(id, count(id))),
    h('h2', null, 'Sources'), outletList().filter(o => o.main || `source/${o.key}` === here).map(o => row(`source/${o.key}`, count(`source/${o.key}`))));
}
function tile(s, list, i, name) {
  const a = lead(s);
  return h('article', { class: `tile ${isRead(s) ? 'read' : ''}`, 'data-ids': s.items.map(x => x.id).join(' ') }, h('div', { class: 'art' }, picture(s), h('button', { class: 'go', 'aria-label': `Listen from: ${a.title}`, onclick: () => play(list, i, name) }, icon(PLAY))),
    h('h3', null, h('button', { onclick: () => openCoverage(s) }, a.title)), h('p', null, s.outlets > 1 ? `${outletName(a)} and ${s.outlets - 1} more` : outletName(a)));
}
function playHome() {
  const hour = new Date().getHours(), quick = ['top', 'covered', 'new', 'saved', ...data.sections.map(s => s.id)].filter(id => listFor(id).length).slice(0, 8);
  return [h('header', { class: 'greet' }, h('h1', null, hour < 5 || hour >= 18 ? 'Good evening' : hour < 12 ? 'Good morning' : 'Good afternoon'),
      h('div', { class: 'quick' }, quick.map(id => h('div', { class: 'chip' }, h('a', { href: listHref(id) }, cover(id), h('b', null, listName(id))), playButton(id))))),
    ['covered', ...data.sections.map(s => s.id)].map(id => { const all = listFor(id), name = listName(id); return all.length ? h('section', { class: 'shelf' }, h('h2', null, h('a', { href: listHref(id) }, name), h('a', { class: 'all', href: listHref(id), 'aria-label': `Show all ${name}` }, 'Show all')), h('div', { class: 'rack' }, all.slice(0, 12).map((s, i) => tile(s, all, i, name)))) : null; })];
}
function playlist(id) {
  const list = listFor(id), name = listName(id);
  const head = h('header', { class: 'plhead' }, cover(id), h('div', null, h('h1', null, name), h('p', null, list.length ? `${plural(list.length, 'story', 'stories')}, about ${minutes(list)} min to hear` : 'Nothing here yet')));
  head.style.setProperty('--c', data.sections.some(s => s.id === id) && inkFor(id) !== '#7a7a7a' ? inkFor(id) : '#ffe500');
  return [head, list.length > 0 && h('div', { class: 'plbar' }, playButton(id, 'go huge')),
    h('ol', { class: 'tracks' }, list.slice(0, 100).map((s, i) => { const a = lead(s); return h('li', { class: isRead(s) ? 'read' : '', 'data-ids': s.items.map(x => x.id).join(' '), 'data-track': s.id }, h('button', { class: 'num', 'aria-label': `Listen from: ${a.title}`, onclick: () => play(list, i, name) }, h('span', null, i + 1), icon(PLAY)), picture(s),
      h('div', { class: 'what' }, h('button', { onclick: () => openCoverage(s) }, a.title), h('small', null, outletName(a))), h('span', { class: 'many' }, s.outlets > 1 ? plural(s.outlets, 'outlet') : ''), when(a.at), saveButton(s)); }))];
}
function playPage(r) {
  const id = r.page === 'saved' ? 'saved' : r.page === 'source' ? `source/${r.arg}` : r.arg;
  return h('div', { class: 'playwrap' }, library(), h('div', { class: 'stage' }, phone.matches && r.page !== 'front' && h('a', { class: 'text', href: '#/' }, 'All playlists'), id ? playlist(id) : playHome()));
}
function drawPlayer() {
  const bar = $('#player'), s = player.current;
  document.body.classList.toggle('playing', Boolean(s)); bar.hidden = !s;
  document.querySelectorAll('[data-track]').forEach(e => e.classList.toggle('on', e.dataset.track === s?.id));
  document.querySelectorAll('.go[data-list]').forEach(b => { const on = player.playing && b.dataset.list === player.name; b.replaceChildren(icon(on ? PAUSE : PLAY)); b.setAttribute('aria-label', `${on ? 'Pause' : 'Play'} ${b.dataset.list}`); });
  if (!s) return;
  const a = lead(s), fresh = bar.dataset.id !== s.id;
  if (fresh || !bar.firstChild) {
    bar.dataset.id = s.id; const line = h('i');
    bar.replaceChildren(h('div', { class: 'line2' }, line), h('button', { class: 'now', onclick: () => openCoverage(player.current) }, picture(s), h('span', null, h('b', null, a.title), h('small', null, `${outletName(a)}, ${player.index + 1} of ${player.queue.length}`))),
      h('div', { class: 'keys' }, h('button', { 'aria-label': 'Previous story', onclick: () => player.skip(-1) }, icon(PREV)), h('button', { class: 'go', id: 'pp', onclick: () => player.toggle() }), h('button', { 'aria-label': 'Next story', onclick: () => player.skip(1) }, icon(NEXT))),
      h('div', { class: 'extra' }, h('button', { id: 'rate', title: 'Reading speed', onclick: () => player.setRate({ 1: 1.25, 1.25: 1.5, 1.5: 0.8, 0.8: 1 }[player.rate]) }), h('button', { 'aria-label': 'Close player', onclick: () => player.stop() }, icon('M6 6l12 12M18 6 6 18'))));
  }
  bar.querySelector('.line2 i').style.width = `${player.progress * 100}%`;
  const pp = $('#pp'); pp.replaceChildren(icon(player.playing ? PAUSE : PLAY)); pp.setAttribute('aria-label', player.playing ? 'Pause' : 'Play');
  $('#rate').textContent = `${player.rate}x`; $('#rate').setAttribute('aria-label', `Reading speed ${player.rate} times`);
}

/* ---------- about ---------- */
const about = () => [h('article', { class: 'inner prose' }, h('h1', null, 'About Halftone'),
  h('p', null, 'Halftone gathers headlines from many outlets, groups articles about the same event, and lets you see how each outlet tells it. Read it as a standard front page, a mindmap, a tag map of where coverage is concentrated, or a player that reads the news to you.'),
  h('h2', null, 'For educational use only'),
  h('p', null, 'This is a personal, non-commercial project, made to learn about web design, news aggregation and data visualisation. It is not a news service, earns no money and carries no advertising.'),
  h('ul', null, ['Headlines, summaries, photos and names belong to their publishers. Only short excerpts from public feeds are shown, and every story links to the original.', 'Halftone is not affiliated with, or endorsed by, any outlet or company that appears in it.', 'Stories are collected, grouped, ranked and tagged automatically. Mistakes happen, so check the original article before relying on anything here.', 'Nothing here is financial, medical, legal or other professional advice.'].map(t => h('li', null, t))),
  h('p', null, 'If you are a publisher and want a feed removed, open an issue on ', h('a', { href: `${REPO}/issues`, target: '_blank', rel: 'noopener' }, 'the project page'), '.'),
  h('h2', null, 'Your privacy'), h('p', null, 'There are no accounts, cookies or analytics. Saved stories, reading history and settings stay in this browser. Photos load from publishers’ servers, which can see that request as with any web page.'),
  h('h2', null, 'Sources'), h('p', null, Object.entries(data.sources).filter(([id]) => id !== 'topics').map(([, n]) => n).join(', '), ', and topic searches through Google News.'))];

function section(id) {
  const all = stories.filter(s => s.section === id);
  if (!all.length) return [h('div', { class: 'inner empty' }, h('h1', null, sectionName(id)), h('p', null, 'Nothing here right now. Check that you haven’t turned off its outlets in settings.'))];
  const [first, ...rest] = all;
  return [
    h('div', { class: 'inner dateline' }, h('h1', null, sectionName(id)), h('p', null, plural(all.length, 'story', 'stories'), ', updated ', when(data.generatedAt))),
    h('section', { class: 'inner' }, card(first, { kind: 'lead across', pic: true, summary: true, level: 'h2', eager: true })),
    h('section', { class: 'inner grid' }, rest.slice(0, shown).map(gridCard)),
    rest.length > shown && h('div', { class: 'inner more' }, h('button', { class: 'solid', onclick: () => { shown += 24; render(false); } }, `Show ${Math.min(24, rest.length - shown)} more`)),
  ];
}

function saved() {
  const list = store.saved;
  return [
    h('div', { class: 'inner dateline' }, h('h1', null, 'Saved'), h('p', null, list.length ? `${plural(list.length, 'story', 'stories')}, kept in this browser` : '')),
    list.length ? h('section', { class: 'inner grid' }, list.map(gridCard))
      : h('div', { class: 'inner empty' }, h('p', null, 'Save a story with the bookmark beside its outlet, and it stays here after it leaves the front page.'), h('a', { class: 'solid', href: '#/' }, 'Go to the front page')),
  ];
}

function render(top = true) {
  if (!data) return;
  const r = route();
  stories = visible();
  const small = phone.matches, now = view(), front1 = r.page === 'front' && stories.length > 0;
  const tooled = front1 && now === 'tools', mapped = front1 && now === 'map', listening = now === 'play' && r.page !== 'about' && r.page !== 'sources' && stories.length > 0;
  document.body.classList.toggle('mapped', mapped); document.body.classList.toggle('tooled', tooled); document.body.classList.toggle('listening', listening);
  document.querySelectorAll('#views button').forEach(b => b.setAttribute('aria-pressed', String(b.value === now && r.page !== 'about')));
  const mine = r.page === 'section' ? stories.filter(s => s.section === r.arg) : stories;
  const shell = r.page === 'about' ? about() : r.page === 'sources' ? sourcesPage() : r.page === 'source' && !listening ? sourcePage(r.arg) : listening ? [playPage(r)] : front1 && now === 'tags' ? [tagPage()] : tooled ? [toolsPage(toolkit)] : mapped ? [mapPage()] : small && r.page !== 'saved' && mine.length ? [r.page === 'section' ? h('h1', { class: 'feedname' }, sectionName(r.arg)) : tray(), feed(mine)]
    : r.page === 'section' ? section(r.arg) : r.page === 'saved' ? saved() : stories.length ? front() : [h('div', { class: 'inner empty' }, h('h1', null, 'No stories to show'), h('p', null, 'Every outlet is turned off.'), h('button', { class: 'solid', onclick: openSettings }, 'Open settings'))];
  $('#main').replaceChildren(...[data.sample && h('p', { class: 'notice' }, 'These are invented sample stories. Run the publish workflow to load real news.'), ...shell].flat(9).filter(Boolean));
  $('#nav').replaceChildren(...[{ id: '', name: 'Today' }, ...data.sections].map(s => h('a', { href: s.id ? `#/section/${s.id}` : '#/', 'aria-current': (s.id ? r.arg === s.id : r.page === 'front') ? 'page' : null }, s.name)));
  $('#by-source').toggleAttribute('data-on', r.page === 'sources' || r.page === 'source');
  $('#open-saved').toggleAttribute('data-on', r.page === 'saved');
  document.querySelectorAll('#tabs a').forEach(a => a.toggleAttribute('data-on', a.dataset.page === r.page));
  const down = data.health.filter(x => !x.ok).length;
  $('#foot').replaceChildren(h('div', { class: 'inner' }, h('p', null, h('b', null, 'For educational use only. '), 'Headlines, summaries and photos belong to their publishers, and every story links to the original. ', h('a', { href: '#/about' }, 'About and disclaimer')),
    h('p', null, `${plural(Object.keys(data.sources).length, 'outlet')}, ${plural(data.health.length, 'feed')}${down ? `, ${down} not responding` : ''}. Your reading history stays in this browser.`)));
  document.title = r.page === 'section' ? `${sectionName(r.arg)} | Halftone` : r.page === 'saved' ? 'Saved | Halftone' : r.page === 'about' ? 'About | Halftone' : r.page === 'sources' ? 'Sources | Halftone' : r.page === 'source' ? `${outlets().get(r.arg)?.name ?? 'Source'} | Halftone` : 'Halftone';
  drawPlayer();
  if (top) { scrollTo(0, 0); const cur = $('#nav [aria-current]'), nav = $('#nav'); if (cur) nav.scrollLeft = cur.offsetLeft - nav.clientWidth / 2 + cur.offsetWidth / 2; }
}

const toolkit = { h, store, persist, plural, when, safe, lead, outletName, sectionName, isRead, markRead, openCoverage, again: () => render(false), get stories() { return stories; }, get now() { return data.generatedAt; }, get sources() { return data.sources; } };

/* ---------- dialogs: the back button closes them ---------- */
function open(dlg) {
  if (dlg.open) return;
  dlg.showModal(); document.documentElement.classList.add('locked');
  history.pushState({ dialog: true }, '');
}
for (const dlg of document.querySelectorAll('dialog')) {
  dlg.addEventListener('close', () => { document.documentElement.classList.remove('locked'); if (history.state?.dialog) history.back(); });
  dlg.addEventListener('click', e => { if (e.target === dlg || e.target.closest('[data-close]')) dlg.close(); });
}
addEventListener('popstate', () => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
const closeButton = () => h('button', { class: 'text', 'data-close': true }, 'Close');

function openCoverage(s) {
  const a = lead(s), order = [...s.items].sort((x, y) => x.at - y.at);
  $('#sheet').replaceChildren(
    h('header', null, h('h2', null, s.outlets > 1 ? `How ${s.outlets} outlets tell it` : sectionName(s.section)), closeButton()),
    h('div', { class: 'body' }, picture(s), a.summary && h('p', { class: 'deck' }, a.summary),
      h('ol', { class: 'versions' }, order.map((x, i) => h('li', { class: read.has(x.id) ? 'read' : '', 'data-ids': x.id },
        h('div', { class: 'meta' }, h('b', null, byline(x)), when(x.at), i === 0 && order.length > 1 && h('span', null, 'First')), h('h3', null, headline(x))))),
      h('div', { class: 'actions' }, h('a', { class: 'solid', href: safe(a.url), target: '_blank', rel: 'noopener', onclick: () => markRead(a.id) }, `Read at ${outletName(a)}`), h('button', { class: 'line', onclick: () => share(a) }, icon(SHARE), 'Share'), canSpeak && h('button', { class: 'line', onclick: () => { $('#sheet').close(); play([s], 0, a.title); } }, icon(PLAY), 'Listen'))));
  open($('#sheet'));
}

/* ---------- catch up ---------- */
let deck = [], at = 0;
function catchupList() {
  // Biggest ten, at most three from one section so it covers the day rather than one beat.
  const n = {}; return stories.filter(s => (n[s.section] = (n[s.section] ?? 0) + 1) <= 3).slice(0, 10);
}
function openCatchup(set) {
  const all = Array.isArray(set) ? set : catchupList(), unread = all.filter(s => !isRead(s));
  deck = unread.length ? unread : all; at = 0; drawCard(); open($('#catchup'));
}
function step(d) {
  if (d > 0 && deck[at]) markRead(lead(deck[at]).id);
  if (at + d < 0) return;
  if (at + d > deck.length) return $('#catchup').close();
  at += d; drawCard(d);
}
function drawCard(d = 0) {
  const s = deck[at], dlg = $('#catchup');
  const bar = h('div', { class: 'progress', role: 'img', 'aria-label': s ? `Story ${at + 1} of ${deck.length}` : 'Finished' }, deck.map((_, i) => h('i', { class: i < at ? 'done' : i === at ? 'now' : '' })));
  const go = d < 0 ? 'from-left' : d > 0 ? 'from-right' : '';
  if (!s) {
    dlg.replaceChildren(bar, h('div', { class: `end ${go}` }, h('h2', null, 'That’s the news.'), h('p', null, `You’ve been through ${plural(deck.length, 'story', 'stories')}. The next edition arrives within the hour.`), h('button', { class: 'solid', 'data-close': true }, 'Done')));
    dlg.querySelector('.end button').focus(); return;
  }
  const a = lead(s);
  dlg.replaceChildren(bar, h('div', { class: 'head' }, h('span', null, sectionName(s.section)), closeButton()),
    h('div', { class: `slide ${go}` }, picture(s, true), h('div', { class: 'words' }, h('h2', null, headline(a)), a.summary && h('p', null, a.summary), h('div', { class: 'meta' }, h('span', null, outletName(a)), when(a.at), s.outlets > 1 && h('span', null, plural(s.outlets, 'outlet')), saveButton(s)),
      h('a', { class: 'solid readmore', href: safe(a.url), target: '_blank', rel: 'noopener', onclick: () => markRead(a.id) }, `Read at ${outletName(a)}`))),
    h('button', { class: 'zone back', 'aria-label': 'Previous story', tabindex: '-1', onclick: () => step(-1) }), h('button', { class: 'zone fwd', 'aria-label': 'Next story', tabindex: '-1', onclick: () => step(1) }),
    h('div', { class: 'controls' }, h('button', { class: 'line', onclick: () => step(-1), disabled: at === 0 }, 'Back'), h('button', { class: 'solid next', onclick: () => step(1) }, at === deck.length - 1 ? 'Finish' : 'Next')));
  dlg.querySelector('.next').focus({ preventScroll: true });
}
{
  const dlg = $('#catchup'); let x = 0, y = 0;
  dlg.addEventListener('close', () => render(false));
  dlg.addEventListener('keydown', e => { if (e.key === 'ArrowRight') step(1); else if (e.key === 'ArrowLeft') step(-1); });
  dlg.addEventListener('touchstart', e => { x = e.touches[0].clientX; y = e.touches[0].clientY; }, { passive: true });
  dlg.addEventListener('touchend', e => { const down = e.changedTouches[0].clientY - y; if (phone.matches && down > 110 && Math.abs(e.changedTouches[0].clientX - x) < 60) return dlg.close(); const dx = e.changedTouches[0].clientX - x, dy = e.changedTouches[0].clientY - y; if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy)) step(dx < 0 ? 1 : -1); });
}

/* ---------- search ---------- */
const fold = s => s.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replace(/[’‘]/g, "'");
function search() {
  const words = fold($('#q').value).split(/\s+/).filter(Boolean), out = $('#results');
  if (!words.length && phone.matches) return out.replaceChildren(h('div', { class: 'explore' }, stories.filter(s => s.items.some(a => a.image) || s.outlets > 1).slice(0, 60).map(s => h('button', { onclick: () => openCoverage(s), 'aria-label': lead(s).title }, picture(s), h('span', null, lead(s).title)))));
  if (!words.length) return out.replaceChildren(h('p', { class: 'hint' }, `Searching ${plural(stories.length, 'story', 'stories')} in this edition.`));
  const hits = stories.map(s => {
    const title = fold(s.items.map(a => a.title).join(' ')), all = `${title} ${fold(s.items.map(a => `${a.summary} ${outletName(a)}`).join(' '))} ${fold(sectionName(s.section))}`;
    return words.every(w => all.includes(w)) ? [s, words.filter(w => title.includes(w)).length + s.score / 10] : null;
  }).filter(Boolean).sort((a, b) => b[1] - a[1]);
  out.replaceChildren(...(hits.length ? [h('p', { class: 'hint' }, plural(hits.length, 'result')), ...hits.slice(0, 40).map(([s]) => card(s))] : [h('p', { class: 'hint' }, 'Nothing matches. Try fewer or shorter words.')]));
}
const openSearch = () => { search(); open($('#search')); $('#q').select(); };
$('#q').addEventListener('input', search);
// Browsers use the first Esc to clear a search field; here it should always close.
$('#q').addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); $('#search').close(); } });

/* ---------- settings ---------- */
function openSettings() {
  const choice = (name, label, options) => h('fieldset', null, h('legend', null, label), h('div', { class: 'segments' }, options.map(([v, text]) => h('label', null,
    h('input', { type: 'radio', name, value: v, checked: (store.prefs[name] ?? '') === v, onchange: () => { store.prefs[name] = v; persist(); applyPrefs(); } }), h('span', null, text)))));
  $('#settings').replaceChildren(h('header', null, h('h2', null, 'Settings'), closeButton()), h('div', { class: 'body' },
    choice('theme', 'Appearance', [['auto', 'Automatic'], ['light', 'Light'], ['dark', 'Dark']]),
    h('fieldset', null, h('legend', null, 'Font'), h('div', { class: 'fonts' }, [['', 'Inter'], ['system', 'Sans serif (your device’s own)'], ['source', 'Source Sans'], ['grotesk', 'Schibsted Grotesk'], ['mono', 'JetBrains Mono'], ['system-mono', 'Mono (your device’s own)']].map(([v, name]) => h('label', { 'data-font': v || 'inter' },
      h('input', { type: 'radio', name: 'font', value: v, checked: (store.prefs.font ?? '') === v, onchange: () => { store.prefs.font = v; persist(); applyPrefs(); } }), h('span', null, h('b', null, name), h('small', null, 'Markets rise 2.5% as talks resume')))))),
    choice('size', 'Text size', [['', 'Standard'], ['large', 'Large'], ['larger', 'Larger']]),
    h('fieldset', null, h('legend', null, 'Outlets'), Object.entries(data.sources).map(([id, name]) => {
      const feeds = data.health.filter(f => f.source === id), down = feeds.length && feeds.every(f => !f.ok);
      return h('label', { class: 'switch' }, h('span', null, name, down && h('small', null, 'Not responding')), h('input', { type: 'checkbox', role: 'switch', checked: !store.hidden.includes(id), onchange: e => {
        store.hidden = e.target.checked ? store.hidden.filter(x => x !== id) : [...store.hidden, id]; persist(); render(false);
      } }));
    })),
    h('button', { class: 'line', id: 'add-source', onclick: openAddSource }, 'Add a source'),
    h('fieldset', null, h('legend', null, 'Keyboard'), h('dl', null, [['/', 'Search'], ['c', 'Catch up'], ['1–5', 'Switch interface'], ['j  k', 'Next, previous story'], ['s', 'Save the focused story'], ['Esc', 'Close']].map(([k, v]) => h('div', null, h('dt', null, h('kbd', null, k)), h('dd', null, v))))),
    h('a', { class: 'line', href: '#/about', 'data-close': true }, 'About and disclaimer'),
    h('button', { class: 'line', onclick: () => { read.clear(); store.read = []; persist(); render(false); toast('Reading history cleared'); } }, 'Clear reading history')));
  open($('#settings'));
}
/* ---------- add a source: the check needs GitHub, since browsers can't read other sites' feeds ---------- */
const REPO = 'https://github.com/a-ramakrishnan/news-app';
function openAddSource() {
  const name = h('input', { id: 'src-name', type: 'text', maxlength: 40, autocomplete: 'off', placeholder: 'The Hindu' }), address = h('input', { id: 'src-address', type: 'url', inputmode: 'url', autocomplete: 'off', autocapitalize: 'none', placeholder: 'https://www.example.com' });
  const pick = h('select', { id: 'src-category' }, h('option', null, 'Choose for me'), data.sections.map(s => h('option', null, s.name))), problem = h('p', { class: 'problem', role: 'alert' });
  const go = () => {
    let url; try { url = new URL(/^[a-z]+:/i.test(address.value.trim()) ? address.value.trim() : `https://${address.value.trim()}`); } catch { url = null; }
    const bad = !name.value.trim() ? [name, 'Give the source a name.'] : !url || !/^https?:$/.test(url.protocol) || !url.hostname.includes('.') ? [address, 'Enter the source’s web address, such as https://www.example.com.'] : null;
    problem.textContent = bad ? bad[1] : ''; if (bad) return bad[0].focus();
    const title = name.value.trim(), body = `### Name\n\n${title}\n\n### Address\n\n${url.href}\n\n### Category\n\n${pick.value}\n`;
    window.open(`${REPO}/issues/new?${new URLSearchParams({ title: `Add source: ${title}`, body })}`, '_blank', 'noopener');
  };
  for (const i of [name, address]) { i.addEventListener('keydown', e => { if (e.key === 'Enter') go(); }); i.addEventListener('input', () => { problem.textContent = ''; }); }
  $('#settings').replaceChildren(h('header', null, h('h2', null, 'Add a source'), closeButton()), h('div', { class: 'body addsource' },
    h('label', null, 'Name', name), h('label', null, 'Website or feed address', address), h('label', null, 'Category', pick), problem,
    h('button', { class: 'solid', id: 'src-go', onclick: go }, 'Check and add on GitHub'),
    h('ol', null, ['GitHub opens with your request filled in. Choose Create to send it.', 'It finds the site’s feed, and checks that it opens, has recent articles and fits a category.', 'The result appears as a reply within a minute or so. If it passes, the source is on the site about two minutes later. If not, the reply says why.'].map(t => h('li', null, t))),
    h('p', { class: 'fine' }, 'You need to be signed in to GitHub as the owner of this site.')));
  open($('#settings')); name.focus();
}

function applyPrefs() {
  const d = document.documentElement.dataset, { theme, size } = store.prefs;
  if (theme && theme !== 'auto') d.theme = theme; else delete d.theme;
  if (size) d.size = size; else delete d.size;
  if (store.prefs.font) d.font = store.prefs.font; else delete d.font;
  const dark = theme === 'dark' || (theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  $('#open-theme').setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode'); $('#open-theme').title = dark ? 'Light mode' : 'Dark mode';
  $('#open-theme').onclick = () => { store.prefs.theme = dark ? 'light' : 'dark'; persist(); applyPrefs(); };
  document.querySelectorAll('meta[name=theme-color]').forEach(m => { m.content = dark ? '#121212' : '#ffffff'; });
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyPrefs());

/* ---------- toast ---------- */
let timer;
function toast(text, action) {
  const el = $('#toast'), host = [...document.querySelectorAll('dialog[open]')].pop() ?? document.body;
  if (el.parentNode !== host) host.append(el); // a modal dialog covers anything outside it
  el.replaceChildren(h('span', null, text), action ? h('button', { class: 'text', onclick: () => { el.className = ''; action.run(); } }, action.label) : '');
  el.className = 'show'; clearTimeout(timer);
  timer = setTimeout(() => { el.className = ''; }, action?.sticky ? 6e4 : 4500);
}

/* ---------- keyboard ---------- */
addEventListener('keydown', e => {
  if (!data || e.metaKey && e.key !== 'k' || e.ctrlKey && e.key !== 'k' || e.altKey) return;
  if (document.querySelector('dialog[open]') || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
  const links = [...document.querySelectorAll('main .story .words > :is(h2,h3) a')], i = links.indexOf(document.activeElement);
  const run = { '/': openSearch, ...Object.fromEntries(VIEWS.map(([v], i) => [i + 1, () => setView(v)])), k: e.metaKey || e.ctrlKey ? openSearch : () => links[Math.max(0, i - 1)]?.focus(), j: () => links[i + 1]?.focus(), c: openCatchup, s: () => links[i]?.closest('.story').querySelector('[data-save]')?.click() }[e.key];
  if (run) { e.preventDefault(); run(); }
});
document.addEventListener('focusin', e => { if (e.target.matches('.story a')) e.target.scrollIntoView({ block: 'nearest' }); });

/* ---------- start ---------- */
const load = async () => { const r = await fetch('data/news.json', { cache: 'no-cache' }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); };
async function start() {
  try { data = await load(); } catch {
    $('#main').replaceChildren(h('div', { class: 'inner empty' }, h('h1', null, 'The news didn’t load'), h('p', null, 'Check your connection, then try again.'), h('button', { class: 'solid', onclick: start }, 'Try again')));
    return;
  }
  render(); stamp();
}
let checked = Date.now();
document.addEventListener('visibilitychange', async () => {
  if (document.hidden) return data && stamp();
  if (!data || Date.now() - checked < 5 * 6e4) return;
  checked = Date.now();
  try {
    const next = await load();
    if (next.generatedAt > data.generatedAt) toast('There’s a newer edition', { label: 'Show it', sticky: true, run: () => { data = next; render(); } });
  } catch { /* offline: keep what we have */ }
});
phone.addEventListener('change', () => render(false));
addEventListener('hashchange', () => { shown = 24; posts = 10; focus = null; sourceSection = ''; render(); });
applyPrefs();
new ResizeObserver(() => document.documentElement.style.setProperty('--top', `${$('.top').offsetHeight}px`)).observe($('.top'));
$('#open-search').onclick = () => data && openSearch();
$('#open-settings').onclick = $('#tab-settings').onclick = () => data && openSettings();
$('#tab-search').onclick = () => data && openSearch();
$('#tab-catch').onclick = () => data && openCatchup();
// Tapping Home while already home goes back to the top, as phone users expect.
$('#tab-home').addEventListener('click', () => { if (route().page === 'front') scrollTo({ top: 0, behavior: 'smooth' }); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
start();
