/*
 * control-consistency guard (registry level). Every angle or rotation parameter in CONTROL_DEFS (and in the
 * Marbling gesture field specs) must resolve to the shared DialSlider, and every degree value must use the one
 * degree unit ('°'). A parameter that looks like an angle but is not one (a count of turns, a Hz rate, a
 * select) is listed with a reason in tests/fixtures/control-consistency-exemptions.json.
 *
 * The rendered-panel half of this guard is tests/integration/control-consistency-panels.test.js.
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const EXEMPT = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/fixtures/control-consistency-exemptions.json'), 'utf8'));

// Words that mark a parameter as an angle or rotation. Broad on purpose: the exemption list carries the misses.
const ANGLE_WORDS = /angle|rotat|direction|heading|tilt|twist|spin|bearing|orient|azimuth|phase|sweep|\brot[xyz]\b|turn/i;
const DEGREE_UNITS = new Set(['°', 'deg', 'degrees', 'rad']);

const exemptKey = (map, algo, id) => (map[`${algo}.${id}`] ? `${algo}.${id}` : (map[`*.${id}`] ? `*.${id}` : null));

export const isAngleLike = (def) => {
  if (!def || !def.id) return false;
  if (def.type === 'angle') return true;
  if (DEGREE_UNITS.has(def.displayUnit)) return true;
  const label = typeof def.label === 'string' ? def.label : '';
  return ANGLE_WORDS.test(def.id) || ANGLE_WORDS.test(label);
};

describe('control consistency: registry', () => {
  let dom; let V;

  beforeAll(() => {
    dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', { url: 'http://localhost/', runScripts: 'outside-only' });
    const ctx = dom.getInternalVMContext();
    ['src/config/defaults.js', 'src/config/gen-c.js', 'src/ui/ui-fill-panel.js', 'src/ui/controls-registry.js', 'src/ui/components/dial-slider.js']
      .forEach((rel) => vm.runInContext(fs.readFileSync(path.join(ROOT, rel), 'utf8'), ctx, { filename: rel }));
    V = dom.window.Vectura;
  });
  afterAll(() => dom?.window?.close?.());

  const angleDefs = () => {
    const out = [];
    for (const [algo, defs] of Object.entries(V.UI.CONTROL_DEFS)) {
      (defs || []).forEach((def) => {
        if (!isAngleLike(def)) return;
        if (exemptKey(EXEMPT.notAngles, algo, def.id)) return;
        out.push({ algo, def });
      });
    }
    return out;
  };

  it('finds the angle parameters it guards', () => {
    const ids = angleDefs().map(({ algo, def }) => `${algo}.${def.id}`);
    expect(ids.length).toBeGreaterThan(80);
    expect(ids).toContain('marbling.artRotation');
    expect(ids).toContain('lsystem.rotation');
  });

  it('UI.DialSlider.modeForDef is the one shared dial rule', () => {
    expect(typeof V.UI.DialSlider.modeForDef).toBe('function');
    const m = V.UI.DialSlider.modeForDef;
    expect(m({ type: 'angle', min: -180, max: 180 })).toBe('compass');
    expect(m({ type: 'range', min: 0, max: 360, displayUnit: '°' })).toBe('compass');
    expect(m({ type: 'range', min: -90, max: 90, displayUnit: '°' })).toBe('range');
    // A multi-turn amount (+-720) is a compass dial that keeps whole turns.
    expect(m({ type: 'range', min: -720, max: 720, displayUnit: '°' })).toBe('compass');
    expect(m({ type: 'range', min: 0, max: 10 })).toBeNull();
    expect(m({ type: 'angle', min: 0, max: 360, noDial: true })).toBeNull();
  });

  it('every degree value uses the one degree unit (°), never "deg" or "rad"', () => {
    const bad = [];
    for (const [algo, defs] of Object.entries(V.UI.CONTROL_DEFS)) {
      (defs || []).forEach((def) => {
        if (def && def.id && def.displayUnit && DEGREE_UNITS.has(def.displayUnit) && def.displayUnit !== '°') {
          bad.push(`${algo}.${def.id} (${def.displayUnit})`);
        }
      });
    }
    expect(bad).toEqual([]);
  });

  it('every angle or rotation parameter renders with the shared dial', () => {
    const bad = [];
    angleDefs().forEach(({ algo, def }) => {
      if (exemptKey(EXEMPT.deferredDials, algo, def.id)) return;
      if (def.type === 'select' || def.type === 'lightPad') { bad.push(`${algo}.${def.id}: ${def.type} (exempt it with a reason if it is not an angle)`); return; }
      const cfg = { min: def.displayMin ?? def.min, max: def.displayMax ?? def.max };
      if (!V.UI.DialSlider.modeForDef(def, cfg)) bad.push(`${algo}.${def.id}: ${def.type} ${def.min}..${def.max} ${def.displayUnit || '(no unit)'}`);
    });
    expect(bad).toEqual([]);
  });

  it('every exemption still names a real parameter (no stale entries)', () => {
    const all = new Set();
    const ids = new Set();
    for (const [algo, defs] of Object.entries(V.UI.CONTROL_DEFS)) (defs || []).forEach((d) => { if (d && d.id) { all.add(`${algo}.${d.id}`); ids.add(d.id); } });
    const stale = [...Object.keys(EXEMPT.notAngles), ...Object.keys(EXEMPT.deferredDials)]
      .filter((k) => (k.startsWith('*.') ? !ids.has(k.slice(2)) : !all.has(k)));
    expect(stale).toEqual([]);
    Object.values(EXEMPT.notAngles).concat(Object.values(EXEMPT.deferredDials)).forEach((reason) => expect(String(reason).length).toBeGreaterThan(10));
  });

  it('Marbling gesture angle fields are degree fields that resolve to the dial', () => {
    const cfg = V.GEN_C_CONFIG.marbling;
    const angleFields = [];
    Object.entries(cfg.gestures).forEach(([type, spec]) => spec.fields.forEach((f) => {
      if (f.key === 'angle' || ANGLE_WORDS.test(f.label)) angleFields.push({ type, f });
    }));
    expect(angleFields.map(({ type }) => type).sort()).toEqual(['comb', 'rake', 'swirl']);
    angleFields.forEach(({ type, f }) => {
      expect(f.unit, `${type}.${f.key}`).toBe('°');
      expect(V.UI.DialSlider.modeForDef({ type: 'range', min: f.min, max: f.max, displayUnit: f.unit }), `${type}.${f.key}`).toBe('compass');
    });
  });
});
