const { test, expect } = require('@playwright/test');

// Owner feedback: algorithm-specific controls first, Noise Stack last (before the shared Post-Processing Lab).
test.use({ viewport: { width: 1600, height: 2400 } });

const boot = async (page, type) => {
  await page.goto('/');
  await page.waitForFunction(() => !!(window.app && window.app.ui && window.app.engine));
  await page.evaluate((t) => {
    const eng = window.app.engine;
    eng.activeLayerId = eng.addLayer(t);
    window.app.ui.renderLayers();
    window.app.ui.buildControls();
  }, type);
  await page.waitForTimeout(300);
};

const y = (page, sel) => page.locator(`#dynamic-controls ${sel}`).first().evaluate((el) => el.getBoundingClientRect().top);

test('flowfield: Base flow and Flow sections sit above the Noise Stack', async ({ page }) => {
  await boot(page, 'flowfield');
  const stack = await y(page, '.noise-stack');
  expect(await y(page, '.control-section-title:text-is("Base flow")')).toBeLessThan(stack);
  expect(await y(page, '.control-section-title:text-is("Flow")')).toBeLessThan(stack);
  expect(await y(page, '.control-label:text-is("Chaos")')).toBeLessThan(stack);
  expect(stack).toBeLessThan(await y(page, '.global-section'));
});

test('wavetable: own controls (Line Offset, Continuity) sit above the Noise Stack', async ({ page }) => {
  await boot(page, 'wavetable');
  const stack = await y(page, '.noise-stack');
  expect(await y(page, '.control-label:text-is("Continuity")')).toBeLessThan(stack);
  expect(await y(page, '.control-label:text-is("Lines")')).toBeLessThan(stack);
  expect(stack).toBeLessThan(await y(page, '.global-section'));
});
