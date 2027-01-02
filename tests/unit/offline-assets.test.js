const fs = require('fs');
const path = require('path');
const {
  TAILWIND_URL, TAILWIND_PATH, FONT_CSS_PATH, FONT_DIR, fetchWithRetry, loadOfflineAssets,
} = require('../../scripts/lib/offline-assets');

const ROOT = path.resolve(__dirname, '../..');
const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const FONT_URL = 'https://fonts.gstatic.com/s/spacegrotesk/v1/latin.woff2';
const CSS = `/* latin */\n@font-face { font-family: 'Space Grotesk'; src: url(${FONT_URL}) format('woff2'); unicode-range: U+0000-00FF; }\n`;

const reply = (body, status = 200) => ({
  ok: status < 300,
  status,
  arrayBuffer: async () => new TextEncoder().encode(body).buffer,
});
const bodyFor = (url) => (url.includes('googleapis') ? CSS : url === FONT_URL ? 'woff2-bytes' : 'tailwind-js');
const noWait = async () => {};

describe('offline page assets', () => {
  test('rewrites the real index.html to same-origin assets', async () => {
    const asked = [];
    const { files, rewrite } = await loadOfflineAssets(indexHtml, {
      fetcher: async (url) => { asked.push(url); return reply(bodyFor(url)); },
    });
    const html = rewrite(indexHtml);

    expect(html).not.toMatch(/cdn\.tailwindcss\.com|fonts\.googleapis\.com|fonts\.gstatic\.com/);
    expect(html).toContain(`<script src="${TAILWIND_PATH}"></script>`);
    expect(html).toContain(`href="${FONT_CSS_PATH}"`);
    expect(asked).toContain(TAILWIND_URL);
    expect(asked.some((u) => /css2\?family=JetBrains\+Mono.*Space\+Grotesk/.test(u))).toBe(true);

    const local = `${FONT_DIR}/s/spacegrotesk/v1/latin.woff2`;
    expect(files.get(local)).toMatchObject({ type: 'font/woff2' });
    expect(files.get(local).body.toString()).toBe('woff2-bytes');
    const css = files.get(FONT_CSS_PATH).body.toString();
    expect(css).toContain(`url(${local})`);
    expect(css).toContain('unicode-range: U+0000-00FF');
    expect(files.get(TAILWIND_PATH).body.toString()).toBe('tailwind-js');
  });

  test('leaves HTML without those assets unchanged', async () => {
    const { rewrite } = await loadOfflineAssets(indexHtml, { fetcher: async (url) => reply(bodyFor(url)) });
    const other = '<html><head><link href="https://fonts.googleapis.com/css2?family=Inter" rel="stylesheet"></head></html>';
    expect(rewrite(other)).toBe(other);
  });

  test('pins the same Tailwind build as the visual snapshots', () => {
    const visual = fs.readFileSync(path.join(ROOT, 'tests/e2e/visual.spec.js'), 'utf8');
    expect(visual).toContain(`'${TAILWIND_URL}'`);
  });

  test('retries network errors and bad statuses with growing backoff', async () => {
    const waits = [];
    const outcomes = [() => { throw new Error('ECONNRESET'); }, () => reply('', 503), () => reply(''), () => reply('ok')];
    const body = await fetchWithRetry('https://example.test/a', {
      fetcher: async () => outcomes.shift()(),
      sleep: async (ms) => { waits.push(ms); },
      backoffMs: 10,
    });
    expect(body.toString()).toBe('ok');
    expect(waits).toEqual([10, 20, 40]);
  });

  test('fails with the URL and the last error after all attempts', async () => {
    let calls = 0;
    await expect(loadOfflineAssets(indexHtml, {
      fetcher: async (url) => {
        if (url !== TAILWIND_URL) return reply(bodyFor(url));
        calls += 1;
        return reply('', 502);
      },
      sleep: noWait,
    })).rejects.toThrow(`cannot fetch ${TAILWIND_URL} after 4 attempt(s): HTTP 502`);
    expect(calls).toBe(4);
  });

  test('stops at the shared deadline', async () => {
    let clock = 0;
    let calls = 0;
    await expect(fetchWithRetry('https://example.test/slow', {
      fetcher: async () => { calls += 1; clock += 40; throw new Error('timeout'); },
      sleep: async (ms) => { clock += ms; },
      now: () => clock,
      deadline: 100,
      backoffMs: 10,
    })).rejects.toThrow('https://example.test/slow after 2 attempt(s)');
    expect(calls).toBe(2);
  });

  test('refuses an index.html that no longer matches the rewrite', async () => {
    await expect(loadOfflineAssets('<html></html>', { fetcher: async () => reply('x') }))
      .rejects.toThrow('index.html no longer has');
  });
});
