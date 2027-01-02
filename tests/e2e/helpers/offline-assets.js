/*
 * Proof that a page load needs no third-party host: every non-local request is aborted, then
 * Tailwind utilities must apply and both UI fonts must load. The Playwright web server provides
 * them (scripts/dev-server.js with VECTURA_OFFLINE_ASSETS=1, see scripts/lib/offline-assets.js).
 */
const { expect } = require('@playwright/test');

const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

async function expectOfflineBoot(page) {
  const blocked = [];
  await page.route((url) => !LOCAL_HOSTS.has(url.hostname), (route) => {
    blocked.push(route.request().url());
    return route.abort();
  });
  await page.goto('/', { waitUntil: 'load' });
  const hint = 'if these fail, the server on this port may lack VECTURA_OFFLINE_ASSETS=1 (reused dev server): stop it or set PW_PORT';

  // A class no shipped stylesheet defines: only a running Tailwind can generate it.
  await page.evaluate(() => {
    const probe = document.createElement('div');
    probe.id = 'offline-assets-probe';
    probe.className = 'absolute w-[137px]';
    document.body.appendChild(probe);
  });
  await expect(page.locator('#offline-assets-probe'), hint).toHaveCSS('width', '137px');

  // fonts.check() is also true when no @font-face exists at all, so count the loaded faces too.
  const fonts = await page.evaluate(async () => {
    const out = {};
    for (const family of ['Space Grotesk', 'JetBrains Mono']) {
      const faces = await document.fonts.load(`12px "${family}"`);
      out[family] = { faces: faces.length, check: document.fonts.check(`12px "${family}"`) };
    }
    return out;
  });
  for (const [family, state] of Object.entries(fonts)) {
    expect(state.faces, `${family}: loaded faces (${hint})`).toBeGreaterThan(0);
    expect(state.check, `${family}: document.fonts.check`).toBe(true);
  }
  expect(blocked, 'third-party requests made by the page load').toEqual([]);
}

module.exports = { expectOfflineBoot };
