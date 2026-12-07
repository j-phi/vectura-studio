/*
 * Send to Plotter reads the active profile on every status/progress tick (renderHeader, machine tools, readout).
 * Store.baseProfile(id) must therefore copy only the profile it returns, never the whole built-in library.
 * Cloning all profiles per read made a plot with a few thousand moves spend ~30 % of its time in clone().
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

describe('send-to-plotter Store.baseProfile cost', () => {
  let dom; let STP;
  beforeAll(() => {
    dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true, runScripts: 'outside-only' });
    const context = dom.getInternalVMContext();
    for (const rel of ['src/config/plotters.js', 'src/core/plotter/plot-safety.js', 'src/ui/modals/send-to-plotter.js']) {
      vm.runInContext(fs.readFileSync(path.join(ROOT, rel), 'utf8'), context, { filename: rel });
    }
    STP = dom.window.Vectura.UI.Modals.SendToPlotter;
  });
  afterAll(() => dom?.window?.close?.());

  it('copies only the requested built-in profile', () => {
    const V = dom.window.Vectura;
    const real = V.PLOTTER_PROFILES;
    expect(real.length).toBeGreaterThan(2);
    const enumerated = new Set();
    V.PLOTTER_PROFILES = real.map((p) => new Proxy(p, {
      ownKeys(t) { enumerated.add(t.id); return Reflect.ownKeys(t); },
    }));
    try {
      const target = real[real.length - 1].id;
      const got = STP.Store.baseProfile(target);
      expect(got.id).toBe(target);
      expect([...enumerated]).toEqual([target]);
    } finally { V.PLOTTER_PROFILES = real; }
  });
});
