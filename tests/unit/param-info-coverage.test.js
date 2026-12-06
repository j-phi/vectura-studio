/**
 * Parameter-info coverage gate (w5 param tooltips).
 *
 *  - every user-facing param resolves to a copy entry with title, description and a boolean `illustrate`
 *  - every `illustrate: true` entry renders two non-empty, DIFFERENT SVGs through the real preview path
 *
 * Enumeration lives in scripts/param-info-coverage.js (`npm run param-info:coverage -- --algo <type>`).
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');
const { computeCoverage, FULL_STACK } = require('../../scripts/param-info-coverage');

// Every user-facing algorithm param must have info copy with an explicit illustrate flag.
const REQUIRED_COVERAGE = 1;

describe('param-info coverage', () => {
  let runtime;
  let window;
  let cov;

  beforeAll(async () => {
    runtime = await loadVecturaRuntime(FULL_STACK);
    window = runtime.window;
    window.app = new window.Vectura.App();
    cov = computeCoverage(window);
  }, 60000);
  afterAll(() => { runtime?.cleanup?.(); runtime = null; });

  test('every parameter has an entry with title, description and boolean illustrate', () => {
    const fraction = cov.covered / cov.total;
    const missing = Object.entries(cov.groups).flatMap(([g, v]) => v.missing.map((k) => `${g}: ${k}`));
    expect(cov.total).toBeGreaterThan(1000);
    expect(fraction, `uncovered (first 20 of ${missing.length}): ${missing.slice(0, 20).join(', ')}`).toBeGreaterThanOrEqual(REQUIRED_COVERAGE);
  });

  test('falloff block controls are enumerated (they have no control def of their own)', () => {
    ['edgeFade', 'edgeFadeThreshold', 'edgeFadeFeather', 'edgeFadeMode', 'verticalFade', 'verticalFadeThreshold', 'verticalFadeFeather', 'verticalFadeMode']
      .forEach((k) => expect(cov.params.has(`wavetable.${k}`), k).toBe(true));
  });

  test('every illustrate:true entry renders two non-empty, different SVGs', () => {
    const INFO = window.Vectura.UI.Modals.InfoModals.INFO;
    const { buildPreviewData } = window.Vectura.UI.previewApi;
    const keys = Object.keys(INFO).filter((k) => INFO[k].illustrate === true);
    expect(keys.length).toBeGreaterThan(0);
    const failures = [];
    keys.forEach((key) => {
      let items = null;
      try { items = buildPreviewData(key, window.app.ui); } catch (err) { failures.push(`${key}: threw ${err.message}`); return; }
      if (!items || items.length < 2) { failures.push(`${key}: fewer than two variants`); return; }
      const geom = items.map((i) => (i.svg.match(/<(path|circle|ellipse)\b/g) || []).length);
      if (geom.some((n) => n === 0)) failures.push(`${key}: an SVG has no geometry`);
      else if (new Set(items.map((i) => i.svg)).size < items.length) failures.push(`${key}: variants render identically`);
    });
    expect(failures).toEqual([]);
  });
});
