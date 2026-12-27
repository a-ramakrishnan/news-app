// Halftone illustrations for stories that arrive without a photo. Each section has
// a subject, described as a tone field f(x, y) from 0 to 1, printed as ink dots.
const TAU = Math.PI * 2, clamp = v => Math.max(0, Math.min(1, v)), mix = (a, b, t) => a + (b - a) * t;
const ball = (x, y, cx, cy, r) => { const dx = (x - cx) / r, dy = (y - cy) / r, d = dx * dx + dy * dy; return d > 1 ? null : clamp(0.3 + 0.75 * (dx * 0.6 + dy * 0.7 + 0.35)); };

const FIELDS = {
  world: s => (x, y) => { const cx = mix(0.6, 1.2, s[0]), b = ball(x, y, cx, 0.62, 0.52); if (b == null) return 0.1 + 0.12 * y; const lon = Math.sin((x - cx) * 7 + s[1] * 6) * Math.cos((y - 0.6) * 9 + s[2] * 6 + x * 3); return lon > 0.12 ? clamp(b + 0.35) : b * 0.45; },
  business: s => (x, y) => { const n = 7, i = Math.floor(x / 1.6 * n), h = 0.2 + 0.08 * i + 0.22 * Math.abs(Math.sin(i * 2.3 + s[0] * 9)); const inBar = (x / 1.6 * n) % 1 < 0.74; return inBar && 1 - y < h ? mix(0.95, 0.5, (1 - y) / h) : 0.1 + 0.1 * (1 - y); },
  // A spoked wheel, half sunk like a rising sun.
  india: s => (x, y) => { const dx = x - mix(0.6, 1, s[0]), dy = y - 0.62, d = Math.hypot(dx, dy), a = (Math.atan2(dy, dx) / TAU * 24 + s[1] + 24) % 1; if (d < 0.07) return 0.98; if (d > 0.36 && d < 0.44) return 0.98; if (d < 0.36) return Math.abs(a - 0.5) < 0.012 / d + 0.05 ? 0.9 : 0.12; return clamp(0.5 - (d - 0.44) * 0.75); },
  biotech: s => (x, y) => { const p = x * 6.5 + s[0] * 6, a = 0.5 + 0.27 * Math.sin(p), b = 0.5 - 0.27 * Math.sin(p), near = Math.cos(p) > 0; const da = Math.abs(y - a), db = Math.abs(y - b); if (da < 0.06) return near ? 0.98 : 0.6; if (db < 0.06) return near ? 0.6 : 0.98; const between = y > Math.min(a, b) && y < Math.max(a, b); return between && (x * 11) % 1 < 0.28 ? 0.5 : 0.07; },
  capability: s => (x, y) => { const cx = mix(0.6, 1, s[0]); let t = 0.07; for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + s[1], nx = cx + 0.42 * Math.cos(a), ny = 0.5 + 0.34 * Math.sin(a), b = ball(x, y, nx, ny, 0.1); if (b != null) return clamp(b + 0.3); const u = clamp(((x - cx) * (nx - cx) + (y - 0.5) * (ny - 0.5)) / ((nx - cx) ** 2 + (ny - 0.5) ** 2)); if (Math.hypot(x - cx - u * (nx - cx), y - 0.5 - u * (ny - 0.5)) < 0.018) t = 0.7; } return ball(x, y, cx, 0.5, 0.17) != null ? 0.95 : t; },
  technology: s => (x, y) => { const dx = Math.abs(x - mix(0.55, 1.05, s[0])), dy = Math.abs(y - 0.5), d = Math.max(dx, dy); if (d < 0.17) return 0.92; if (d < 0.23) return 0.05; return clamp(Math.sin(d * 34 - s[1] * 3) * 0.5 + 0.45 - d * 0.35); },
  science: s => (x, y) => { const cx = mix(0.55, 1.05, s[0]), b = ball(x, y, cx, 0.5, 0.27); if (b != null) return b; const a = -0.35 - s[1] * 0.3, dx = x - cx, dy = y - 0.5, u = dx * Math.cos(a) + dy * Math.sin(a), v = -dx * Math.sin(a) + dy * Math.cos(a), r = Math.hypot(u, v * 3.4); return r > 0.42 && r < 0.62 ? 0.8 : 0.08; },
  climate: s => (x, y) => { const b = ball(x, y, mix(0.4, 1.2, s[0]), 0.32, 0.2); let t = b == null ? 0.07 : 0.55; for (let i = 0; i < 4; i++) if (y > 0.46 + i * 0.14 + 0.05 * Math.sin(x * (6 - i) + s[1] * 6 + i * 2)) t = 0.32 + i * 0.2; return t; },
  health: s => (x, y) => { const p = (x + s[0] * 0.3) % 0.8 / 0.8, w = p < 0.4 || p > 0.75 ? 0 : p < 0.5 ? (p - 0.4) * 3.4 : p < 0.63 ? 0.34 - (p - 0.5) * 5 : -0.31 + (p - 0.63) * 2.6; const d = Math.abs(y - (0.5 - w)); return clamp(1.05 - d * 5) * 0.95 + 0.07; },
  culture: s => (x, y) => { const ox = mix(0.2, 1.4, s[0]), a = Math.atan2(x - 0.8, y + 0.15) - (0.8 - ox) * 0.25; if (Math.hypot((x - 0.8) / 0.42, (y - 0.9) / 0.12) < 1) return 0.05; return Math.abs(a) < 0.34 ? 0.12 + 0.2 * y : clamp(0.55 + 0.4 * Math.sin(x * 26)); },
  sport: s => (x, y) => { const cx = mix(0.95, 1.2, s[0]), cy = mix(0.35, 0.5, s[1]), b = ball(x, y, cx, cy, 0.29); if (b != null) { const c = Math.hypot(x - cx - 0.3, y - cy + 0.2); return Math.abs(c - 0.3) < 0.025 ? 0.02 : clamp(b + 0.15); } const t = Math.abs((y - cy) - (cx - x) * 0.45); return x < cx && t < 0.24 ? clamp((x / cx) * 0.7 * (Math.sin(t * 60) > 0 ? 1 : 0.2)) : 0.07; },
};
// Two seeded ink sets per section keep neighbouring stories from matching.
const INKS = { world: ['#00a7e1', '#121212'], india: ['#ffe500', '#e6007e'], business: ['#ffe500', '#121212'], biotech: ['#e6007e', '#121212'], capability: ['#ffe500', '#121212'], technology: ['#e6007e', '#ffffff'], science: ['#121212', '#00c2ff'], climate: ['#00a7e1', '#ffffff'], health: ['#ffffff', '#e6007e'], culture: ['#e6007e', '#ffe500'], sport: ['#ffe500', '#e6007e'] };

export function art(id, section) {
  const c = document.createElement('canvas'), W = c.width = 960, H = c.height = 600, g = c.getContext('2d');
  c.setAttribute('aria-hidden', 'true');
  const n = parseInt(id.slice(0, 9), 16) || 1, seed = [n % 97 / 97, n % 89 / 89, n % 83 / 83];
  const f = (FIELDS[section] ?? FIELDS.world)(seed), pair = INKS[section] ?? INKS.world, [paper, ink] = n % 2 ? pair : [...pair].reverse();
  g.fillStyle = paper; g.fillRect(0, 0, W, H); g.fillStyle = ink; g.beginPath();
  const step = 17, cos = Math.cos(0.4), sin = Math.sin(0.4), R = Math.hypot(W, H) / 2;
  for (let u = -R; u < R; u += step) for (let v = -R; v < R; v += step) {
    const x = W / 2 + u * cos - v * sin, y = H / 2 + u * sin + v * cos;
    if (x < -step || y < -step || x > W + step || y > H + step) continue;
    const r = Math.sqrt(clamp(f(x / H, y / H))) * step * 0.68;
    if (r > 0.8) { g.moveTo(x + r, y); g.arc(x, y, r, 0, TAU); }
  }
  g.fill();
  return c;
}
