'use strict';
/*
 * Third-party page assets for the Playwright web server. Every test page load used to fetch the
 * Tailwind Play CDN and Google Fonts live, so a slow or failed CDN shifted the layout or failed
 * the run. With VECTURA_OFFLINE_ASSETS=1 (set by playwright.config.js) scripts/dev-server.js
 * fetches them once before it listens, keeps them in memory, and serves HTML that points at
 * them. Nothing is written to disk and the shipped index.html does not change.
 */

// The same pin as tests/e2e/visual.spec.js (TAILWIND_CDN).
const TAILWIND_URL = 'https://cdn.tailwindcss.com/3.4.17';
const TAILWIND_REF = /https:\/\/cdn\.tailwindcss\.com\/?(?=["'])/g;
const FONT_CSS_REF = /https:\/\/fonts\.googleapis\.com\/css2\?[^"']+/;
const FONT_PRECONNECT = /[ \t]*<link rel="preconnect" href="https:\/\/fonts\.(?:googleapis|gstatic)\.com"[^>]*>\r?\n?/g;
const FONT_FILE_REF = /https:\/\/fonts\.gstatic\.com\/[^)\s'"]+/g;

const TAILWIND_PATH = '/__vendor/tailwind.js';
const FONT_CSS_PATH = '/__vendor/fonts.css';
const FONT_DIR = '/__vendor/fonts';

// Google Fonts picks the format by User-Agent. Chromium and WebKit get the same variable woff2
// files with unicode-range subsets; an unknown agent would get one large TTF per weight.
const USER_AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';

// The deadline covers all assets together and stays under the webServer timeout (120 s).
const DEFAULTS = { attempts: 4, timeoutMs: 15_000, backoffMs: 1_000, deadlineMs: 90_000 };

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function fetchWithRetry(url, options = {}) {
  const { attempts, timeoutMs, backoffMs, deadline, fetcher, sleep, now } = {
    ...DEFAULTS, fetcher: fetch, sleep: pause, now: Date.now, deadline: Infinity, ...options,
  };
  let failure = 'no attempt was made before the deadline';
  let made = 0;
  while (made < attempts) {
    const remaining = deadline - now();
    if (remaining <= 0) break;
    made += 1;
    try {
      // The signal also bounds the body read.
      const res = await fetcher(url, {
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(Math.ceil(Math.min(timeoutMs, remaining))),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = Buffer.from(await res.arrayBuffer());
      if (!body.length) throw new Error('empty response');
      return body;
    } catch (error) {
      failure = error.message || String(error);
    }
    const wait = backoffMs * 2 ** (made - 1);
    if (made >= attempts || now() + wait >= deadline) break;
    await sleep(wait);
  }
  throw new Error(`offline assets: cannot fetch ${url} after ${made} attempt(s): ${failure}`);
}

// Returns { files: Map<path, {type, body}>, rewrite(html) }. `indexHtml` names the font CSS URL,
// so the families and weights always follow the real page.
async function loadOfflineAssets(indexHtml, options = {}) {
  const now = options.now || Date.now;
  const opts = { ...options, deadline: now() + (options.deadlineMs || DEFAULTS.deadlineMs) };
  const fontCssUrl = (FONT_CSS_REF.exec(indexHtml) || [])[0];
  if (!fontCssUrl || !indexHtml.match(TAILWIND_REF)) {
    throw new Error('offline assets: index.html no longer has the Tailwind CDN script and Google Fonts link this rewrite expects');
  }

  const [tailwind, fontCss] = await Promise.all([
    fetchWithRetry(TAILWIND_URL, opts),
    fetchWithRetry(fontCssUrl.replace(/&amp;/g, '&'), opts),
  ]);
  let css = fontCss.toString('utf8');
  const fontUrls = [...new Set(css.match(FONT_FILE_REF) || [])];
  if (!fontUrls.length) throw new Error(`offline assets: no font files in the CSS from ${fontCssUrl}`);

  const files = new Map([[TAILWIND_PATH, { type: 'application/javascript; charset=utf-8', body: tailwind }]]);
  await Promise.all(fontUrls.map(async (url) => {
    const local = FONT_DIR + new URL(url).pathname;
    files.set(local, { type: 'font/woff2', body: await fetchWithRetry(url, opts) });
    css = css.split(url).join(local);
  }));
  files.set(FONT_CSS_PATH, { type: 'text/css; charset=utf-8', body: Buffer.from(css) });

  const rewrite = (html) => html
    .replace(TAILWIND_REF, TAILWIND_PATH)
    .split(fontCssUrl).join(FONT_CSS_PATH)
    .replace(FONT_PRECONNECT, '');
  return { files, rewrite };
}

module.exports = { TAILWIND_URL, TAILWIND_PATH, FONT_CSS_PATH, FONT_DIR, fetchWithRetry, loadOfflineAssets };
