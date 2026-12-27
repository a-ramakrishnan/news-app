// Tools: five other ways into the same news. Each keeps its own colours; fonts and dark mode follow Settings.
import { compare, PLANS, fill, MEASURES, contenders, arcs, isRoundup } from './facts.js';
import { growThreads, steps } from './threads.js';

const HOUR = 36e5, DAY = 864e5;
const TOOLS = [
  ['minutes', 'Minutes', 'Say how long you have and get news that fits.'],
  ['weight', 'Weight', 'Resize the front page by what you think makes a story big.'],
  ['dial', 'Dial', 'See the last 24 hours as a clock, and when each story unfolded.'],
  ['agree', 'Agree', 'Check what outlets have in common on a story, and what only one mentions.'],
  ['thread', 'Thread', 'Follow a story over days and pick up where you left off.'],
];
const PAGES = { minutes, weight, dial, agree, thread };
const state = { set: null, skip: new Set(), done: new Set(), measure: 0, hour: null, story: null, fact: 0, filter: 0, thread: null, since: null, archive: null };

let k, h;
const css = (el, style) => { for (const [p, v] of Object.entries(style)) p.startsWith('--') ? el.style.setProperty(p, v) : el.style[p] = v; return el; };
const svg = (tag, props, ...kids) => { const el = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [p, v] of Object.entries(props)) el.setAttribute(p, v); el.append(...kids); return el; };
/** A button that keeps keyboard focus when the page redraws around it. */
const button = (key, props, ...kids) => h('button', { type: 'button', 'data-k': key, ...props }, ...kids);
function redraw() {
  const key = document.activeElement?.dataset?.k, x = scrollX, y = scrollY;
  k.again(); scrollTo(x, y);
  if (key) document.querySelector(`[data-k="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
}
const clock = t => new Date(t).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false });
const date = t => new Date(t).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });

export function toolsPage(kit) {
  k = kit; h = kit.h;
  const now = PAGES[k.store.prefs.tool] ? k.store.prefs.tool : '';
  const go = id => { k.store.prefs.tool = id; k.persist(); k.again(); scrollTo(0, 0); document.querySelector(`[data-k="tool-${id}"]`)?.focus({ preventScroll: true }); };
  const tabs = h('div', { class: 'toolbar' }, h('div', { class: 'inner', role: 'group', 'aria-label': 'Tools' }, [['', 'All tools'], ...TOOLS].map(([id, name]) => button(`tool-${id}`, { 'aria-pressed': String(id === now), onclick: () => go(id) }, name))));
  requestAnimationFrame(() => { const row = tabs.firstChild, on = tabs.querySelector('[aria-pressed=true]'); if (on) row.scrollLeft = on.offsetLeft - (row.clientWidth - on.offsetWidth) / 2; });
  if (now) return h('div', { class: 'toolpage' }, tabs, PAGES[now]());
  return h('div', { class: 'toolpage' }, tabs, h('div', { class: 'inner toolhome' }, h('h1', null, 'Tools'), h('div', { class: 'toolcards' }, TOOLS.map(([id, name, line]) => h('button', { type: 'button', class: `toolcard is-${id}`, onclick: () => go(id) }, sketch(id), h('b', null, name), h('span', null, line))))));
}

/** A small picture of each tool, so the list explains itself. */
function sketch(id) {
  const s = svg('svg', { viewBox: '0 0 120 60', 'aria-hidden': 'true' }), box = (x, y, w, hh, c, r = 2) => s.append(svg('rect', { x, y, width: w, height: hh, rx: r, class: c }));
  if (id === 'minutes') { box(0, 0, 120, 30, 'a'); box(0, 33, 120, 15, 'b'); box(0, 51, 120, 9, 'c'); }
  if (id === 'weight') { box(0, 0, 62, 60, 'a', 0); box(65, 0, 55, 36, 'b', 0); box(65, 39, 26, 21, 'c', 0); box(94, 39, 26, 21, 'd', 0); }
  if (id === 'dial') { s.append(svg('circle', { cx: 60, cy: 30, r: 30, class: 'd' }), svg('path', { d: 'M60 6A24 24 0 1 1 36 30', class: 'a stroke' }), svg('path', { d: 'M75 30A15 15 0 0 1 60 45', class: 'b stroke' })); }
  if (id === 'agree') for (let r = 0; r < 3; r++) for (let i = 0; i < 6; i++) s.append(svg('circle', { cx: 12 + i * 19, cy: 10 + r * 20, r: 7, class: i < 6 - r * 2 ? 'a' : i === 5 && r === 1 ? 'b' : 'hollow' }));
  if (id === 'thread') { s.append(svg('path', { d: 'M8 2v18', class: 'c stroke thin' }), svg('path', { d: 'M8 24v36', class: 'a stroke' })); for (const [y, w] of [[6, 50], [28, 100], [44, 84]]) box(22, y, w, 7, y > 10 ? 'a' : 'c'); s.append(svg('circle', { cx: 8, cy: 22, r: 7, class: 'b' })); }
  return s;
}

/* ---------- minutes ---------- */
function minutes() {
  const plan = PLANS[k.store.prefs.minutes] ? k.store.prefs.minutes : 2, [total, , sizes] = PLANS[plan];
  const byId = new Map(k.stories.map(s => [s.id, s]));
  if (!state.set || state.set.plan !== plan || state.set.list.some(x => !byId.has(x.id))) { state.set = { plan, list: fill(sizes, k.stories.filter(s => !isRoundup(s)), k.isRead, state.skip).map(({ s, min }) => ({ id: s.id, min })) }; state.done = new Set(); }
  const list = state.set.list.map(x => ({ s: byId.get(x.id), min: x.min })), left = list.reduce((n, x) => n + (state.done.has(x.s.id) ? 0 : x.min), 0);
  const how = ({ s, min }) => min < 3 ? 'Read the summary' : min >= 5 && s.outlets > 1 ? `Read it, then compare ${k.plural(s.outlets, 'outlet')}` : `Read it at ${k.outletName(k.lead(s))}`;
  const pick = i => { k.store.prefs.minutes = i; k.persist(); state.set = null; redraw(); };
  const another = () => { for (const x of state.set.list) state.skip.add(x.id); state.set = null; redraw(); };
  return h('section', { class: 'tool minutes' }, h('div', { class: 'inner' },
    h('div', { class: 'ask' }, h('h1', null, 'How long have you got?'), h('p', { class: 'left', 'aria-live': 'polite' }, h('b', null, String(left)), ' min left'),
      h('div', { class: 'plans', role: 'group', 'aria-label': 'Time' }, PLANS.map(([m, name], i) => button(`plan-${i}`, { 'aria-pressed': String(i === plan), onclick: () => pick(i) }, h('b', null, `${m} min`), h('span', null, name)))),
      h('p', { class: 'note' }, 'Taller blocks take longer. A minute covers a summary, three or more a full article. Times are estimates.')),
    h('div', { class: 'slots' }, list.map(({ s, min }, i) => {
      const a = k.lead(s), done = state.done.has(s.id);
      return css(h('article', { class: `slot c${i} ${done ? 'done' : ''} ${min < 3 ? 'short' : ''}` },
        button(`read-${i}`, { class: 'story-open', onclick: () => k.openCoverage(s) }, h('h2', null, a.title), min >= 3 && a.summary && h('span', { class: 'sum' }, a.summary), h('span', { class: 'how' }, how({ s, min }))),
        button(`done-${i}`, { class: 'tick', 'aria-pressed': String(done), 'aria-label': `${done ? 'Mark as unread' : 'Mark as read'}: ${a.title}`, onclick: () => { if (done) state.done.delete(s.id); else { state.done.add(s.id); k.markRead(a.id); } redraw(); } }, done ? 'Read' : `${min} min`, h('i', { 'aria-hidden': 'true' }))), { flexGrow: min });
    }), left === 0 && list.length > 0 && h('div', { class: 'finished' }, h('b', null, `That was your ${total} minutes.`), button('another', { onclick: another }, `Another ${total}`)))));
}

/* ---------- weight ---------- */
function weight() {
  const m = state.measure, [, value, why] = MEASURES[m], list = contenders(k.stories, k.now), max = Math.max(...list.map(s => value(s, k.now)), 0.001);
  const cells = list.map((s, i) => { const v = value(s, k.now), r = Math.sqrt(v / max); return { s, i, v, r, w: r * 10 + 1.5 }; });
  const cols = [0, 1, 2].map(c => cells.filter(x => x.i % 3 === c));
  return h('section', { class: 'tool weight' }, h('div', { class: 'inner' },
    h('div', { class: 'weighbar' }, h('h1', null, 'What makes a story big?'), h('div', { role: 'group', 'aria-label': 'Measure' }, MEASURES.map(([name], i) => button(`m-${i}`, { 'aria-pressed': String(i === m), onclick: () => { state.measure = i; resize(i); } }, name)))),
    h('div', { class: 'wall' }, cols.map(col => css(h('div', { class: 'col' }, col.map(x => css(button(`w-${x.i}`, { class: `slab k${x.i}`, 'data-size': size(x.r), 'data-i': x.i, onclick: () => k.openCoverage(x.s) },
      h('span', null, h('b', null, k.lead(x.s).title), k.lead(x.s).summary && h('span', { class: 'sum' }, k.lead(x.s).summary)), h('small', null, why(x.v, x.s))), { flexGrow: x.w }))), { flexGrow: col.reduce((n, x) => n + x.w, 0) }))),
    h('p', { class: 'note' }, 'The same stories each time; only the measure changes. Differences are softened so small stories stay readable.')));
  function resize(i) {
    // Change sizes in place, so the blocks grow and shrink instead of being replaced.
    const [, val, say] = MEASURES[i], top = Math.max(...list.map(s => val(s, k.now)), 0.001), wall = document.querySelector('.wall');
    for (const col of wall.children) { let sum = 0; for (const el of col.children) { const s = list[+el.dataset.i], v = val(s, k.now), r = Math.sqrt(v / top); el.style.flexGrow = r * 10 + 1.5; el.dataset.size = size(r); el.querySelector('small').textContent = say(v, s); sum += r * 10 + 1.5; } col.style.flexGrow = sum; }
    document.querySelectorAll('.weight .weighbar button').forEach((b, n) => b.setAttribute('aria-pressed', String(n === i)));
  }
}
const size = r => r > 0.85 ? 'xl' : r > 0.6 ? 'l' : r > 0.35 ? 'm' : 's';

/* ---------- dial ---------- */
function dial() {
  const now = k.now, list = arcs(k.stories.filter(s => !isRoundup(s)), now), start = now - DAY, LINGER = 2 * HOUR;
  const busiest = () => { let best = now, n = -1; for (let t = start; t <= now; t += HOUR / 2) { const c = list.filter(x => t >= x.a && t <= x.b).length; if (c >= n) { n = c; best = t; } } return best; };
  if (state.hour == null || state.hour < start || state.hour > now) state.hour = busiest();
  const angle = t => { const d = new Date(t); return (d.getHours() + d.getMinutes() / 60) / 24 * Math.PI * 2 - Math.PI / 2; };
  const at = (a, r) => `${(175 + r * Math.cos(a)).toFixed(1)} ${(175 + r * Math.sin(a)).toFixed(1)}`;
  const radius = lane => 144 - lane * 17;
  const arc = x => { const a = angle(x.a), sweep = Math.min((x.b - x.a) / DAY, 0.985) * Math.PI * 2, r = radius(x.lane); return `M${at(a, r)}A${r} ${r} 0 ${sweep > Math.PI ? 1 : 0} 1 ${at(a + sweep, r)}`; };
  const face = svg('svg', { viewBox: '0 0 350 350', role: 'img', 'aria-label': '24-hour clock. Each arc runs from a story’s first article to its latest.' }, svg('circle', { cx: 175, cy: 175, r: 172, class: 'plate' }));
  for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2 - Math.PI / 2; face.append(svg('path', { d: `M${at(a, i % 6 ? 163 : 157)}L${at(a, 167)}`, class: i % 6 ? 'tick' : 'tick big' })); }
  const paths = list.map((x, i) => { const p = svg('path', { d: arc(x), class: `arc r${i % 5}` }); p.append(svg('title', {}, k.lead(x.s).title)); p.addEventListener('click', () => k.openCoverage(x.s)); face.append(p); return p; });
  const hand = svg('path', { class: 'hand' }), knob = svg('circle', { r: 9, class: 'knob' }), time = svg('text', { x: 175, y: 183, 'text-anchor': 'middle' });
  face.append(hand, knob, svg('circle', { cx: 175, cy: 175, r: 44, class: 'hub' }), time);
  const live = h('div', { class: 'live', 'aria-live': 'polite' });
  const show = () => {
    const t = state.hour, a = angle(t), on = x => t >= x.a - 6e4 && t <= x.b + LINGER;
    hand.setAttribute('d', `M${at(a, 44)}L${at(a, 160)}`); const [x, y] = at(a, 160).split(' '); knob.setAttribute('cx', x); knob.setAttribute('cy', y);
    time.textContent = clock(t); paths.forEach((p, i) => p.classList.toggle('on', on(list[i])));
    const rows = list.map((x, i) => ({ x, i })).filter(({ x }) => on(x)).map(({ x, i }) => { const said = x.s.items.filter(a => a.at <= t + 6e4).sort((p, q) => q.at - p.at)[0]; return h('button', { type: 'button', onclick: () => k.openCoverage(x.s) }, h('i', { class: `r${i % 5}`, 'aria-hidden': 'true' }), h('span', null, h('b', null, k.lead(x.s).title), said && h('small', null, `${clock(said.at)}  ${k.outletName(said)}: ${said.title}`))); });
    live.replaceChildren(...(rows.length ? rows : [h('p', null, list.length ? 'No bigger story was unfolding at this hour.' : 'No story has had more than one article in the past day.')]));
  };
  const slider = h('input', { type: 'range', id: 'hour', 'data-k': 'hour', min: 0, max: 24, step: 0.25, value: (state.hour - start) / HOUR, 'aria-label': 'Hour of the day' });
  const label = () => slider.setAttribute('aria-valuetext', `${date(state.hour)}, ${clock(state.hour)}`);
  slider.addEventListener('input', () => { state.hour = start + slider.value * HOUR; label(); show(); });
  label(); show();
  return h('section', { class: 'tool dial' }, h('div', { class: 'inner' },
    h('div', { class: 'clock' }, h('div', { class: 'dialtop' }, h('h1', null, 'The last 24 hours'), h('span', null, date(now))), face,
      h('div', { class: 'scale', 'aria-hidden': 'true' }, h('span', null, 'Yesterday'), h('span', null, 'Drag through the day'), h('span', null, 'Now')), slider),
    h('div', { class: 'told' }, live, h('p', { class: 'note' }, 'A longer arc is a longer story: it runs from the first article to the latest. Midnight is at the top.'))));
}

/* ---------- agree ---------- */
const FILTERS = [['Everything', () => true], ['Widely mentioned', (f, n) => f.n > n / 2 && !f.differ], ['Figures differ', f => f.differ], ['One outlet only', f => f.n === 1 && !f.differ]];
function agree() {
  const many = k.stories.filter(s => s.outlets > 2 && !isRoundup(s)).sort((x, y) => y.outlets - x.outlets), pool = many.length ? many : k.stories.filter(s => s.outlets > 1);
  if (!pool.length) return h('section', { class: 'tool agree' }, h('div', { class: 'inner nothing' }, h('h1', null, 'Nothing to compare yet'), h('p', null, 'No story in this edition is covered by more than one outlet.')));
  const s = pool.find(x => x.id === state.story) ?? k.stories.find(x => pool.includes(x)), { outlets, facts } = compare(s, k.outletName), n = outlets.length;
  const list = facts.filter(f => FILTERS[state.filter][1](f, n)), f = list[state.fact] ?? list[0];
  const verdict = f && (f.differ ? 'give this figure. Others give a different one, which can mean a later count or a separate incident.' : f.n === 1 ? 'mentions this. No other outlet does in its headline or summary.' : f.n === n ? 'mention this. That’s every outlet on the story.' : 'mention this. The rest leave it out of their headline and summary.');
  const choose = h('select', { 'data-k': 'agree-story', 'aria-label': 'Story', onchange: e => { state.story = e.target.value; state.fact = 0; state.filter = 0; redraw(); } }, pool.map(x => h('option', { value: x.id, selected: x === s }, `${k.lead(x).title} (${x.outlets})`)));
  const dots = f => h('span', { class: 'marks', role: 'img', 'aria-label': `${f.n} of ${n} outlets` }, f.says.map(x => h('i', { class: `s${x.state}` })));
  return h('section', { class: 'tool agree' },
    h('div', { class: 'claims' }, h('label', { class: 'pick' }, h('span', null, 'Story'), choose), h('h1', null, k.lead(s).title),
      h('div', { class: 'shows', role: 'group', 'aria-label': 'Show' }, FILTERS.map(([name, test], i) => button(`f-${i}`, { 'aria-pressed': String(i === state.filter), disabled: !facts.some(x => test(x, n)), onclick: () => { state.filter = i; state.fact = 0; redraw(); } }, name))),
      h('div', { class: 'facts' }, list.map((x, i) => button(`fact-${i}`, { 'aria-pressed': String(x === f), onclick: () => { state.fact = i; redraw(); if (matchMedia('(max-width: 900px)').matches) document.querySelector('.agree aside').scrollIntoView({ block: 'start' }); } }, h('span', null, x.text, h('small', null, x.differ ? 'Figures differ' : x.kind)), dots(x))), !list.length && h('p', null, 'These outlets’ headlines and summaries share no names or figures.')),
      h('p', { class: 'note' }, 'One dot per outlet: purple mentions it, orange gives a different figure, hollow leaves it out. This compares headlines and summaries only, so a full article may say more.')),
    f && h('aside', { 'aria-live': 'polite' }, h('p', { class: 'score' }, h('b', null, `${f.n} of ${n}`), ` ${verdict}`), h('ul', null, outlets.map((o, i) => { const x = f.says[i]; return h('li', null, h('i', { class: `s${x.state}`, 'aria-hidden': 'true' }), h('div', null, h('b', null, o.name), x.state ? h('a', { href: k.safe(x.a.url), target: '_blank', rel: 'noopener', onclick: () => k.markRead(x.a.id) }, x.text) : h('span', null, 'Doesn’t mention it'))); }))));
}

/* ---------- thread ---------- */
function thread() {
  if (!state.archive) {
    const mine = () => growThreads([], k.stories, k.now);
    fetch('data/threads.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : Promise.reject()).then(x => growThreads(x.threads, k.stories, k.now)).catch(mine).then(t => { state.archive = t; if (document.querySelector('.tool.thread')) redraw(); });
    return h('section', { class: 'tool thread' }, h('div', { class: 'inner nothing' }, h('p', null, 'Loading stories…')));
  }
  const hidden = new Set(k.store.hidden), seen = k.store.follow ??= {};
  const all = state.archive.map(t => ({ ...t, items: t.items.filter(a => !hidden.has(a.source)) })).filter(t => t.items.length > 1).map(t => ({ ...t, steps: steps(t.items), first: t.items[0].at, last: t.items.at(-1).at })).filter(t => t.steps.length > 1);
  const live = x => k.now - x.last < 2 * DAY, rank = x => (seen[x.id] ? 100 : 0) + (live(x) ? 20 : 0) + x.steps.length * 2 + (x.last - x.first) / DAY;
  const list = all.sort((x, y) => rank(y) - rank(x)).slice(0, 30);
  if (!list.length) return h('section', { class: 'tool thread' }, h('div', { class: 'inner nothing' }, h('h1', null, 'No running stories yet'), h('p', null, 'A story shows up here once it has more than one development.')));
  const t = list.find(x => x.id === state.thread) ?? list[0];
  if (state.thread !== t.id) { state.thread = t.id; state.since = seen[t.id] ? 'mine' : 'never'; state.mine = seen[t.id] ?? 0; }
  const midnight = new Date(k.now).setHours(0, 0, 0, 0);
  const cuts = [['never', 'Never', 0], ['week', 'Last week', midnight - 6 * DAY], ['yesterday', 'Yesterday', midnight], ...(state.mine ? [['mine', `Last visit, ${date(state.mine)}`, state.mine]] : [])].filter(([id, , at]) => id === 'never' || id === 'mine' || at > t.first);
  const cut = cuts.find(c => c[0] === state.since) ?? cuts[0], fresh = t.steps.filter(s => s.at > cut[2]).length;
  const remember = () => { seen[t.id] = Date.now(); const ids = Object.keys(seen); if (ids.length > 200) delete seen[ids[0]]; k.persist(); state.mine = seen[t.id]; state.since = 'mine'; redraw(); };
  let marked = cut[2] === 0;
  const rows = t.steps.map((s, i) => {
    const old = s.at <= cut[2], out = [];
    if (!old && !marked) { marked = true; if (i > 0) out.push(h('li', { class: 'mark-here' }, h('i', { 'aria-hidden': 'true' }), h('b', null, `You left off here. ${fresh} new.`))); }
    out.push(h('li', { class: old ? 'old' : '' }, h('i', { 'aria-hidden': 'true' }), h('div', null, h('small', null, `${date(s.at)}, ${clock(s.at)}`), h('a', { href: k.safe(s.url), target: '_blank', rel: 'noopener', onclick: () => k.markRead(s.id) }, s.title), !old && s.summary && h('p', null, s.summary), !old && h('small', null, k.outletName(s), s.also.length > 0 && `, also ${[...new Set(s.also.map(k.outletName))].filter(n => n !== k.outletName(s)).slice(0, 3).join(', ') || 'updated'}`))));
    return out;
  });
  if (!fresh) rows.push(h('li', { class: 'mark-here' }, h('i', { 'aria-hidden': 'true' }), h('b', null, 'You’re up to date.')));
  const choose = id => { state.thread = null; const x = list.find(y => y.id === id); state.thread = id; state.mine = seen[id] ?? 0; state.since = seen[id] ? 'mine' : 'never'; redraw(); };
  const news = x => seen[x.id] ? x.steps.filter(s => s.at > seen[x.id]).length : 0;
  return h('section', { class: 'tool thread' },
    h('nav', { class: 'running', 'aria-label': 'Running stories' }, h('h2', null, 'Running stories'), list.map((x, i) => button(`t-${i}`, { 'aria-pressed': String(x === t), onclick: () => choose(x.id) }, h('b', null, x.title), h('small', null, `${k.plural(x.steps.length, 'development')} since ${date(x.first)}`, news(x) > 0 && h('em', null, `${news(x)} new`))))),
    h('div', { class: 'timeline' }, h('header', null, h('label', { class: 'pick' }, h('span', null, 'Story'), h('select', { 'data-k': 'thread-story', 'aria-label': 'Story', onchange: e => choose(e.target.value) }, list.map(x => h('option', { value: x.id, selected: x === t }, x.title)))), h('h1', null, t.title), h('p', null, 'I last read about this'),
      h('div', { role: 'group', 'aria-label': 'I last read about this' }, cuts.map(([id, name]) => button(`since-${id}`, { 'aria-pressed': String(id === cut[0]), onclick: () => { state.since = id; redraw(); } }, name)))),
      h('ol', null, rows), h('div', { class: 'after' }, state.mine < t.last && button('caught', { class: 'solid', onclick: remember }, 'Mark as caught up'), h('p', { class: 'note' }, 'What you already know folds away. Halftone keeps running stories for 45 days after their last update.'))));
}
