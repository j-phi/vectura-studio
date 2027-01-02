const { test, expect } = require('@playwright/test');
const { waitLayoutSettled, waitGeometryStable } = require('./helpers/target-audit-core');
const touch = require('./helpers/touch');

const captureActiveLayerGeometry = async (page) =>
  page.evaluate(() => {
    const round = (value, precision = 3) => {
      const factor = Math.pow(10, precision);
      return Math.round(Number(value) * factor) / factor;
    };
    const signatureForPaths = (paths = []) => {
      let hash = 2166136261;
      const push = (value) => {
        const text = String(value);
        for (let i = 0; i < text.length; i += 1) {
          hash ^= text.charCodeAt(i);
          hash = Math.imul(hash, 16777619);
        }
      };
      (paths || []).forEach((path, pathIndex) => {
        push(`p${pathIndex}:`);
        if (!Array.isArray(path)) {
          push('null;');
          return;
        }
        path.forEach((pt, pointIndex) => {
          push(`${pointIndex}:${round(pt?.x)}:${round(pt?.y)};`);
        });
        if (path.meta?.kind) push(`kind:${path.meta.kind};`);
      });
      return `${paths.length}:${hash >>> 0}`;
    };
    const layer = window.app?.engine?.getActiveLayer?.();
    return {
      type: layer?.type || null,
      signature: signatureForPaths(layer?.paths || []),
      sourcePathsMaterialized: layer?.sourcePaths != null,
      formula: document.getElementById('formula-display')?.innerText?.trim() || '',
      about: document.getElementById('algo-desc')?.innerText?.trim() || '',
    };
  });

const captureAutumnGridSeamDiagnostics = async (page) =>
  page.evaluate(() => {
    const app = window.app;
    app.engine.addLayer('pattern');
    const layer = app.engine.getActiveLayer();
    layer.params.patternId = 'hero_autumn';
    layer.params.tileMethod = 'grid';
    layer.params.removeSeams = true;
    layer.params.scale = 1;
    app.engine.generate(layer.id);

    const round = (value, precision = 3) => {
      const factor = Math.pow(10, precision);
      return Math.round(Number(value) * factor) / factor;
    };
    const seamY = 44;
    const seamTolerance = 0.001;
    const seamEndpoints = new Map();
    const crossingSegments = [];

    (layer.paths || []).forEach((path) => {
      for (let i = 0; i + 1 < path.length; i += 1) {
        const a = path[i];
        const b = path[i + 1];
        const aOnSeam = Math.abs(a.y - seamY) <= seamTolerance;
        const bOnSeam = Math.abs(b.y - seamY) <= seamTolerance;

        if (aOnSeam) {
          const key = `${round(a.x)},${round(a.y)}`;
          seamEndpoints.set(key, (seamEndpoints.get(key) || 0) + 1);
        }
        if (bOnSeam) {
          const key = `${round(b.x)},${round(b.y)}`;
          seamEndpoints.set(key, (seamEndpoints.get(key) || 0) + 1);
        }

        const crossesSeam = (a.y < seamY && b.y > seamY) || (a.y > seamY && b.y < seamY);
        if (crossesSeam) {
          crossingSegments.push({
            a: { x: round(a.x), y: round(a.y) },
            b: { x: round(b.x), y: round(b.y) },
            dx: round(Math.abs(a.x - b.x)),
            dy: round(Math.abs(a.y - b.y)),
          });
        }
      }
    });

    const oddEndpoints = [...seamEndpoints.entries()].filter(([, count]) => count % 2 === 1);
    const longCrossings = crossingSegments.filter((segment) => segment.dx > 2 || segment.dy > 2);

    return {
      pathCount: layer.paths.length,
      seamPointCount: seamEndpoints.size,
      oddEndpointCount: oddEndpoints.length,
      oddEndpoints,
      crossingSegmentCount: crossingSegments.length,
      crossingSegments,
      longCrossings,
    };
  });

const captureRepresentativePatternIds = async (page) =>
  page.evaluate(() => {
    const patterns = window.Vectura.PATTERNS || [];
    const categories = new Map();
    const addCategory = (key, id) => {
      if (!key || !id || categories.has(key)) return;
      categories.set(key, id);
    };
    const shapeCountForSvg = (svg = '') => {
      const matches = svg.match(/<(path|polygon|rect|circle|ellipse)\b/gi);
      return matches ? matches.length : 0;
    };
    const pathCountForSvg = (svg = '') => {
      const matches = svg.match(/<path\b/gi);
      return matches ? matches.length : 0;
    };
    const moveCountForSvg = (svg = '') => {
      const matches = svg.match(/[Mm][0-9\s,.-]/g);
      return matches ? matches.length : 0;
    };

    patterns
      .filter((pattern) => pattern.fills)
      .forEach((pattern) => {
        const svg = pattern.svg || '';
        const shapeCount = shapeCountForSvg(svg);
        const pathCount = pathCountForSvg(svg);
        const moveCount = moveCountForSvg(svg);
        const evenOdd = /fill-rule="evenodd"/.test(svg);

        if (evenOdd && moveCount > 8) addCategory('evenodd-dense-subpaths', pattern.id);
        if (evenOdd && shapeCount > 1) addCategory('evenodd-multi-element', pattern.id);
        if (!evenOdd && pathCount === 1 && moveCount > 4) addCategory('single-path-compound', pattern.id);
        if (shapeCount > 8) addCategory('many-fill-elements', pattern.id);
        if (pattern.lines && pattern.fills) addCategory('mixed-line-fill', pattern.id);
      });

    return Array.from(
      new Set([
        'hero_autumn',
        'hero_bamboo',
        'hero_bank-note',
        'hero_bathroom-floor',
        'hero_dominos',
        ...categories.values(),
      ])
    );
  });


// TUX-008: on a touch tablet (body.tablet-layout.touch-ui) both panes start closed and at most one
// drawer is open, so a test that touches a pane control opens that pane first. Desktop and touch-wide
// dock the panes, so the helper does nothing there. It uses the controller API (fixture, not the
// behaviour under test); tests/e2e/touch/canvas-share.spec.js drives the real taps.
const ensurePaneOpen = async (page, side) => {
  await page.waitForFunction(() => !!(window.Vectura && window.Vectura.UI && window.Vectura.UI.Workspace && window.Vectura.UI.Workspace.paneState));
  await page.evaluate((s) => {
    const b = document.body;
    if (!b.classList.contains('tablet-layout') || !b.classList.contains('touch-ui')) return;
    window.Vectura.UI.Workspace.paneState.open(s);
  }, side);
};
const closeDrawers = async (page) => {
  await page.evaluate(() => {
    const ps = window.Vectura && window.Vectura.UI && window.Vectura.UI.Workspace && window.Vectura.UI.Workspace.paneState;
    const b = document.body;
    if (ps && b.classList.contains('tablet-layout') && b.classList.contains('touch-ui')) ps.closeAll();
  });
};

const addAlgoLayer = async (page, type = 'wavetable') => {
  await ensurePaneOpen(page, 'right');
  await page.click('#btn-add-layer');
  // The Algorithm Layer row opens the 2D / 3D / Image chooser; pick the layer from it.
  await page.click('.lvl-add-item[data-add="algo-parent"]');
  await page.click(`#lvl-algo-submenu [data-algo-type="${type}"]`);
};

// Mirror is an Effect now (layer-effects 3A). Legacy mirror containers still load from old files and must
// keep working, so these tests create one the way a loaded file does.
const insertLegacyMirror = (page) => page.evaluate(() => {
  const app = window.app;
  const selected = app.getSelectedLayers().filter((layer) => layer && !layer.isGroup);
  app.pushHistory();
  const id = app.addModifierLayer('mirror');
  if (selected.length) app.ui.assignLayersToParent(id, selected);
  app.setSelection([id], id);
  app.engine.setActiveLayerId(id);
  app.ui.renderLayers();
  app.ui.buildControls();
  app.render();
});

test.describe('Vectura smoke interactions', () => {
  test('fill-built hero patterns do not retain swallowed subpaths in extracted boundaries', async ({ page }) => {
    await page.goto('/');

    const diagnostics = await page.evaluate(() => {
      const pointInPoly = window.Vectura.AlgorithmRegistry._polyContainsPoint;
      const centerPoint = (path = []) => {
        const sum = path.reduce(
          (acc, pt) => ({
            x: acc.x + pt.x,
            y: acc.y + pt.y,
          }),
          { x: 0, y: 0 }
        );
        const count = Math.max(1, path.length);
        return {
          x: sum.x / count,
          y: sum.y / count,
        };
      };

      const ids = ['hero_anchors-away', 'hero_dominos', 'hero_autumn', 'hero_bathroom-floor'];
      const output = {};
      ids.forEach((id) => {
        const data = window.Vectura.AlgorithmRegistry.patternGetGroups(id);
        const paths = (data?.groups || []).flatMap((group) => group.paths || []);
        const enclosedCount = paths.filter((path, index) => {
          const sample = centerPoint(path);
          return paths.some((other, otherIndex) =>
            otherIndex !== index
            && Array.isArray(other)
            && other.length >= 4
            && pointInPoly(sample, other)
          );
        }).length;
        output[id] = {
          pathCount: paths.length,
          enclosedCount,
          shortPaths: paths.filter((path) => (path?.length || 0) < 20).length,
        };
      });
      return output;
    });

    expect(diagnostics['hero_anchors-away'].enclosedCount).toBe(0);
    expect(diagnostics['hero_autumn'].enclosedCount).toBe(0);
    expect(diagnostics['hero_bathroom-floor'].enclosedCount).toBe(0);

    expect(diagnostics['hero_dominos'].shortPaths).toBeLessThan(40);
  });


  test('representative source-fidelity coverage spans the expected compound-fill tile archetypes', async ({ page }) => {
    await page.goto('/');

    const representativeIds = await captureRepresentativePatternIds(page);

    expect(representativeIds).toEqual(expect.arrayContaining([
      'hero_autumn',
      'hero_bamboo',
      'hero_bank-note',
      'hero_bathroom-floor',
      'hero_dominos',
    ]));
    expect(representativeIds.length).toBeGreaterThanOrEqual(6);
  });


  test('custom SVG tile import blocks save for unmatched seam crossings', async ({ page }) => {
    await page.goto('/');

    const diagnostics = await page.evaluate(() => {
      window.app.engine.addLayer('pattern');
      const layer = window.app.engine.getActiveLayer();
      window.app.ui.openPatternTileImportReview({
        fileName: 'invalid.svg',
        svgText: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><path fill="none" stroke="#000" d="M10 0L10 12"/></svg>',
        layer,
      });
      return {
        disabled: Boolean(window.app.ui.modal.bodyEl.querySelector('[data-pattern-import-save]')?.disabled),
        issueCount: window.app.ui.modal.bodyEl.querySelectorAll('[data-pattern-import-issues] > div').length,
      };
    });

    expect(diagnostics.disabled).toBe(true);
    expect(diagnostics.issueCount).toBeGreaterThan(0);
  });

  test('custom patterns round-trip through vectura payload serialization', async ({ page }) => {
    await page.goto('/');

    const diagnostics = await page.evaluate(() => {
      const app = window.app;
      app.engine.addLayer('pattern');
      const layer = app.engine.getActiveLayer();
      const saved = window.Vectura.PatternRegistry.saveCustomPattern({
        id: 'roundtrip-demo',
        name: 'Roundtrip Demo',
        svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><path fill="#000" d="M0 0h10v10H0zM10 10h10v10H10z"/></svg>',
      });
      layer.params.patternId = saved.id;
      app.engine.generate(layer.id);
      const payload = app.ui._serializeVecturaPayload();
      app.ui._applyVecturaPayload(payload);
      const restoredPatternLayer = (app.engine.layers || []).find((entry) => entry.type === 'pattern' && entry.params?.patternId === saved.id);
      const pattern = window.Vectura.PatternRegistry.getPatternById(saved.id);
      return {
        hasPattern: Boolean(pattern),
        activePatternId: restoredPatternLayer?.params?.patternId || null,
        exportedCount: Array.isArray(payload.customPatterns) ? payload.customPatterns.length : 0,
      };
    });

    expect(diagnostics.hasPattern).toBe(true);
    expect(diagnostics.activePatternId).toBe('custom-roundtrip-demo');
    expect(diagnostics.exportedCount).toBeGreaterThan(0);
  });

  test('mobile-layout toolbar does not occlude right-pane Add Layer button', async ({ page }) => {
    // Regression: b7b5dc8 raised body.mobile-layout #tool-bar to z-index 60 to
    // sit above auto-collapsed pane drawer slivers (z:55). At tablet-touch
    // widths (834×1194) mobile-layout is active but auto-collapse is not, so
    // the right pane is fully shown — and the bumped toolbar painted over its
    // top edge, hiding #btn-add-layer behind it. The tablet-touch project
    // exercises this path; on desktop chromium the panes are not absolute, so
    // this test is a no-op there.
    await page.goto('/');
    const inMobileLayout = await page.evaluate(() => document.body.classList.contains('mobile-layout'));
    test.skip(!inMobileLayout, 'mobile-layout regression — only meaningful at < 900px viewport');
    // TUX-008: the right pane is a closed drawer on a touch tablet; open it, then keep the occlusion check.
    await ensurePaneOpen(page, 'right');

    const btn = page.locator('#btn-add-layer');
    await expect(btn).toBeVisible();
    const occluder = await page.evaluate(() => {
      const target = document.getElementById('btn-add-layer');
      if (!target) return 'missing';
      const r = target.getBoundingClientRect();
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (!top || top === target || target.contains(top)) return null;
      return top.id || top.className || top.tagName;
    });
    expect(occluder, '#btn-add-layer center is the topmost element').toBeNull();
  });

  test('core interactions remain functional on desktop and touch tablet', async ({ page }, testInfo) => {
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));

    await page.goto('/');
    await addAlgoLayer(page);

    await expect(page.locator('#status-bar')).toBeVisible();
    await ensurePaneOpen(page, 'left');
    await expect(page.locator('#generator-module')).toBeVisible();
    await ensurePaneOpen(page, 'right');
    await expect(page.locator('#layer-list [data-lvl-id]').first()).toBeVisible();
    await closeDrawers(page);
    await page.locator('#btn-pane-toggle-bottom').click();
    await expect
      .poll(async () => (await page.locator('#formula-display').innerText()).trim().length)
      .toBeGreaterThan(0);
    await expect
      .poll(async () => (await page.locator('#algo-desc').innerText()).trim().length)
      .toBeGreaterThan(0);

    const initialLayers = await page.locator('#layer-list [data-lvl-id]').count();
    await addAlgoLayer(page);
    await expect(page.locator('#layer-list [data-lvl-id]')).toHaveCount(initialLayers + 1);

    const initialGeometry = await captureActiveLayerGeometry(page);
    const nextType = initialGeometry.type === 'topo' ? 'harmonograph' : 'topo';
    await ensurePaneOpen(page, 'left');
    await page.selectOption('#generator-module', nextType);
    await expect.poll(async () => (await captureActiveLayerGeometry(page)).type).toBe(nextType);
    await expect.poll(async () => (await captureActiveLayerGeometry(page)).signature).not.toBe(initialGeometry.signature);

    const switchedGeometry = await captureActiveLayerGeometry(page);
    expect(switchedGeometry.sourcePathsMaterialized).toBe(false);
    expect(switchedGeometry.formula.length).toBeGreaterThan(0);
    expect(switchedGeometry.formula).not.toBe(initialGeometry.formula);
    expect(switchedGeometry.about.length).toBeGreaterThan(0);
    expect(switchedGeometry.about).not.toBe(initialGeometry.about);

    await page.locator('#btn-randomize-params').click();

    const linesText = (await page.locator('#stat-lines').innerText()).trim();
    const lineCount = Number(linesText.replace(/[^0-9.-]/g, ''));
    expect(Number.isFinite(lineCount)).toBe(true);
    expect(lineCount).toBeGreaterThan(0);

    const canvas = page.locator('#main-canvas');
    const box = await canvas.boundingBox();
    expect(box).toBeTruthy();

    if (testInfo.project.name.includes('tablet-touch')) {
      const startX = Math.floor(box.x + box.width * 0.4);
      const startY = Math.floor(box.y + box.height * 0.45);
      const endX = Math.floor(box.x + box.width * 0.62);
      const endY = Math.floor(box.y + box.height * 0.55);

      // Hold-to-lift: the 350ms hold timer must fire before the drag moves.
      await touch.drag(page, { x: startX, y: startY }, { x: endX, y: endY }, { holdMs: 450, steps: 1 });
    } else {
      await page.mouse.move(box.x + box.width * 0.45, box.y + box.height * 0.45);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width * 0.62, box.y + box.height * 0.58);
      await page.mouse.up();
    }

    await page.keyboard.press('Control+z');
    expect(pageErrors).toEqual([]);
  });

  test('auto-colorization reapplies across modes and continuous mode updates live', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));

    await page.goto('/');

    const layerCount = await page.locator('#layer-list [data-lvl-id]').count();
    for (let i = layerCount; i < 4; i += 1) {
      await addAlgoLayer(page);
    }

    await ensurePaneOpen(page, 'right');
    await page.click('.right-pane-tab[data-tab="pens"]');
    await page.click('#auto-colorization-header');

    const readPenAssignments = () =>
      page.evaluate(() =>
        (window.app?.engine?.layers || [])
          .filter((layer) => layer && !layer.isGroup)
          .map((layer) => layer.penId || null)
      );

    const enabledToggle = page.locator('#auto-colorization-enabled');
    const modeSelect = page.locator('#auto-colorization-mode');
    const applyBtn = page.locator('#auto-colorization-apply');

    if (await enabledToggle.isChecked()) {
      await enabledToggle.uncheck();
    }

    await modeSelect.selectOption('order');
    await applyBtn.click();
    const orderManual = await readPenAssignments();

    await modeSelect.selectOption('reverse');
    await applyBtn.click();
    const reverseManual = await readPenAssignments();
    expect(reverseManual).not.toEqual(orderManual);

    await enabledToggle.check();
    await modeSelect.selectOption('order');
    const orderContinuous = await readPenAssignments();

    await modeSelect.selectOption('reverse');
    await expect
      .poll(async () => JSON.stringify(await readPenAssignments()))
      .not.toBe(JSON.stringify(orderContinuous));

    expect(pageErrors).toEqual([]);
  });

  test('top menus open settings and help actions', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));

    await page.goto('/');

    await page.locator('#btn-menu-file').click();
    await page.click('#btn-settings');
    await expect(page.locator('#settings-panel')).toHaveClass(/open/);
    // TUX-050: with a mouse Paper stays collapsed; on a coarse pointer (tablet-touch-chromium) it opens. Theme stays open.
    const coarse = await page.evaluate(() => window.matchMedia('(pointer: coarse)').matches);
    await expect(page.locator('#settings-panel .sect--color-paper [data-sect-toggle]')).toHaveAttribute('aria-expanded', coarse ? 'true' : 'false');
    await expect(page.locator('#settings-panel .sect--color-theme [data-sect-toggle]')).toHaveAttribute('aria-expanded', 'true');

    await page.click('#btn-close-settings');
    await expect(page.locator('#settings-panel')).not.toHaveClass(/open/);

    await page.locator('#btn-menu-help').click();
    await page.click('#btn-help');
    await expect(page.locator('#modal-overlay')).toHaveClass(/open/);
    await expect(page.locator('#modal-overlay .modal-title')).toHaveText(/Help Guide/);

    expect(pageErrors).toEqual([]);
  });

  test('document setup shortcut toggles and clear saved preferences removes persisted UI state', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));

    await page.goto('/');

    await page.keyboard.press('ControlOrMeta+K');
    await expect(page.locator('#settings-panel')).toHaveClass(/open/);
    // TUX-050: Paper is collapsed (visibility:hidden) with a mouse, so assert presence only.
    await expect(page.locator('#set-document-units')).toBeAttached();
    // The dimensions toggle is wrapped in `.sw-toggle`, which hides the raw
    // checkbox on Meridian-family skins (the default). Assert presence, not
    // visual visibility — the visible UI is the pill, not the input.
    await expect(page.locator('#set-show-document-dimensions')).toBeAttached();

    await page.keyboard.press('ControlOrMeta+K');
    await expect(page.locator('#settings-panel')).not.toHaveClass(/open/);

    await page.keyboard.press('ControlOrMeta+K');
    await expect(page.locator('#settings-panel')).toHaveClass(/open/);

    const cookieToggle = page.locator('#set-cookie-preferences');
    const showGuides = page.locator('#set-show-guides');

    // The `.sw-toggle` pill hides the underlying <input>, so toggle by clicking
    // the input programmatically (mirrors what clicking the visible pill does).
    await cookieToggle.evaluate((el) => el.click());
    await showGuides.evaluate((el) => el.click());

    await expect
      .poll(async () => page.evaluate(() => document.cookie.includes('vectura_prefs=')))
      .toBe(true);

    // Clear saved preferences now restores ALL settings to factory defaults
    // (not just the cookie flag). showGuides default is true, so the toggle
    // must come back on after clearing.
    await page.locator('#btn-clear-preferences').evaluate(el => el.click());
    await expect(cookieToggle).not.toBeChecked();
    await expect(showGuides).toBeChecked();

    await page.reload();
    await page.keyboard.press('ControlOrMeta+K');
    await expect(page.locator('#settings-panel')).toHaveClass(/open/);
    await expect(page.locator('#set-cookie-preferences')).not.toBeChecked();
    await expect(page.locator('#set-show-guides')).toBeChecked();

    expect(pageErrors).toEqual([]);
  });

  test('theme toggle flips UI theme, Pen 1, and document background in the live app shell', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));

    await page.goto('/');
    await addAlgoLayer(page);

    const themeToggle = page.locator('#theme-toggle');
    await expect(themeToggle).toBeVisible();

    const initial = await page.evaluate(() => {
      const pen1 = (window.Vectura?.SETTINGS?.pens || []).find((pen) => pen.id === 'pen-1');
      const activeLayer = window.app?.engine?.getActiveLayer?.();
      const root = document.documentElement;
      const styles = getComputedStyle(root);
      return {
        theme: window.Vectura?.SETTINGS?.uiTheme,
        pen1: pen1?.color || null,
        layerColor: activeLayer?.color || null,
        bgColor: window.Vectura?.SETTINGS?.bgColor,
        headerBg: styles.getPropertyValue('--color-panel').trim(),
      };
    });
    expect(initial.theme).toBe('dark');

    // Click 1: dark → lark (dark UI + white paper)
    await themeToggle.click();

    await expect
      .poll(async () =>
        page.evaluate(() => ({
          theme: window.Vectura?.SETTINGS?.uiTheme,
          pen1: (window.Vectura?.SETTINGS?.pens || []).find((pen) => pen.id === 'pen-1')?.color || null,
          layerColor: window.app?.engine?.getActiveLayer?.()?.color || null,
          bgColor: window.Vectura?.SETTINGS?.bgColor,
          themeColor: document.querySelector('meta[name=\"theme-color\"]')?.getAttribute('content') || null,
        }))
      )
      .toEqual({
        theme: 'lark',
        pen1: '#000000',
        layerColor: '#000000',
        bgColor: '#ffffff',
        themeColor: '#1b1b1b',
      });

    await expect(themeToggle).toHaveAttribute('aria-label', /light theme/i);

    // Click 2: lark → light
    await themeToggle.click();

    await expect
      .poll(async () =>
        page.evaluate(() => ({
          theme: window.Vectura?.SETTINGS?.uiTheme,
          themeColor: document.querySelector('meta[name=\"theme-color\"]')?.getAttribute('content') || null,
        }))
      )
      .toEqual({
        theme: 'light',
        themeColor: '#efefef',
      });

    await expect(themeToggle).toHaveAttribute('aria-label', /system theme/i);
    expect(pageErrors).toEqual([]);
  });

  test('canvas workspace pixel matches after dark → lark → light → system → dark cycle', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));

    await page.goto('/');
    await expect
      .poll(() => page.evaluate(() => !!(window.app && window.app.renderer && window.app.renderer.ready)), { timeout: 10000 })
      .toBe(true);

    // Sample a pixel in the top-left corner of the canvas — always workspace background,
    // never inside the paper rect regardless of pan/zoom.
    const sampleWorkspacePixel = () =>
      page.evaluate(() => {
        const canvas = document.getElementById('main-canvas');
        const ctx = canvas.getContext('2d');
        const dpr = window.devicePixelRatio || 1;
        const pixel = ctx.getImageData(Math.round(10 * dpr), Math.round(10 * dpr), 1, 1).data;
        return [pixel[0], pixel[1], pixel[2]];
      });

    const initialPixel = await sampleWorkspacePixel();

    const themeToggle = page.locator('#theme-toggle');
    await expect(themeToggle).toBeVisible();

    // Click 1: dark → lark
    await themeToggle.click();
    await expect.poll(() => page.evaluate(() => window.Vectura?.SETTINGS?.uiTheme), { timeout: 5000 }).toBe('lark');

    // Click 2: lark → light
    await themeToggle.click();
    await expect.poll(() => page.evaluate(() => window.Vectura?.SETTINGS?.uiTheme), { timeout: 5000 }).toBe('light');

    // Click 3: light → system (follows the OS; Playwright's default scheme is light, so the sheet stays light)
    await themeToggle.click();
    await expect.poll(() => page.evaluate(() => window.Vectura?.SETTINGS?.uiThemeSystem), { timeout: 5000 }).toBe(true);

    // Click 4: system → dark
    await themeToggle.click();
    await expect.poll(() => page.evaluate(() => window.Vectura?.SETTINGS?.uiTheme), { timeout: 5000 }).toBe('dark');

    // Allow the post-skin-swap re-render (vectura:skin-change) to settle
    await page.waitForTimeout(300);

    const cycledPixel = await sampleWorkspacePixel();

    expect(cycledPixel).toEqual(initialPixel);
    expect(pageErrors).toEqual([]);
  });

  test('export modal owns the default-on remove hidden geometry toggle', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));

    await page.goto('/');
    await addAlgoLayer(page);

    await page.locator('#btn-menu-file').click();
    await page.click('#btn-export');
    await expect(page.locator('#modal-overlay')).toHaveClass(/open/);
    await expect(page.locator('#export-modal-root')).toBeVisible();

    await expect(page.locator('#set-remove-hidden-geometry')).toHaveCount(0);
    await expect(page.locator('#settings-panel .optimization-card')).toHaveCount(0);

    const exportCard = page.locator('#export-modal-root .optimization-card').filter({ hasText: 'Export Settings' });
    await expect(exportCard).toHaveCount(1);

    const hiddenGeometryControl = exportCard.locator('.optimization-control').filter({ hasText: 'Remove Hidden Geometry' });
    await expect(hiddenGeometryControl).toHaveCount(1);

    const toggle = hiddenGeometryControl.locator('input[type="checkbox"]');
    const state = hiddenGeometryControl.locator('span').filter({ hasText: /ON|OFF/ });

    await expect(toggle).toBeChecked();
    await expect(state).toHaveText('ON');
    await expect
      .poll(async () => page.evaluate(() => window.Vectura.SETTINGS.removeHiddenGeometry))
      .toBe(true);

    // The `.sw-toggle` pill hides the underlying <input>, so toggle by clicking
    // the input programmatically (mirrors what clicking the visible pill does).
    await toggle.evaluate((el) => el.click());
    await expect(state).toHaveText('OFF');
    await expect
      .poll(async () => page.evaluate(() => window.Vectura.SETTINGS.removeHiddenGeometry))
      .toBe(false);

    await toggle.evaluate((el) => el.click());
    await expect(state).toHaveText('ON');
    await expect
      .poll(async () => page.evaluate(() => window.Vectura.SETTINGS.removeHiddenGeometry))
      .toBe(true);

    expect(pageErrors).toEqual([]);
  });

  test('line sort works across multiple selected layers', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));

    await page.goto('/');

    const result = await page.evaluate(() => {
      const { Layer, SETTINGS } = window.Vectura;
      const app = window.app;
      const engine = app.engine;
      engine.layers = [];
      SETTINGS.globalLayerCount = 0;

      const buildLayer = (id, name, x1, x2) => {
        const layer = new Layer(id, 'shape', name);
        layer.params.curves = false;
        layer.sourcePaths = [[
          { x: x1, y: 42 },
          { x: x2, y: 42 },
        ]];
        layer.optimization = {
          bypassAll: false,
          steps: [{ id: 'linesort', enabled: true, bypass: false, method: 'greedy', direction: 'horizontal', grouping: 'combined' }],
        };
        return layer;
      };

      const left = buildLayer('linesort-left', 'Left', 20, 40);
      const right = buildLayer('linesort-right', 'Right', 180, 200);

      engine.layers.push(left, right);
      engine.activeLayerId = left.id;
      engine.generate(left.id);
      engine.generate(right.id);
      engine.computeAllDisplayGeometry();

      app.renderer.setSelection([left.id, right.id], right.id);
      SETTINGS.optimizationScope = 'selected';
      // The canvas line-sort overlay is gated on its own flag (the Draw Order eye),
      // decoupled from optimizationPreview so it stays off by default.
      SETTINGS.lineSortOverlayVisible = true;
      app.ui.buildControls();
      app.ui.optimizeTargetsForCurrentScope({ includePlotterOptimize: true });
      app.render();

      return {
        orders: engine.layers.map((layer) => layer.optimizedPaths?.[0]?.meta?.lineSortOrder ?? null),
        targetIds: Array.from(app.ui.getOptimizationTargetIds()),
        rendererTargetIds: Array.from(app.renderer.getOptimizationTargetIds()),
        legendVisible: !document.getElementById('optimization-overlay-legend')?.classList.contains('hidden'),
        sliderStart: document.getElementById('draw-order-input')?.style.getPropertyValue('--draw-order-start') || '',
        sliderEnd: document.getElementById('draw-order-input')?.style.getPropertyValue('--draw-order-end') || '',
      };
    });

    expect(result.orders).toEqual([0, 1]);
    expect(result.targetIds).toEqual(['linesort-left', 'linesort-right']);
    expect(result.rendererTargetIds).toEqual(['linesort-left', 'linesort-right']);
    // The on-canvas legend is retired (stays hidden); the Draw-Order bar carries the
    // start→end print-order gradient via its CSS vars.
    expect(result.legendVisible).toBe(false);
    expect(result.sliderStart).toBeTruthy();
    expect(result.sliderEnd).toBeTruthy();
    expect(pageErrors).toEqual([]);
  });

  test('export modal opens as a large preview-first workspace and supports line-sort preview controls', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));

    await page.goto('/');
    // Flowfield generates many paths; attractor (alphabetically-first default) generates only 1,
    // which would leave orderedItems.length ≤ 1 and keep the legend hidden.
    await page.evaluate(() => {
      const id = window.app.engine.addLayer('flowfield');
      if (id) {
        window.app.renderer?.setSelection?.([id], id);
        window.app.render?.();
      }
    });
    await page.locator('#btn-menu-file').click();
    await page.click('#btn-export');
    await expect(page.locator('#export-modal-root')).toBeVisible();

    const modalBox = await page.locator('#modal-overlay .modal-card').boundingBox();
    const viewport = page.viewportSize();
    expect(modalBox.width).toBeGreaterThanOrEqual(viewport.width * 0.8 - 2);
    expect(modalBox.height).toBeGreaterThanOrEqual(viewport.height * 0.8 - 2);

    const previewSelect = page.locator('#export-preview-mode');
    await previewSelect.selectOption('off');

    // Export modal redesign: each optimization step is now its own section
    // accessed via the sidebar nav, and the per-step Apply toggle is lifted
    // into the section header (`.export-section-apply`).
    await page.locator('#export-modal-nav .export-nav-item[data-section-id="linesort"]').click();
    const lineSortSection = page.locator('#export-modal-root .export-settings-section[data-section-id="linesort"]');
    const applyToggle = lineSortSection.locator('.export-section-apply input[type="checkbox"]');
    await expect(applyToggle).toBeChecked();
    // The `.sw-toggle` pill hides the underlying <input>, so toggle by clicking
    // the input programmatically (mirrors what clicking the visible pill does).
    await applyToggle.evaluate((el) => el.click());
    await expect(applyToggle).not.toBeChecked();
    await applyToggle.evaluate((el) => el.click());

    await expect(previewSelect).toHaveValue('overlay');
    await expect(page.locator('#export-preview-legend')).not.toHaveClass(/hidden/);

    const before = await page.evaluate(() => window.app.ui.exportModalState.view.scale);
    await page.locator('#export-preview-canvas-wrap').hover();
    await page.mouse.wheel(0, -400);
    await expect
      .poll(async () => page.evaluate(() => window.app.ui.exportModalState.view.scale))
      .toBeGreaterThan(before);
    expect(pageErrors).toEqual([]);
  });

  test('optimized export preserves hidden geometry when remove hidden geometry is off', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name.includes('tablet-touch'), 'Desktop export assertion only.');
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));

    await page.goto('/');

    const svg = await page.evaluate(async () => {
      const { app, Vectura } = window;
      const { Layer, SETTINGS } = Vectura;

      const createCirclePath = (cx, cy, r, segments = 48) => {
        const points = [];
        for (let i = 0; i <= segments; i += 1) {
          const t = (i / segments) * Math.PI * 2;
          points.push({
            x: cx + Math.cos(t) * r,
            y: cy + Math.sin(t) * r,
          });
        }
        points.meta = { kind: 'circle', cx, cy, r };
        return points;
      };

      const maskParent = new Layer('smoke-export-mask-parent', 'shape', 'Mask Parent');
      maskParent.paths = [[
        { x: 70, y: 50 },
        { x: 130, y: 50 },
        { x: 130, y: 130 },
        { x: 70, y: 130 },
        { x: 70, y: 50 },
      ]];
      maskParent.mask.enabled = true;
      maskParent.penId = 'p1';
      maskParent.strokeWidth = 0.4;
      maskParent.lineCap = 'round';

      const child = new Layer('smoke-export-mask-child', 'shape', 'Child Circle');
      child.parentId = maskParent.id;
      child.paths = [createCirclePath(100, 90, 48)];
      child.penId = 'p1';
      child.strokeWidth = 0.4;
      child.lineCap = 'round';
      child.optimization = {
        bypassAll: false,
        steps: [{ id: 'linesimplify', enabled: true, bypass: false, tolerance: 0.5, mode: 'polyline' }],
      };

      app.engine.layers = [maskParent, child];
      app.engine.computeAllDisplayGeometry();

      SETTINGS.margin = 10;
      SETTINGS.cropExports = false;
      SETTINGS.truncate = false;
      SETTINGS.removeHiddenGeometry = false;
      SETTINGS.optimizationExport = true;
      SETTINGS.plotterOptimize = 0;
      SETTINGS.pens = [{ id: 'p1', name: 'P1', color: '#111111', width: 0.4 }];

      let capturedBlob = null;
      const originalCreateObjectURL = window.URL.createObjectURL;
      const originalCreateElement = document.createElement.bind(document);

      window.URL.createObjectURL = (blob) => {
        capturedBlob = blob;
        return 'blob:playwright-export-test';
      };
      document.createElement = (tagName, options) => {
        const el = originalCreateElement(tagName, options);
        if (`${tagName}`.toLowerCase() === 'a') el.click = () => {};
        return el;
      };

      try {
        app.ui.exportSVG();
        return capturedBlob ? await capturedBlob.text() : '';
      } finally {
        window.URL.createObjectURL = originalCreateObjectURL;
        document.createElement = originalCreateElement;
      }
    });

    expect(svg).toContain('<clipPath');
    expect(svg).toContain('clip-path="url(#');
    expect(svg).toContain('<circle ');
    expect(svg).toContain('stroke-linecap="round"');
    expect(svg).not.toContain('stroke-linecap="butt"');
    expect(pageErrors).toEqual([]);
  });

  test('a legacy mirror container reparents the current selection and opens modifier controls', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));

    await page.goto('/');
    await addAlgoLayer(page);

    const initialLayers = await page.locator('#layer-list [data-lvl-id]').count();
    await insertLegacyMirror(page);

    await expect(page.locator('#layer-list [data-lvl-id]')).toHaveCount(initialLayers + 1);
    await ensurePaneOpen(page, 'left');
    await expect(page.locator('#left-section-primary-title')).toHaveText('Modifier');
    await expect(page.locator('#left-section-secondary-title')).toHaveText('Modifier Configuration');
    await expect(page.locator('#generator-module')).toHaveValue('mirror');
    await expect(page.locator('#mirror-stack')).toBeVisible();

    const modifierState = await page.evaluate(() => {
      const app = window.app;
      const modifier = app.engine.getActiveLayer();
      const child = app.engine.layers.find((layer) => !layer.isGroup && layer.parentId === modifier.id);
      return {
        modifierIsContainer: modifier?.containerRole === 'modifier',
        childParentMatches: child?.parentId === modifier?.id,
        childPathCount: child?.paths?.length || 0,
        childEffectivePathCount: child?.effectivePaths?.length || 0,
      };
    });

    expect(modifierState.modifierIsContainer).toBe(true);
    expect(modifierState.childParentMatches).toBe(true);
    expect(modifierState.childEffectivePathCount).toBeGreaterThan(modifierState.childPathCount);

    expect(pageErrors).toEqual([]);
  });

  test('selected modifiers add remembered drawable children and preserve children when deleted', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));

    await page.goto('/');
    await addAlgoLayer(page);

    await ensurePaneOpen(page, 'left');
    await page.selectOption('#generator-module', 'rings');
    await insertLegacyMirror(page);

    // The Algorithm Layer row no longer inserts a "preferred" type by itself; choose it from the chooser.
    await addAlgoLayer(page, 'rings');
    await expect(page.locator('#left-section-primary-title')).toHaveText('Algorithm');
    await expect(page.locator('#generator-module')).toHaveValue('rings');

    const addState = await page.evaluate(() => {
      const app = window.app;
      const child = app.engine.getActiveLayer();
      const parent = app.engine.layers.find((layer) => layer.id === child.parentId);
      return {
        childType: child?.type || null,
        parentIsModifier: parent?.containerRole === 'modifier',
      };
    });

    expect(addState.childType).toBe('rings');
    expect(addState.parentIsModifier).toBe(true);

    await page.evaluate(() => {
      const app = window.app;
      const modifier = app.engine.layers.find((layer) => layer.containerRole === 'modifier');
      app.renderer.setSelection([modifier.id], modifier.id);
      app.engine.activeLayerId = modifier.id;
      app.ui.renderLayers();
      app.ui.buildControls();
    });

    await page.keyboard.press('Delete');

    const deleteState = await page.evaluate(() => {
      const app = window.app;
      const modifier = app.engine.layers.find((layer) => layer.containerRole === 'modifier');
      const orphanedChild = app.engine.layers.find((layer) => !layer.isGroup && layer.parentId == null && layer.type === 'rings');
      return {
        modifierExists: Boolean(modifier),
        orphanedChildExists: Boolean(orphanedChild),
      };
    });

    expect(deleteState.modifierExists).toBe(false);
    expect(deleteState.orphanedChildExists).toBe(true);
    expect(pageErrors).toEqual([]);
  });

  test('shape tool shortcuts create ovals and configurable polygons', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name.includes('tablet-touch'), 'Tablet emulation does not reliably synthesize shape-drag mouse input.');
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));

    await page.goto('/');

    const canvas = page.locator('#main-canvas');
    const box = await canvas.boundingBox();
    expect(box).toBeTruthy();

    const initialLayers = await page.locator('#layer-list [data-lvl-id]').count();

    await page.evaluate(() => window.app.ui.setActiveTool('shape-oval'));
    await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.35);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.45, box.y + box.height * 0.52);
    await page.mouse.up();

    await expect(page.locator('#layer-list [data-lvl-id]')).toHaveCount(initialLayers + 1);

    const circleMeta = await page.evaluate(() => {
      const layer = window.app.engine.getActiveLayer();
      return layer?.sourcePaths?.[0]?.meta?.shape || null;
    });
    expect(circleMeta?.type).toBe('oval');
    expect(Math.abs((circleMeta?.rx || 0) - (circleMeta?.ry || 0))).toBeGreaterThan(0.01);

    await page.evaluate(() => window.app.ui.setActiveTool('shape-polygon'));
    await page.mouse.move(box.x + box.width * 0.58, box.y + box.height * 0.42);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.72, box.y + box.height * 0.58);
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowUp');
    await page.mouse.up();

    await expect(page.locator('#layer-list [data-lvl-id]')).toHaveCount(initialLayers + 2);

    const polygonMeta = await page.evaluate(() => {
      const layer = window.app.engine.getActiveLayer();
      return layer?.sourcePaths?.[0]?.meta?.shape || null;
    });
    expect(polygonMeta?.type).toBe('polygon');
    expect(polygonMeta?.sides).toBe(8);

    expect(pageErrors).toEqual([]);
  });

  test('mask-parent drags preview dimmed descendants until mouse release', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name.includes('tablet-touch'), 'Tablet emulation does not reliably synthesize transform drags.');
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));

    await page.goto('/');

    await page.evaluate(() => {
      const app = window.app;
      const { Layer, SETTINGS } = window.Vectura;
      SETTINGS.aboutVisible = false;
      SETTINGS.globalLayerCount = 0;

      const engine = app.engine;
      engine.layers = [];

      const circlePath = [];
      const cx = 120;
      const cy = 110;
      const r = 50;
      for (let i = 0; i <= 96; i += 1) {
        const theta = (i / 96) * Math.PI * 2;
        circlePath.push({
          x: cx + Math.cos(theta) * r,
          y: cy + Math.sin(theta) * r,
        });
      }
      circlePath.meta = {
        kind: 'circle',
        cx,
        cy,
        r,
        shape: {
          type: 'oval',
          cx,
          cy,
          rx: r,
          ry: r,
          cornerRadii: [],
        },
      };

      const maskParent = new Layer('drag-preview-mask-parent', 'shape', 'Preview Mask');
      maskParent.sourcePaths = [circlePath];
      maskParent.mask.enabled = true;

      const child = new Layer('drag-preview-mask-child', 'shape', 'Preview Child');
      child.parentId = maskParent.id;
      child.sourcePaths = [[
        { x: 20, y: 110 },
        { x: 220, y: 110 },
      ]];
      child.penId = null;
      child.strokeWidth = 2.2;

      engine.layers.push(maskParent, child);
      engine.activeLayerId = maskParent.id;
      engine.generate(maskParent.id);
      engine.generate(child.id);
      app.engine.computeAllDisplayGeometry();
      app.renderer.setSelection([maskParent.id], maskParent.id);
      app.ui.renderLayers();
      app.ui.buildControls();
      app.render();
    });

    const dragPoints = await page.evaluate(() => {
      const canvas = document.getElementById('main-canvas');
      const rect = canvas.getBoundingClientRect();
      const renderer = window.app.renderer;
      const start = renderer.worldToScreen(120, 110);
      const end = renderer.worldToScreen(160, 110);
      return {
        start: { x: rect.left + start.x, y: rect.top + start.y },
        end: { x: rect.left + end.x, y: rect.top + end.y },
      };
    });

    const readBrightness = (world) =>
      page.evaluate(({ x, y }) => {
        const canvas = document.getElementById('main-canvas');
        const ctx = canvas.getContext('2d');
        const renderer = window.app.renderer;
        const pt = renderer.worldToScreen(x, y);
        const dpr = window.devicePixelRatio || 1;
        const pixel = ctx.getImageData(Math.round(pt.x * dpr), Math.round(pt.y * dpr), 1, 1).data;
        return (pixel[0] + pixel[1] + pixel[2]) / 3;
      }, world);

    const outsideBefore = await readBrightness({ x: 40, y: 110 });

    await page.mouse.move(dragPoints.start.x, dragPoints.start.y);
    await page.mouse.down();
    await page.mouse.move(dragPoints.end.x, dragPoints.end.y);

    await expect
      .poll(async () => page.evaluate(() => window.app.renderer.maskPreview?.maskLayerId || null))
      .toBe('drag-preview-mask-parent');

    const previewState = await page.evaluate(() => ({
      active: Boolean(window.app.renderer.maskPreview),
      descendants: Array.from(window.app.renderer.maskPreview?.descendantIds || []),
    }));
    const outsideDuring = await readBrightness({ x: 40, y: 110 });
    const insideDuring = await readBrightness({ x: 160, y: 110 });

    expect(previewState.active).toBe(true);
    expect(previewState.descendants).toContain('drag-preview-mask-child');
    expect(outsideDuring).toBeGreaterThan(outsideBefore + 8);
    expect(insideDuring).toBeGreaterThan(outsideDuring);

    await page.mouse.up();

    await expect
      .poll(async () => page.evaluate(() => window.app.renderer.maskPreview === null))
      .toBe(true);

    const outsideAfter = await readBrightness({ x: 40, y: 110 });
    expect(outsideAfter).toBeLessThan(outsideDuring - 8);
    expect(pageErrors).toEqual([]);
  });

  test('shape reticle cursor appears for shape tools but selection restores normal cursor behavior', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name.includes('tablet-touch'), 'Tablet emulation does not reliably synthesize cursor hover states.');
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));

    await page.goto('/');

    for (const tool of ['shape-rect', 'shape-oval', 'shape-polygon']) {
      await page.evaluate((nextTool) => window.app.ui.setActiveTool(nextTool), tool);
      await expect
        .poll(async () => page.locator('#main-canvas').evaluate((canvas) => canvas.dataset.cursorMode || ''))
        .toBe('shape-reticle');
    }

    const canvas = page.locator('#main-canvas');

    await page.evaluate(() => window.app.ui.setActiveTool('shape-rect'));
    // Wait for the tool switch to fully settle (any panel/toolbar layout shifts) before
    // snapshotting canvas coordinates — stale coords from a pre-switch box cause ~47px world drift.
    await expect
      .poll(async () => page.locator('#main-canvas').evaluate((c) => c.dataset.cursorMode || ''))
      .toBe('shape-reticle');
    const box = await canvas.boundingBox();
    expect(box).toBeTruthy();
    const start = { x: box.x + box.width * 0.28, y: box.y + box.height * 0.34 };
    const end = { x: box.x + box.width * 0.38, y: box.y + box.height * 0.47 };
    const worldStart = await page.evaluate(({ x, y }) => {
      const rect = document.getElementById('main-canvas').getBoundingClientRect();
      return window.app.renderer.screenToWorld(x - rect.left, y - rect.top);
    }, start);
    await page.keyboard.down('Alt');
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(end.x, end.y);
    await page.mouse.up();
    await page.keyboard.up('Alt');

    const rectMeta = await page.evaluate(() => window.app.engine.getActiveLayer()?.sourcePaths?.[0]?.meta?.shape || null);
    expect(rectMeta?.type).toBe('rect');
    expect(((rectMeta?.x1 || 0) + (rectMeta?.x2 || 0)) / 2).toBeCloseTo(worldStart.x, 1);
    expect(((rectMeta?.y1 || 0) + (rectMeta?.y2 || 0)) / 2).toBeCloseTo(worldStart.y, 1);

    await page.evaluate(() => window.app.ui.setActiveTool('select'));
    await expect
      .poll(async () => page.locator('#main-canvas').evaluate((canvasEl) => canvasEl.dataset.cursorMode || ''))
      .toBe('select');

    const rotatePoint = await page.evaluate(() => {
      const renderer = window.app.renderer;
      const layer = window.app.engine.getActiveLayer();
      const bounds = renderer.getSelectionBounds([layer]);
      const rotate = renderer.getRotateHandlePoint(bounds);
      const screen = renderer.worldToScreen(rotate.x, rotate.y);
      const rect = document.getElementById('main-canvas').getBoundingClientRect();
      return {
        x: rect.left + screen.x,
        y: rect.top + screen.y,
      };
    });

    await page.mouse.move(rotatePoint.x, rotatePoint.y);
    await expect
      .poll(async () => page.locator('#main-canvas').evaluate((canvasEl) => canvasEl.dataset.cursorMode || ''))
      .toBe('rotate');

    expect(pageErrors).toEqual([]);
  });

  test('selection cursor resets after creating a circle mask parent', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name.includes('tablet-touch'), 'Tablet emulation does not reliably synthesize cursor hover states.');
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));

    await page.goto('/');

    const canvas = page.locator('#main-canvas');
    const box = await canvas.boundingBox();
    expect(box).toBeTruthy();

    const start = { x: box.x + box.width * 0.42, y: box.y + box.height * 0.34 };
    const end = { x: box.x + box.width * 0.56, y: box.y + box.height * 0.50 };

    await page.evaluate(() => window.app.ui.setActiveTool('shape-oval'));
    await expect
      .poll(async () => page.locator('#main-canvas').evaluate((canvasEl) => canvasEl.dataset.cursorMode || ''))
      .toBe('shape-reticle');

    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.keyboard.down('Shift');
    await page.mouse.move(end.x, end.y);
    await page.mouse.up();
    await page.keyboard.up('Shift');

    await page.evaluate(() => {
      const layer = window.app.engine.getActiveLayer();
      layer.mask.enabled = true;
      window.app.ui.renderLayers();
      window.app.render();
    });

    await page.evaluate(() => window.app.ui.setActiveTool('select'));
    await expect
      .poll(async () => page.locator('#main-canvas').evaluate((canvasEl) => canvasEl.dataset.cursorMode || ''))
      .toBe('select');

    await page.mouse.move(start.x, start.y);
    await expect(page.locator('#main-canvas').evaluate((canvasEl) => canvasEl.dataset.cursorMode || '')).resolves.not.toBe('shape-reticle');

    const rotatePoint = await page.evaluate(() => {
      const renderer = window.app.renderer;
      const layer = window.app.engine.getActiveLayer();
      const bounds = renderer.getSelectionBounds([layer]);
      const rotate = renderer.getRotateHandlePoint(bounds);
      const screen = renderer.worldToScreen(rotate.x, rotate.y);
      const rect = document.getElementById('main-canvas').getBoundingClientRect();
      return {
        x: rect.left + screen.x,
        y: rect.top + screen.y,
      };
    });

    await page.mouse.move(rotatePoint.x, rotatePoint.y);
    await expect
      .poll(async () => page.locator('#main-canvas').evaluate((canvasEl) => canvasEl.dataset.cursorMode || ''))
      .toBe('rotate');

    expect(pageErrors).toEqual([]);
  });

  test('circular mask parents clip descendant geometry to the visible silhouette', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));

    await page.goto('/');

    const maskState = await page.evaluate(() => {
      const app = window.app;
      const { Layer, SETTINGS } = window.Vectura;
      SETTINGS.aboutVisible = false;

      const engine = app.engine;
      engine.layers = [];
      SETTINGS.globalLayerCount = 0;

      const circlePath = [];
      const cx = 120;
      const cy = 110;
      const r = 74;
      for (let i = 0; i <= 96; i += 1) {
        const theta = (i / 96) * Math.PI * 2;
        circlePath.push({
          x: cx + Math.cos(theta) * r,
          y: cy + Math.sin(theta) * r,
        });
      }
      circlePath.meta = {
        kind: 'circle',
        cx,
        cy,
        r,
        shape: {
          type: 'oval',
          cx,
          cy,
          rx: r,
          ry: r,
          cornerRadii: [],
        },
      };

      const maskParent = new Layer('mask-parent-oval', 'shape', 'Oval Mask');
      maskParent.params.seed = 0;
      maskParent.params.posX = 0;
      maskParent.params.posY = 0;
      maskParent.params.scaleX = 1;
      maskParent.params.scaleY = 1;
      maskParent.params.rotation = 0;
      maskParent.params.curves = false;
      maskParent.params.smoothing = 0;
      maskParent.params.simplify = 0;
      maskParent.sourcePaths = [circlePath];
      maskParent.mask.enabled = true;

      const child = new Layer('masked-child-wavetable', 'wavetable', 'Wavetable 01');
      child.parentId = maskParent.id;
      child.params.lineStructure = 'horizontal';
      child.params.lines = 44;
      child.params.gap = 3.2;
      child.params.noises = [
        {
          ...(child.params.noises?.[0] || {}),
          enabled: true,
          type: 'simplex',
          amplitude: 12,
          zoom: 0.014,
          freq: 1,
          angle: 0,
          shiftX: 0,
          shiftY: 0,
          seed: 17,
        },
      ];

      engine.layers.push(maskParent, child);
      engine.activeLayerId = child.id;
      engine.generate(maskParent.id);
      engine.generate(child.id);
      engine.computeAllDisplayGeometry();
      app.renderer.setSelection([], null);
      app.ui.renderLayers();
      app.ui.buildControls();
      app.ui.updateFormula();
      app.render();
      app.updateStats();

      const flatten = (paths) =>
        (paths || []).flatMap((path) =>
          Array.isArray(path)
            ? path
                .filter((pt) => pt && Number.isFinite(pt.x) && Number.isFinite(pt.y))
                .map((pt) => ({ x: pt.x, y: pt.y }))
            : []
        );
      const isOutsideCircle = (pt, epsilon = 0.6) => Math.hypot(pt.x - cx, pt.y - cy) > r + epsilon;

      const rawPoints = flatten(child.paths);
      const displayPoints = flatten(child.displayPaths);
      const rawOutsideCount = rawPoints.filter((pt) => isOutsideCircle(pt, 1.2)).length;
      const displayOutsideCount = displayPoints.filter((pt) => isOutsideCircle(pt)).length;
      const parentRow = document.querySelector('[data-layer-id="mask-parent-oval"]');
      const childRow = document.querySelector('[data-layer-id="masked-child-wavetable"]');

      return {
        rawPointCount: rawPoints.length,
        displayPointCount: displayPoints.length,
        rawOutsideCount,
        displayOutsideCount,
        childSegmentCount: child.displayPaths?.length || 0,
        maskEnabled: Boolean(maskParent.mask?.enabled),
        parentStillVisible: Boolean(maskParent.paths?.length),
        childIndented: parentRow && childRow
          ? parseFloat(window.getComputedStyle(childRow).marginLeft || '0') > parseFloat(window.getComputedStyle(parentRow).marginLeft || '0')
          : false,
      };
    });

    expect(maskState.maskEnabled).toBe(true);
    expect(maskState.parentStillVisible).toBe(true);
    expect(maskState.rawPointCount).toBeGreaterThan(0);
    expect(maskState.displayPointCount).toBeGreaterThan(0);
    expect(maskState.rawOutsideCount).toBeGreaterThan(0);
    expect(maskState.displayOutsideCount).toBe(0);
    expect(maskState.childSegmentCount).toBeGreaterThan(0);
    expect(maskState.childIndented).toBe(true);
    expect(pageErrors).toEqual([]);
  });

  test('editing a circle mask parent updates descendant clipping to the edited outline', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));

    await page.goto('/');

    const state = await page.evaluate(() => {
      const app = window.app;
      const { Layer, SETTINGS } = window.Vectura;
      SETTINGS.aboutVisible = false;

      const engine = app.engine;
      engine.layers = [];
      SETTINGS.globalLayerCount = 0;

      const cx = 120;
      const cy = 110;
      const r = 74;
      const circlePath = [];
      for (let i = 0; i <= 96; i += 1) {
        const theta = (i / 96) * Math.PI * 2;
        circlePath.push({
          x: cx + Math.cos(theta) * r,
          y: cy + Math.sin(theta) * r,
        });
      }
      circlePath.meta = {
        kind: 'circle',
        cx,
        cy,
        r,
        shape: {
          type: 'oval',
          cx,
          cy,
          rx: r,
          ry: r,
          cornerRadii: [],
        },
      };

      const maskParent = new Layer('mask-parent-circle-edit', 'shape', 'Circle Mask');
      maskParent.sourcePaths = [circlePath];
      maskParent.mask.enabled = true;
      maskParent.params.smoothing = 0;
      maskParent.params.simplify = 0;

      const child = new Layer('masked-child-line-edit', 'shape', 'Masked Line');
      child.parentId = maskParent.id;
      child.paths = [[
        { x: 20, y: 110 },
        { x: 220, y: 110 },
      ]];

      engine.layers.push(maskParent, child);
      engine.activeLayerId = maskParent.id;
      engine.generate(maskParent.id);
      engine.computeAllDisplayGeometry();
      app.renderer.setSelection([maskParent.id], maskParent.id);
      app.ui.renderLayers();
      app.ui.buildControls();
      app.render();

      const beforeStartX = child.displayPaths?.[0]?.[0]?.x ?? null;
      const selection = app.renderer.setDirectSelection(maskParent, 0);
      const leftmostIndex = selection.anchors.reduce(
        (best, anchor, index, anchors) => (anchor.x < anchors[best].x ? index : best),
        0
      );
      selection.anchors[leftmostIndex].x += 25;
      app.renderer.applyDirectPath();
      app.ui.renderLayers();
      app.render();

      return {
        beforeStartX,
        afterStartX: child.displayPaths?.[0]?.[0]?.x ?? null,
      };
    });

    expect(state.beforeStartX).not.toBeNull();
    expect(state.afterStartX).not.toBeNull();
    expect(state.afterStartX).toBeGreaterThan(state.beforeStartX + 10);
    expect(pageErrors).toEqual([]);
  });

  test('outline-toggle button hides the mask parent artwork while keeping descendant clipping active', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));

    await page.goto('/');

    await page.evaluate(() => {
      const app = window.app;
      const { Layer, SETTINGS } = window.Vectura;
      SETTINGS.aboutVisible = false;

      const engine = app.engine;
      engine.layers = [];
      SETTINGS.globalLayerCount = 0;

      const circlePath = [];
      const cx = 120;
      const cy = 110;
      const r = 74;
      for (let i = 0; i <= 96; i += 1) {
        const theta = (i / 96) * Math.PI * 2;
        circlePath.push({
          x: cx + Math.cos(theta) * r,
          y: cy + Math.sin(theta) * r,
        });
      }
      circlePath.meta = {
        kind: 'circle',
        cx,
        cy,
        r,
        shape: {
          type: 'oval',
          cx,
          cy,
          rx: r,
          ry: r,
          cornerRadii: [],
        },
      };

      const maskParent = new Layer('mask-parent-hidden-ui', 'shape', 'Hidden Mask');
      maskParent.sourcePaths = [circlePath];
      maskParent.mask.enabled = true;

      const child = new Layer('masked-child-hidden-ui', 'wavetable', 'Masked Child');
      child.parentId = maskParent.id;
      child.params.lineStructure = 'horizontal';
      child.params.lines = 44;
      child.params.gap = 3.2;
      child.params.noises = [
        {
          ...(child.params.noises?.[0] || {}),
          enabled: true,
          type: 'simplex',
          amplitude: 12,
          zoom: 0.014,
          freq: 1,
          angle: 0,
          shiftX: 0,
          shiftY: 0,
          seed: 17,
        },
      ];

      engine.layers.push(maskParent, child);
      engine.activeLayerId = child.id;
      engine.generate(maskParent.id);
      engine.generate(child.id);
      engine.computeAllDisplayGeometry();
      app.ui.renderLayers();
      app.ui.buildControls();
      app.ui.updateFormula();
      app.render();
      app.updateStats();
    });

    // Desktop rows keep the inline outline toggle; touch rows (TUX-012) move it into the ⋯ menu.
    const outlineBtn = page.locator('[data-layer-id="mask-parent-hidden-ui"] .mask-outline-btn');
    if (await outlineBtn.count()) {
      // TUX-036: the action strip only takes pointer events once the row is hovered (as for a real mouse).
      await page.locator('[data-layer-id="mask-parent-hidden-ui"]').hover();
      await outlineBtn.click();
    } else {
      await ensurePaneOpen(page, 'right');
      await page.locator('[data-layer-id="mask-parent-hidden-ui"] .lvl-more').click();
      await page.locator('.menu-dropdown.open .menu-entry[data-key="mask-outline"]').click();
    }

    const state = await page.evaluate(() => {
      const app = window.app;
      const parent = app.engine.layers.find((layer) => layer.id === 'mask-parent-hidden-ui');
      const child = app.engine.layers.find((layer) => layer.id === 'masked-child-hidden-ui');
      const cx = 120;
      const cy = 110;
      const r = 74;
      const displayPoints = (child.displayPaths || [])
        .flatMap((path) => (Array.isArray(path) ? path : []))
        .filter((pt) => pt && Number.isFinite(pt.x) && Number.isFinite(pt.y));
      const outsideCount = displayPoints.filter((pt) => Math.hypot(pt.x - cx, pt.y - cy) > r + 0.6).length;
      return {
        hideLayer: Boolean(parent.mask?.hideLayer),
        parentRenderableCount: app.engine.getRenderablePaths(parent).length,
        childOutsideCount: outsideCount,
        // Touch rows have no inline outline button (TUX-012): the mask state is the contract there.
        outlineButtonHidden: (() => {
          const btn = document.querySelector('[data-layer-id="mask-parent-hidden-ui"] .mask-outline-btn');
          return btn ? btn.classList.contains('is-hidden') : Boolean(parent.mask?.hideLayer);
        })(),
      };
    });

    expect(state.hideLayer).toBe(true);
    expect(state.parentRenderableCount).toBe(0);
    expect(state.childOutsideCount).toBe(0);
    expect(state.outlineButtonHidden).toBe(true);
    expect(pageErrors).toEqual([]);
  });

  test('petalis: buildControls preserves left-pane scroll position', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    await page.goto('/');
    await page.waitForFunction(() => window.app && window.app.ui && window.app.engine);

    await page.evaluate(() => {
      window.app.engine.addLayer('petalisDesigner');
      window.app.ui.renderLayers();
      window.app.ui.buildControls();
    });
    await ensurePaneOpen(page, 'left');

    // scrollTop clamps to the scrollable range, so wait until the freshly built pane is tall enough to reach 600.
    await page.waitForFunction(() => {
      const el = document.getElementById('left-panel-content');
      return el && el.scrollHeight - el.clientHeight >= 600;
    });
    // While the pane still opens, content above the fold changes height and the browser moves scrollTop with it.
    await waitLayoutSettled(page);
    await waitGeometryStable(page);
    await page.evaluate(() => {
      document.getElementById('left-panel-content').scrollTop = 600;
    });
    const scrollTop = () => page.evaluate(() => document.getElementById('left-panel-content').scrollTop);
    await expect.poll(scrollTop).toBe(600);

    // Trigger a rebuild — previously this threw a ReferenceError inside
    // ensurePetalisDriftNoises and skipped the scroll-restore step, snapping
    // the pane to scrollTop=0.
    await page.evaluate(() => window.app.ui.buildControls());

    await expect.poll(scrollTop).toBe(600);
    expect(pageErrors).toEqual([]);
  });

  test('algorithm picker menus are wheel-scrollable when the list overflows the viewport', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name.includes('tablet-touch'), 'Long-press / hover menu opening is unreliable under touch emulation.');
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));

    await page.goto('/');

    // ── Add Layer > Algorithm submenu (hover-triggered) ───────────────
    await page.click('#btn-add-layer');
    await page.hover('.lvl-add-has-sub[data-add="algo-parent"]');
    const subMenu = page.locator('#lvl-algo-submenu');
    await expect(subMenu).toBeVisible();

    // The scroll mechanism: overflow-y must be auto/scroll with a bounded max-height
    // (regression guard — previously `overflow: hidden` clipped the overflowing list).
    const subStyle = await subMenu.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { overflowY: cs.overflowY, maxHeight: cs.maxHeight };
    });
    expect(['auto', 'scroll']).toContain(subStyle.overflowY);
    expect(subStyle.maxHeight).not.toBe('none');

    // Force the list to overflow (the desktop viewport is tall enough to fit it
    // naturally), then prove the wheel actually scrolls the content.
    await subMenu.evaluate((el) => { el.style.maxHeight = '120px'; el.scrollTop = 0; });
    expect(await subMenu.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
    await subMenu.hover();
    await page.mouse.wheel(0, 200);
    await expect.poll(async () => subMenu.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);

    await page.keyboard.press('Escape');

    // ── Toolbar > Algorithm Draw picker (long-press-triggered) ────────
    // Use a real mouse press-hold so the pointer is active (the handler calls
    // setPointerCapture, which throws on a synthetic pointerdown with no pointer).
    // Keep the button held down throughout: releasing fires a click that the
    // document capture-listener treats as "outside" and would close the picker.
    const algoDrawBtn = page.locator('.tool-btn[data-tool="algo-draw"]');
    const btnBox = await algoDrawBtn.boundingBox();
    expect(btnBox).toBeTruthy();
    await page.mouse.move(btnBox.x + btnBox.width / 2, btnBox.y + btnBox.height / 2);
    await page.mouse.down();
    const picker = page.locator('#algo-draw-picker');
    await expect(picker).toBeVisible();

    const pickStyle = await picker.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { overflowY: cs.overflowY, maxHeight: cs.maxHeight };
    });
    expect(['auto', 'scroll']).toContain(pickStyle.overflowY);
    expect(pickStyle.maxHeight).not.toBe('none');

    const pickBox = await picker.evaluate((el) => {
      el.style.maxHeight = '120px';
      el.scrollTop = 0;
      const r = el.getBoundingClientRect();
      return { cx: r.left + r.width / 2, cy: r.top + r.height / 2, overflows: el.scrollHeight > el.clientHeight };
    });
    expect(pickBox.overflows).toBe(true);
    await page.mouse.move(pickBox.cx, pickBox.cy);
    await page.mouse.wheel(0, 200);
    await expect.poll(async () => picker.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);

    await page.mouse.up();
    expect(pageErrors).toEqual([]);
  });
});

// ── HUD hint bar & canvas toast (Parity Phase 1, Lane F) ────────
// Screenshot-sanity gate for HUD-1…3: the bottom strip renders per-tool hints
// + tool/zoom/rotation readouts, and UI.toast() shows the transient pill.
test.describe('HUD hint bar & toast', () => {
  test('bottom strip shows hints + readouts, toast pill appears and auto-dismisses', async ({ page }, testInfo) => {
    const fs = require('fs');
    const path = require('path');
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));

    await page.goto('/');

    // HUD-1/HUD-2: strip visible with the select-tool hint and live readouts.
    const bar = page.locator('#hud-bar');
    await expect(bar).toBeVisible();
    await expect(page.locator('#status-bar')).toBeVisible();
    await expect(page.locator('#status-bar .hud-hint-seg').first()).toBeVisible();
    await expect(page.locator('#status-bar')).toContainText('the object to select');
    await expect(page.locator('#hud-tool')).toHaveText('Selection');
    await expect(page.locator('#hud-zoom')).toHaveText(/^\d+%$/);
    await expect(page.locator('#hud-rotation')).toHaveText('0°');

    // Hint switches with the tool (copy from src/config/hints.js).
    await page.evaluate(() => window.app.renderer.setTool('shape-rect'));
    await expect(page.locator('#status-bar')).toContainText('rectangle');
    await expect(page.locator('#hud-tool')).toHaveText('Rectangle');

    const screenshotDir = path.join(__dirname, '../../screenshots');
    fs.mkdirSync(screenshotDir, { recursive: true });
    await bar.screenshot({ path: path.join(screenshotDir, `hud-hint-bar-${testInfo.project.name}.png`) });

    // HUD-3: toast pill top-center of the canvas, then auto-dismissed.
    await page.evaluate(() => window.Vectura.UI.toast('Shape Expanded'));
    const toast = page.locator('#canvas-toast');
    await expect(toast).toBeVisible();
    await expect(toast).toHaveText('Shape Expanded');
    await page.screenshot({ path: path.join(screenshotDir, `hud-toast-${testInfo.project.name}.png`), fullPage: false });
    await expect(toast).toBeHidden({ timeout: 5_000 });

    await page.evaluate(() => window.app.renderer.setTool('select'));
    expect(pageErrors).toEqual([]);
  });

  // Parity Phase 2: the Contextual Task Bar + isolation breadcrumb are
  // wired into index.html for the first time. Smoke the two headline flows in the
  // live shell: (1) select an object → the bar appears; (2) enter group isolation →
  // the breadcrumb becomes visible.
  test('contextual task bar appears on selection and isolation shows the breadcrumb', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));

    await page.goto('/');
    await page.waitForFunction(() => !!window.app && !!window.Vectura?.UI?.ContextBar);

    // The bar module and its sub-modes are loaded and registered.
    const modules = await page.evaluate(() => ({
      ctxBar: !!window.Vectura?.UI?.ContextBar,
      modes: !!window.Vectura?.UI?.ContextBarModes,
      breadcrumb: !!window.Vectura?.UI?.BreadcrumbBar,
    }));
    expect(modules).toEqual({ ctxBar: true, modes: true, breadcrumb: true });

    // (1) Add an object and select it → the bar shows below the selection.
    await addAlgoLayer(page);
    await page.evaluate(() => {
      const id = window.app.engine.getActiveLayer().id;
      window.app.renderer.setTool('select');
      window.app.renderer.setSelection([id], id);
    });
    await expect(page.locator('.ctxbar')).toHaveClass(/is-visible/, { timeout: 5_000 });

    // (2) Build a nested group and isolate it via the renderer (the same API the
    // app's double-click-into-group path calls). The self-mounted breadcrumb reacts
    // to the vectura:isolation-changed event and becomes visible.
    await page.evaluate(() => {
      const { Layer } = window.Vectura;
      const app = window.app;
      const g = new Layer('e2e-grp', 'group', 'E2E Group');
      g.isGroup = true; g.groupType = 'group'; g.type = 'group';
      g.parentId = null; g.visible = true;
      const child = new Layer('e2e-child', 'shape', 'Child');
      child.parentId = 'e2e-grp'; child.visible = true;
      app.engine.layers = [g, child];
      app.renderer.enterGroupEditMode(child); // isolate the group containing `child`
    });
    const breadcrumb = page.locator('.iso-breadcrumb');
    await expect(breadcrumb).toHaveClass(/is-visible/, { timeout: 5_000 });
    await expect(page.locator('.iso-edge-indicator')).toHaveClass(/is-visible/);
    await expect(breadcrumb.locator('.iso-bc-current')).toHaveText('E2E Group');

    // Exiting isolation hides the breadcrumb again (event-driven, no manual sync).
    await page.evaluate(() => window.app.renderer.exitGroupEditMode());
    await expect(breadcrumb).not.toHaveClass(/is-visible/, { timeout: 5_000 });

    expect(pageErrors).toEqual([]);
  });
});

// TUX-019 D6 guard: a mouse keeps 0 slop. A 3 px drag on a selected object moves it 3 px
// and adds exactly one history entry; touch slop (6 px) must not leak into the mouse path.
test.describe('TUX-019 mouse keeps zero drag slop', () => {
  test('3 px mouse drag on a selected object moves it 3 px, one history entry', async ({ page }) => {
    await page.goto('/');
    await page.waitForFunction(() => !!(window.app && window.app.engine && window.app.renderer));
    const setup = await page.evaluate(() => {
      const app = window.app;
      const r = app.renderer;
      const rect = (x0, y0, x1, y1) => [[{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }, { x: x0, y: y0 }]];
      const id = app.engine.addShapeLayer('TUX-019 mouse', rect(73, 40, 143, 110));
      window.Vectura.SETTINGS.snapGuides = false;
      window.Vectura.SETTINGS.showGuides = false;
      app.ui.setActiveTool('select');
      r.setSelection([id], id);
      app.history = [];
      app.pushHistory();
      r.draw();
      const box = r.canvas.getBoundingClientRect();
      return { id, x: box.left + r.offsetX + 108 * r.scale, y: box.top + r.offsetY + 75 * r.scale, scale: r.scale };
    });
    const read = () => page.evaluate((id) => {
      const app = window.app;
      const l = app.engine.layers.find((x) => x.id === id);
      const b = app.renderer.getSelectionBounds([l]);
      return { cx: b.center.x, hist: app.history.length, ox: app.renderer.offsetX };
    }, setup.id);
    const before = await read();
    await page.mouse.move(setup.x, setup.y);
    await page.mouse.down();
    await page.mouse.move(setup.x + 1, setup.y, { steps: 1 });
    await page.mouse.move(setup.x + 3, setup.y, { steps: 2 });
    await page.mouse.up();
    const after = await read();
    expect((after.cx - before.cx) * setup.scale, 'moved screen px').toBeGreaterThan(2.5);
    expect((after.cx - before.cx) * setup.scale, 'moved screen px').toBeLessThan(3.5);
    expect(after.hist - before.hist).toBe(1);
    expect(after.ox).toBeCloseTo(before.ox, 3);
  });
});

// TUX-019 mouse parity: the touch-only thin-object hit radius must not change mouse behaviour.
// Lives in smoke.spec.js because desktop-chromium only matches this file (gestures.spec.js is touch-only).
test.describe('TUX-019 mouse parity (desktop)', () => {
  test('mouse drag from 2 px off a horizontal line keeps strict bounds (0 px hit radius)', async ({ page }) => {
    await page.goto('/');
    await page.waitForFunction(() => !!(window.app && window.app.ui && window.app.engine && window.app.renderer));
    const geo = await page.evaluate(() => {
      const app = window.app;
      const r = app.renderer;
      const id = app.engine.addShapeLayer('TUX-019 line', [[{ x: 120, y: 140 }, { x: 180, y: 140 }]]);
      window.Vectura.SETTINGS.snapGuides = false;
      window.Vectura.SETTINGS.showGuides = false;
      r.setSelection([id], id);
      app.ui.setActiveTool('select');
      const box = document.querySelector('#main-canvas').getBoundingClientRect();
      // Zoom so the edge-midpoint (10 px) and corner (28 px) handle zones leave a free stretch.
      r.scale = Math.max(r.scale, 2.1);
      r.offsetX = box.width / 2 - 150 * r.scale;
      r.offsetY = box.height / 2 - 140 * r.scale;
      app.history = [];
      app.pushHistory();
      r.draw();
      return { id, x: box.left + r.offsetX + 150 * r.scale, y: box.top + r.offsetY + 140 * r.scale, scale: r.scale };
    });
    const read = () => page.evaluate((id) => {
      const app = window.app;
      const b = app.renderer.getSelectionBounds([app.engine.layers.find((l) => l.id === id)]);
      return { cx: b.center.x, cy: b.center.y, hist: app.history.length, handle: app.renderer.activeHandle };
    }, geo.id);
    const before = await read();
    // 14 px along the line from its centre (clear of the midpoint resize handle), 2 px off it.
    const px = geo.x + 14;
    const py = geo.y + 2;
    await page.mouse.move(px, py);
    await page.mouse.down();
    const mid = await read();
    expect(mid.handle, 'press must not grab a selection handle').toBeNull();
    await page.mouse.move(px + 50, py + 25, { steps: 10 });
    await page.mouse.up();
    const after = await read();
    // The strict bounds test fails 2 px off a 0-height line, so the mouse does not move it.
    expect(Math.hypot(after.cx - before.cx, after.cy - before.cy) * geo.scale, 'moved px').toBeLessThan(0.5);
    expect(after.hist - before.hist, 'history entries (no resize, no move)').toBe(0);
    expect(after.handle).toBeNull();
  });
});

// TUX-035 desktop parity (D6): mouse hover still opens the fly-out, mouse click on the
// parent row opens the chooser without adding a layer, and picking from the fly-out closes it (orphan fix).
test.describe('TUX-035 add layer menu (mouse parity)', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.waitForFunction(() => !!(window.app && window.app.ui && window.app.engine));
    await ensurePaneOpen(page, 'right');
  });
  const count = (page) => page.evaluate(() => window.app.engine.layers.length);

  test('G1: hover opens the fly-out', async ({ page }) => {
    await page.click('#btn-add-layer');
    await page.hover('.lvl-add-item[data-add="algo-parent"]');
    await expect(page.locator('#lvl-algo-submenu')).toBeVisible();
  });

  test('G2: click on the parent row opens the chooser and adds no layer by itself', async ({ page }) => {
    const n0 = await count(page);
    await page.click('#btn-add-layer');
    await page.click('.lvl-add-item[data-add="algo-parent"]');
    await expect(page.locator('#lvl-algo-submenu')).toBeVisible();
    await expect(page.locator('#layer-add-menu')).toBeVisible();
    expect(await count(page)).toBe(n0);
  });

  test('G3: picking a fly-out item adds that type and hides the fly-out', async ({ page }) => {
    const n0 = await count(page);
    await page.click('#btn-add-layer');
    await page.hover('.lvl-add-item[data-add="algo-parent"]');
    await page.click('#lvl-algo-submenu [data-algo-type="flowfield"]');
    expect(await count(page)).toBe(n0 + 1);
    expect(await page.evaluate(() => window.app.engine.getActiveLayer().type)).toBe('flowfield');
    await expect(page.locator('#lvl-algo-submenu')).toBeHidden();
  });
});

// TUX-005 desktop parity (D6): the safe-area tokens resolve to 0 on a mouse desktop, so the rewritten
// header/hud rules must reproduce the pre-change boxes. Expected values were captured on the base
// before the change (1600x1000): header 38px / "0px 14px", toolbar "8px", hud "3px 12px".
test.describe('TUX-005 desktop parity', () => {
  test('header, toolbar and hud boxes are unchanged at 1600x1000', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-chromium', 'desktop parity is defined for the desktop-chromium project (1600x1000, mouse)');
    await page.setViewportSize({ width: 1600, height: 1000 });
    await page.goto('/');
    await page.waitForFunction(() => !!(window.app && window.app.ui && window.app.engine));
    const boxes = await page.evaluate(() => {
      const read = (sel) => {
        const el = document.querySelector(sel);
        const cs = getComputedStyle(el);
        return { h: el.getBoundingClientRect().height, padding: `${cs.paddingTop} ${cs.paddingRight} ${cs.paddingBottom} ${cs.paddingLeft}` };
      };
      return { header: read('#app-header'), toolbar: read('#tool-bar'), hud: read('#hud-bar') };
    });
    expect(boxes.header.h).toBe(38);
    expect(boxes.header.padding).toBe('0px 14px 0px 14px');
    expect(boxes.toolbar.padding).toBe('8px 8px 8px 8px');
    expect(boxes.hud.padding).toBe('3px 12px 3px 12px');
  });
});

// TUX-008 desktop parity (D6): a fine pointer keeps today's pane behaviour at every width.
// Deviation from the brief: the TUX-006 classifier labels a fine pointer at 540-900 px "tablet" (it adds
// tablet-layout). The pane controller keys on the pointer too, so a fine pointer must still show open
// overlay panes and no backdrop. The assertion is on the behaviour, not the class.
test.describe('TUX-008 desktop parity', () => {
  test('fine pointer: docked open at 1600x1000, open overlays and no backdrop at 800x900', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-chromium', 'desktop parity is defined for the desktop-chromium project (1600x1000, mouse)');
    const read = () => page.evaluate(() => {
      const one = (id) => {
        const el = document.getElementById(id);
        const r = el.getBoundingClientRect();
        return { w: r.width, pos: getComputedStyle(el).position, collapsed: el.classList.contains('pane-collapsed'), force: el.classList.contains('pane-force-open') };
      };
      const b = document.getElementById('mobile-pane-backdrop');
      const bd = b ? getComputedStyle(b) : null;
      return {
        left: one('left-pane'),
        right: one('right-pane'),
        backdropShown: !!b && b.classList.contains('visible'),
        backdropBlocks: !!bd && bd.display !== 'none' && bd.pointerEvents !== 'none',
        touchUi: document.body.classList.contains('touch-ui'),
        touchWide: document.body.classList.contains('touch-wide-layout'),
      };
    });
    await page.setViewportSize({ width: 1600, height: 1000 });
    await page.goto('/');
    await page.waitForFunction(() => !!(window.app && window.app.ui && window.app.engine));
    let s = await read();
    expect(s.left.collapsed || s.right.collapsed).toBe(false);
    expect(s.left.pos).not.toBe('absolute');
    expect(s.right.pos).not.toBe('absolute');
    expect(s.left.w).toBeGreaterThan(200);
    expect(s.right.w).toBeGreaterThan(200);
    expect(s.backdropBlocks).toBe(false);
    expect(s.touchUi).toBe(false);
    expect(s.touchWide).toBe(false);
    // Evidence screenshot: only when TUX_EVIDENCE_DIR is set, and never able to fail the test (CI has no such path).
    if (process.env.TUX_EVIDENCE_DIR) {
      try {
        await require('fs').promises.mkdir(process.env.TUX_EVIDENCE_DIR, { recursive: true });
        await page.screenshot({ path: require('path').join(process.env.TUX_EVIDENCE_DIR, 'desktop-1600x1000.png') });
      } catch (e) { /* evidence only */ }
    }
    await page.setViewportSize({ width: 800, height: 900 });
    await page.waitForTimeout(500);
    s = await read();
    expect(s.left.collapsed || s.right.collapsed, 'both panes open at 800x900').toBe(false);
    expect(s.left.pos).toBe('absolute');
    expect(s.right.pos).toBe('absolute');
    expect(s.left.force || s.right.force).toBe(false);
    expect(s.backdropShown).toBe(false);
    expect(s.backdropBlocks).toBe(false);
    expect(s.touchUi).toBe(false);
  });
});

// TUX-008 fix round: Reset View must go through the pane controller. Before the fix it stripped the
// classes only, so paneState.isOpen('left') stayed false and the next resize re-collapsed the pane.
test.describe('TUX-008 desktop Reset View keeps controller and DOM in sync', () => {
  test('collapse left, Reset View, resize: left stays open; one toggle click collapses it', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-chromium', 'desktop fine-pointer project only');
    const left = () => page.evaluate(() => ({
      w: Math.round(document.getElementById('left-pane').getBoundingClientRect().width),
      open: window.Vectura.UI.Workspace.paneState.isOpen('left'),
    }));
    await page.setViewportSize({ width: 1600, height: 1000 });
    await page.goto('/');
    await page.waitForFunction(() => !!(window.app && window.app.ui && window.app.engine));
    await page.locator('#btn-pane-toggle-left').click();
    await page.waitForTimeout(400);
    let s = await left();
    expect(s.open, 'collapsed: controller closed').toBe(false);
    expect(s.w, 'collapsed width').toBeLessThan(100);
    await page.locator('#btn-menu-view').click();
    await page.locator('#btn-reset-view').click();
    await page.waitForTimeout(400);
    s = await left();
    expect(s.open, 'Reset View: controller open').toBe(true);
    expect(s.w, 'Reset View: pane expanded').toBeGreaterThan(200);
    await page.setViewportSize({ width: 1500, height: 1000 });
    await page.waitForTimeout(500);
    s = await left();
    expect(s.open, 'after resize: controller still open').toBe(true);
    expect(s.w, 'after resize: pane still expanded').toBeGreaterThan(200);
    await page.locator('#btn-pane-toggle-left').click();
    await page.waitForTimeout(400);
    s = await left();
    expect(s.open, 'one toggle collapses').toBe(false);
    expect(s.w, 'one toggle collapses (width)').toBeLessThan(100);
  });
});

// TUX-008 fix round 2: in the fine-pointer overlay band (540-900 px) Reset View shows one pane. It
// must not persist a right-pane collapse into the shared desktop key.
test.describe('TUX-008 overlay-band Reset View does not persist a collapse', () => {
  test('800x900 Reset View then 1600x1000: both panes docked open', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-chromium', 'desktop fine-pointer project only');
    const state = () => page.evaluate(() => ({
      l: window.Vectura.UI.Workspace.paneState.isOpen('left'),
      r: window.Vectura.UI.Workspace.paneState.isOpen('right'),
      lw: Math.round(document.getElementById('left-pane').getBoundingClientRect().width),
      rw: Math.round(document.getElementById('right-pane').getBoundingClientRect().width),
      saved: [window.Vectura.SETTINGS.leftPaneCollapsed, window.Vectura.SETTINGS.rightPaneCollapsed],
    }));
    await page.setViewportSize({ width: 800, height: 900 });
    await page.goto('/');
    await page.waitForFunction(() => !!(window.app && window.app.ui && window.app.engine));
    await page.locator('#btn-menu-view').click();
    await page.locator('#btn-reset-view').click();
    await page.waitForTimeout(400);
    await page.setViewportSize({ width: 1600, height: 1000 });
    await page.waitForTimeout(600);
    const s = await state();
    expect(s.saved, 'no right-pane collapse persisted').toEqual([false, false]);
    expect(s.l && s.r, 'both panes open at 1600').toBe(true);
    expect(s.lw).toBeGreaterThan(250);
    expect(s.rw).toBeGreaterThan(250);
  });
});
