import { art } from './art.js';
import { mindmap, BRANCH } from './map.js';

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
const store = { prefs: { theme: 'auto', size: '' }, hidden: [], read: [], saved: [], visit: 0 };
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
const sectionName = id => data.sections.find(s => s.id === id)?.name ?? id;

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
    h('span', null, outletName(a)), when(a.at),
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

/* ---------- pages ---------- */
function route() {
  const [page, arg] = location.hash.replace(/^#\/?/, '').split('/');
  if (page === 'section' && data?.sections.some(s => s.id === arg)) return { page, arg };
  return { page: page === 'saved' ? 'saved' : 'front' };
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
    h('div', { class: 'inner dateline' }, h('h1', null, today), h('p', null, 'Updated ', when(data.generatedAt), fresh > 0 && `, ${fresh} new since your last visit`), viewSwitch()),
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
const viewSwitch = () => h('div', { class: 'segments views' }, [['map', 'Mindmap'], ['page', 'Front page']].map(([v, name]) => h('label', null,
  h('input', { type: 'radio', name: 'view', value: v, checked: (store.prefs.view ?? 'map') === v, onchange: () => { store.prefs.view = v; persist(); render(); $(`.views [value=${v}]`)?.focus(); } }), h('span', null, name))));
function mapPage() {
  const n = catchupList().filter(s => !isRead(s)).length, now = new Date(), fresh = stories.filter(isNew).length;
  return h('section', { class: 'mapwrap' }, h('div', { class: 'mapbar' }, h('p', null, 'Updated ', when(data.generatedAt), fresh > 0 && `, ${fresh} new since your last visit`),
      focus && h('a', { class: 'line', href: `#/section/${focus}` }, `All ${stories.filter(s => s.section === focus).length} in ${sectionName(focus)}`), viewSwitch()),
    mindmap({ h, sections: data.sections, stories, badge: thumb, isRead, openStory: openCoverage, focus,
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
    h('header', null, avatar(s), h('div', null, h('b', null, outletName(a)), h('span', null, sectionName(s.section))), isNew(s) && h('b', { class: 'new' }, 'New')),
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
  const small = phone.matches, mapped = !small && r.page === 'front' && (store.prefs.view ?? 'map') === 'map' && stories.length > 0;
  document.body.classList.toggle('mapped', mapped);
  const mine = r.page === 'section' ? stories.filter(s => s.section === r.arg) : stories;
  const view = small && r.page !== 'saved' && mine.length ? [r.page === 'section' ? h('h1', { class: 'feedname' }, sectionName(r.arg)) : tray(), feed(mine)]
    : mapped ? [mapPage()] : r.page === 'section' ? section(r.arg) : r.page === 'saved' ? saved() : stories.length ? front() : [h('div', { class: 'inner empty' }, h('h1', null, 'No stories to show'), h('p', null, 'Every outlet is turned off.'), h('button', { class: 'solid', onclick: openSettings }, 'Open settings'))];
  $('#main').replaceChildren(...[data.sample && h('p', { class: 'notice' }, 'These are invented sample stories. Run the publish workflow to load real news.'), ...view].flat(9).filter(Boolean));
  $('#nav').replaceChildren(...[{ id: '', name: 'Today' }, ...data.sections].map(s => h('a', { href: s.id ? `#/section/${s.id}` : '#/', 'aria-current': (s.id ? r.arg === s.id : r.page === 'front') ? 'page' : null }, s.name)));
  $('#open-saved').toggleAttribute('data-on', r.page === 'saved');
  document.querySelectorAll('#tabs a').forEach(a => a.toggleAttribute('data-on', a.dataset.page === r.page));
  const down = data.health.filter(x => !x.ok).length;
  $('#foot').replaceChildren(h('div', { class: 'inner' }, h('p', null, 'Headlines and summaries belong to their publishers. Every story links to the original.'),
    h('p', null, `${plural(Object.keys(data.sources).length, 'outlet')}, ${plural(data.health.length, 'feed')}${down ? `, ${down} not responding` : ''}. Your reading history stays in this browser.`)));
  document.title = r.page === 'section' ? `${sectionName(r.arg)} | Halftone` : r.page === 'saved' ? 'Saved | Halftone' : 'Halftone';
  if (top) { scrollTo(0, 0); const cur = $('#nav [aria-current]'), nav = $('#nav'); if (cur) nav.scrollLeft = cur.offsetLeft - nav.clientWidth / 2 + cur.offsetWidth / 2; }
}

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
        h('div', { class: 'meta' }, h('b', null, outletName(x)), when(x.at), i === 0 && order.length > 1 && h('span', null, 'First')), h('h3', null, headline(x))))),
      h('div', { class: 'actions' }, h('a', { class: 'solid', href: safe(a.url), target: '_blank', rel: 'noopener', onclick: () => markRead(a.id) }, `Read at ${outletName(a)}`), h('button', { class: 'line', onclick: () => share(a) }, icon(SHARE), 'Share'))));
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
    choice('size', 'Text size', [['', 'Standard'], ['large', 'Large'], ['larger', 'Larger']]),
    h('fieldset', null, h('legend', null, 'Outlets'), Object.entries(data.sources).map(([id, name]) => {
      const feeds = data.health.filter(f => f.source === id), down = feeds.length && feeds.every(f => !f.ok);
      return h('label', { class: 'switch' }, h('span', null, name, down && h('small', null, 'Not responding')), h('input', { type: 'checkbox', role: 'switch', checked: !store.hidden.includes(id), onchange: e => {
        store.hidden = e.target.checked ? store.hidden.filter(x => x !== id) : [...store.hidden, id]; persist(); render(false);
      } }));
    })),
    h('fieldset', null, h('legend', null, 'Keyboard'), h('dl', null, [['/', 'Search'], ['c', 'Catch up'], ['m', 'Mindmap or front page'], ['j  k', 'Next, previous story'], ['s', 'Save the focused story'], ['Esc', 'Close']].map(([k, v]) => h('div', null, h('dt', null, h('kbd', null, k)), h('dd', null, v))))),
    h('button', { class: 'line', onclick: () => { read.clear(); store.read = []; persist(); render(false); toast('Reading history cleared'); } }, 'Clear reading history')));
  open($('#settings'));
}
function applyPrefs() {
  const d = document.documentElement.dataset, { theme, size } = store.prefs;
  if (theme && theme !== 'auto') d.theme = theme; else delete d.theme;
  if (size) d.size = size; else delete d.size;
}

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
  const run = { '/': openSearch, m: () => { if (route().page !== 'front') return; store.prefs.view = (store.prefs.view ?? 'map') === 'map' ? 'page' : 'map'; persist(); render(); }, k: e.metaKey || e.ctrlKey ? openSearch : () => links[Math.max(0, i - 1)]?.focus(), j: () => links[i + 1]?.focus(), c: openCatchup, s: () => links[i]?.closest('.story').querySelector('[data-save]')?.click() }[e.key];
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
addEventListener('hashchange', () => { shown = 24; posts = 10; focus = null; render(); });
$('#open-search').onclick = () => data && openSearch();
$('#open-settings').onclick = $('#tab-settings').onclick = () => data && openSettings();
$('#tab-search').onclick = () => data && openSearch();
$('#tab-catch').onclick = () => data && openCatchup();
// Tapping Home while already home goes back to the top, as phone users expect.
$('#tab-home').addEventListener('click', () => { if (route().page === 'front') scrollTo({ top: 0, behavior: 'smooth' }); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
start();
