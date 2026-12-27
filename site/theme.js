// Runs before first paint so a chosen theme never flashes.
try {
  const p = JSON.parse(localStorage.getItem('halftone') || '{}').prefs || {};
  if (p.theme && p.theme !== 'auto') document.documentElement.dataset.theme = p.theme;
  if (p.size) document.documentElement.dataset.size = p.size;
} catch { /* storage unavailable: defaults apply */ }
