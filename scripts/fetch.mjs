const HEADERS = { 'user-agent': 'Mozilla/5.0 (compatible; HalftoneReader/1.0; RSS)', accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*' };

export async function get(url, tries = 2) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(15000), headers: HEADERS });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.text();
    } catch (e) { if (i >= tries) throw e; await new Promise(r => setTimeout(r, 1500)); }
  }
}
