/**
 * Deep-audit F9 / F10 / F11 / F25: controls show only when they change the output,
 * and the Randomize limits (randomMax / randomExclude) exist where the audit found
 * blank or runaway results (F4 / F7 / F15 / F16).
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

describe('deep-audit control gating and Randomize limits', () => {
  let dom;
  let DEFS;
  const def = (algo, id) => {
    const hit = DEFS[algo].find((d) => d.id === id);
    expect(hit, `${algo}.${id} exists`).toBeTruthy();
    return hit;
  };

  beforeAll(() => {
    dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', runScripts: 'outside-only' });
    const ctx = dom.getInternalVMContext();
    for (const rel of ['src/config/defaults.js', 'src/ui/ui-fill-panel.js', 'src/ui/controls-registry.js']) {
      vm.runInContext(fs.readFileSync(path.join(ROOT, rel), 'utf8'), ctx, { filename: rel });
    }
    DEFS = dom.window.Vectura.UI.CONTROL_DEFS;
  });
  afterAll(() => dom?.window?.close?.());

  it('F9 spirograph: shape-specific controls only show for the shapes that use them', () => {
    expect(def('spirograph', 'mainCornerRadius').showIf({ mainShape: 'roundedRectangle' })).toBe(true);
    ['polygon', 'rectangle', 'oval', 'pill', 'star'].forEach((mainShape) => {
      expect(def('spirograph', 'mainCornerRadius').showIf({ mainShape })).toBe(false);
    });
    ['rectangle', 'roundedRectangle', 'pill', 'oval'].forEach((mainShape) => {
      expect(def('spirograph', 'mainPoints').showIf({ mainShape })).toBe(false);
    });
    expect(def('spirograph', 'mainPoints').showIf({ mainShape: 'star' })).toBe(true);
    expect(def('spirograph', 'mainPoints').showIf({})).toBe(true); // engine default shape is polygon
    ['gearAspectX', 'gearAspectY'].forEach((id) => {
      expect(def('spirograph', id).showIf({ gearShape: 'circle' })).toBe(false);
      expect(def('spirograph', id).showIf({ gearShape: 'oval' })).toBe(true);
      expect(def('spirograph', id).showIf({ gearShape: 'polygon' })).toBe(true);
    });
    expect(def('spirograph', 'gearPoints').showIf({ gearShape: 'polygon' })).toBe(true);
    expect(def('spirograph', 'gearPoints').showIf({ gearShape: 'oval' })).toBe(false);
    // Gear Corner: polygon gear only (fixC implements it in gearRadiusAt or removes the control).
    expect(def('spirograph', 'gearCornerRadius').showIf({ gearShape: 'polygon' })).toBe(true);
    expect(def('spirograph', 'gearCornerRadius').showIf({ gearShape: 'circle' })).toBe(false);
  });

  it('F10 attractor: Sigma/Rho/Beta are Lorenz-only and both other systems have labelled options', () => {
    ['sigma', 'rho', 'beta'].forEach((id) => {
      expect(def('attractor', id).showIf({ type: 'lorenz' })).toBe(true);
      expect(def('attractor', id).showIf({ type: 'aizawa' })).toBe(false);
      expect(def('attractor', id).showIf({ type: 'dadras' })).toBe(false);
    });
    const options = def('attractor', 'type').options;
    expect(options.map((o) => o.value)).toEqual(['lorenz', 'aizawa', 'dadras']);
    expect(options.find((o) => o.value === 'dadras').label).toMatch(/Dadras/);
  });

  it('F11 petalisDesigner: Ring Offset and Ring Spacing are reachable without a ringMode param', () => {
    ['ringOffset', 'ringSplit'].forEach((id) => {
      const d = def('petalisDesigner', id);
      expect(d.showIf, `${id} has no ringMode gate in the designer`).toBeUndefined();
    });
    // The plain Petalis panel keeps its dual-ring gate.
    expect(def('petalis', 'ringOffset').showIf({ ringMode: 'single' })).toBe(false);
    expect(def('petalis', 'ringOffset').showIf({ ringMode: 'dual' })).toBe(true);
  });

  it('F25: inert interplay controls wait for the control that activates them', () => {
    expect(def('rainfall', 'windAngle').showIf({ windStrength: 0 })).toBe(false);
    expect(def('rainfall', 'windAngle').showIf({ windStrength: 0.4 })).toBe(true);
    expect(def('rainfall', 'thickeningMode').showIf({ widthMultiplier: 1 })).toBe(false);
    expect(def('rainfall', 'thickeningMode').showIf({ widthMultiplier: 2 })).toBe(true);
    // Droplet Size still shapes the thickened rain spacing, so it stays while Rain Width > 1.
    expect(def('rainfall', 'dropSize').showIf({ dropShape: 'none', widthMultiplier: 1 })).toBe(false);
    expect(def('rainfall', 'dropSize').showIf({ dropShape: 'none', widthMultiplier: 3 })).toBe(true);
    expect(def('rainfall', 'dropSize').showIf({ dropShape: 'circle', widthMultiplier: 1 })).toBe(true);
    ['harmonograph', 'pendula'].forEach((algo) => {
      expect(def(algo, 'thickeningMode').showIf({ widthMultiplier: 1 })).toBe(false);
      expect(def(algo, 'thickeningMode').showIf({ widthMultiplier: 2 })).toBe(true);
    });
    expect(def('spiral', 'pulseFreq').showIf({ pulseAmp: 0 })).toBe(false);
    expect(def('spiral', 'pulseFreq').showIf({ pulseAmp: 0.1 })).toBe(true);
    expect(def('shapePack', 'rotationStep').showIf({ shape: 'circle' })).toBe(false);
    expect(def('shapePack', 'rotationStep').showIf({ shape: 'polygon' })).toBe(true);
    ['perspective', 'perspectiveX', 'perspectiveY'].forEach((id) => {
      expect(def('shapePack', id).showIf({ perspectiveType: 'none' })).toBe(false);
      expect(def('shapePack', id).showIf({ perspectiveType: 'radial' })).toBe(true);
    });
    // Map Type stays visible: it is set before an image raster is loaded, so hiding it would
    // hide the control the user needs first.
    expect(def('rasterPlane', 'mapType').showIf).toBeUndefined();
  });

  it('F4/F7/F15/F16: Randomize limits sit below the slider range where it blanks or freezes', () => {
    const capped = (algo, id, max) => {
      const d = def(algo, id);
      expect(d.randomMax, `${algo}.${id} randomMax`).toBeLessThanOrEqual(max);
      expect(d.randomMax).toBeLessThan(d.max);
    };
    capped('flowfield', 'minSteps', 30);
    capped('flowfield', 'minLength', 40);
    capped('harmonograph', 'widthMultiplier', 3);
    capped('pendula', 'widthMultiplier', 3);
    capped('rasterPlane', 'sampleDetail', 90);
    capped('rasterPlane', 'amplitude', 60);
    expect(def('topo', 'thresholdOffset').randomMax).toBeLessThanOrEqual(0.5);
    expect(def('topo', 'thresholdOffset').randomMin).toBeGreaterThanOrEqual(-0.5);
    expect(def('polyhedron', 'solidType').randomExclude).toContain('importedMesh');
    expect(def('topoform', 'sourceMode').randomExclude).toContain('stlMesh');
    ['halftone', 'imageWeave'].forEach((algo) => {
      const b = def(algo, 'brightness');
      expect(b.randomMin).toBeGreaterThanOrEqual(-40);
      expect(b.randomMax).toBeLessThanOrEqual(40);
    });
  });
});
