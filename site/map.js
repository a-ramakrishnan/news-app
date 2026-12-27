// The day as a mindmap: today in the middle, sections as branches, stories as leaves.
// Laid out in plain pixels around (0, 0), then panned and zoomed as one transformed layer.
const LEAF = 62, GAP = 26, X = { section: 236, leaf: 332 }, LEAF_W = 312;
export const BRANCH = ['#00a7e1', '#e6007e', '#ffd400', '#7a7a7a'];

export function mindmap({ h, sections, stories, centre, badge, isRead, openStory, onFocus, focus, narrow }) {
  const lines = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  lines.setAttribute('aria-hidden', 'true');
  const layer = h('div', { class: 'layer' }), root = h('div', { class: 'map', role: 'group', 'aria-label': 'Mindmap of today’s stories' }, layer);
  layer.append(lines, h('div', { class: 'node centre' }, centre));

  const bounds = { x: 100, y: 100 };
  const path = (x1, y1, x2, y2, colour, w, m = (x1 + x2) / 2) => {
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', `M${x1} ${y1}C${m} ${y1} ${m} ${y2} ${x2} ${y2}`);
    p.setAttribute('stroke', colour); p.setAttribute('stroke-width', w); lines.append(p);
  };
  const place = (el, x, y, left) => { el.style.left = `${x}px`; el.style.top = `${y}px`; if (left) el.classList.add('left'); layer.append(el); };

  const leafFor = (st, colour) => h('button', { class: `node leaf ${isRead(st) ? 'read' : ''}`, 'data-ids': st.items.map(x => x.id).join(' '), onclick: () => openStory(st) },
    badge(st, colour), h('span', { class: 'label' }, h('b', null, st.items[0].title), st.outlets > 1 && h('small', null, `${st.outlets} outlets`)));

  const branches = sections.map((s, i) => {
    const all = stories.filter(x => x.section === s.id);
    return { s, all, colour: BRANCH[i % BRANCH.length], leaves: focus ? (focus === s.id ? all.slice(0, 8) : []) : all.slice(0, innerHeight >= 1050 ? 3 : 2) };
  }).filter(b => b.all.length);
  // Phones: one column, with every branch curling off a trunk on the left.
  if (narrow) {
    let y = 130;
    for (const b of branches) {
      const mid = y + 22, open = focus === b.s.id;
      path(170, 0, 14, mid, b.colour, 5, -70);
      const n = h('button', { class: 'node branch', 'aria-expanded': String(open || !focus), 'data-section': b.s.id, onclick: () => onFocus(open ? null : b.s.id) }, b.s.name, h('small', null, b.all.length));
      n.style.setProperty('--c', b.colour); place(n, 14, mid); n.classList.add('start');
      y += 52;
      for (const st of b.leaves) { path(40, mid + 20, 62, y + LEAF / 2, b.colour, st.outlets > 1 ? 4 : 2, 40); place(leafFor(st, b.colour), 62, y + LEAF / 2); y += LEAF; }
      y += 14;
    }
    bounds.h = y + 110;
  }
  const half = Math.ceil(branches.length / 2);
  if (!narrow) [branches.slice(0, half), branches.slice(half)].forEach((side, k) => {
    const dir = k ? -1 : 1, size = b => b.leaves.length ? b.leaves.length * LEAF : 40;
    let y = -(side.reduce((t, b) => t + size(b) + GAP, 0) - GAP) / 2;
    bounds.y = Math.max(bounds.y, -y);
    for (const b of side) {
      const mid = y + size(b) / 2, open = focus === b.s.id;
      path(0, 0, dir * (X.section - 60), mid, b.colour, 5);
      const n = h('button', { class: 'node branch', 'aria-expanded': String(open || !focus), title: open ? 'Show every section' : `Expand ${b.s.name}`, 'data-section': b.s.id, onclick: () => onFocus(open ? null : b.s.id) }, b.s.name, h('small', null, b.all.length));
      n.style.setProperty('--c', b.colour);
      place(n, dir * X.section, mid);
      b.leaves.forEach((st, i) => {
        const ly = y + LEAF * (i + 0.5);
        path(dir * (X.section + 50), mid, dir * X.leaf, ly, b.colour, st.outlets > 1 ? 4 : 2);
        place(leafFor(st, b.colour), dir * X.leaf, ly, dir < 0);
      });
      if (b.leaves.length) bounds.x = X.leaf + LEAF_W; else bounds.x = Math.max(bounds.x, X.section + 70);
      y += size(b) + GAP;
    }
  });

  /* pan and zoom */
  let x = 0, y = 0, z = 1, moved = false;
  const apply = () => { layer.style.transform = `translate(${x}px,${y}px) scale(${z})`; };
  const fit = () => {
    const w = root.clientWidth, t = root.clientHeight;
    if (!w) return;
    if (narrow) { z = Math.min(1.5, (w - 16) / 382); x = 12 * z; y = 170 * z; return apply(); }
    z = Math.max(0.6, Math.min(1.25, (w - 40) / (2 * bounds.x), (t - 110) / (2 * bounds.y)));
    x = w / 2; y = (t + 40) / 2; apply();
  };
  const zoom = (f, cx = root.clientWidth / 2, cy = root.clientHeight / 2) => {
    const next = Math.max(0.35, Math.min(2.5, z * f)); x = cx - (cx - x) * next / z; y = cy - (cy - y) * next / z; z = next; apply();
  };
  const at = e => { const r = root.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const fingers = new Map();
  root.addEventListener('wheel', e => {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) zoom(Math.exp(-e.deltaY * 0.01), ...at(e)); else { x -= e.deltaX; y -= e.deltaY; apply(); }
  }, { passive: false });
  root.addEventListener('pointerdown', e => { if (!fingers.size) moved = false; fingers.set(e.pointerId, at(e)); });
  root.addEventListener('pointermove', e => {
    const was = fingers.get(e.pointerId); if (!was) return;
    const is = at(e), dx = is[0] - was[0], dy = is[1] - was[1];
    if (!moved && Math.hypot(dx, dy) < 5) return;
    if (!moved) { moved = true; root.setPointerCapture(e.pointerId); root.classList.add('drag'); }
    if (fingers.size === 1) { x += dx; y += dy; apply(); }
    else {
      const other = [...fingers].find(([id]) => id !== e.pointerId)[1], d = p => Math.hypot(p[0] - other[0], p[1] - other[1]);
      zoom(d(is) / (d(was) || 1), (is[0] + other[0]) / 2, (is[1] + other[1]) / 2);
    }
    fingers.set(e.pointerId, is);
  });
  const up = e => { fingers.delete(e.pointerId); if (!fingers.size) root.classList.remove('drag'); };
  root.addEventListener('pointerup', up); root.addEventListener('pointercancel', up); root.addEventListener('pointerleave', up);
  root.addEventListener('click', e => { if (moved) { e.stopPropagation(); e.preventDefault(); moved = false; } }, true); // a drag is not a click
  // Keyboard users: bring a focused node into view.
  root.addEventListener('focusin', e => {
    root.scrollTo(0, 0);
    const n = e.target.closest('.node'); if (!n || !e.target.matches(':focus-visible')) return;
    const r = n.getBoundingClientRect(), b = root.getBoundingClientRect();
    x += Math.max(0, b.left + 20 - r.left) - Math.max(0, r.right - b.right + 20); y += Math.max(0, b.top + 70 - r.top) - Math.max(0, r.bottom - b.bottom + 20); apply();
  });
  new ResizeObserver(fit).observe(root);
  root.append(h('div', { class: 'zoom' }, h('button', { 'aria-label': 'Zoom in', onclick: () => zoom(1.25) }, '+'), h('button', { 'aria-label': 'Zoom out', onclick: () => zoom(0.8) }, '−'), h('button', { onclick: fit }, 'Fit')));
  return root;
}
