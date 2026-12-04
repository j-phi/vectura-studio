/** w4-output-b: per-pen draw and travel speed (share of the maximum feed). */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { JSDOM } = require('jsdom');
const PSd = require('../../../src/core/plotter/pen-speed.js');
const J = require('../../../src/core/plotter/plot-job.js');
const E = require('../../../src/core/plot-estimate.js');
const GE = require('../../../src/core/plotter/gcode-export.js');
const M = require('../../../src/config/output-machines.js');
const fx = require('./output-fixtures.js');
const { PLOTTER_PROFILES } = require('../../../src/config/plotters.js');

const a3 = PLOTTER_PROFILES.find((p) => p.id === 'uunatek-3-a3');
const pt = (x, y) => ({ x, y });
const RAW = { optimize: { enabled: false } };
const DOC = { width: 200, height: 100 };
const line = [[pt(10, 20), pt(110, 20)]];
const grp = (pen) => ({ penId: pen.id, pen, polylines: line });
const build = (pen, settings = RAW) => J.buildJob([grp(pen)], { settings, profile: a3, docSize: DOC });
const MAX = 11000;
const CAP = require('../../../src/core/plotter/plot-safety.js').feedCapInfo(require('../../../src/core/plotter/plot-safety.js').normalizeProfile(a3), null).cap;

describe('PenSpeed data functions', () => {
  test('sanitizePct keeps 1..100 and drops junk', () => {
    expect(PSd.sanitizePct(50)).toBe(50);
    expect(PSd.sanitizePct('25')).toBe(25);
    expect(PSd.sanitizePct(0)).toBe(1);
    expect(PSd.sanitizePct(250)).toBe(100);
    expect(PSd.sanitizePct(null)).toBeNull();
    expect(PSd.sanitizePct('x')).toBeNull();
    expect(PSd.sanitizePct(undefined)).toBeNull();
  });

  test('feeds are a share of the maximum; mm/s is feed / 60', () => {
    expect(PSd.feedFromPct(50, MAX)).toBe(5500);
    expect(PSd.mmPerSec(6000)).toBe(100);
    const r = PSd.resolveFeeds({ id: 'a', drawSpeedPct: 40, travelSpeedPct: 80 }, { maxFeed: MAX, drawFeed: 3000, travelFeed: 9000 });
    expect(r.drawFeed).toBe(4400);
    expect(r.travelFeed).toBe(8800);
    expect(r.drawMmS).toBeCloseTo(4400 / 60, 6);
    expect(r.custom).toBe(true);
  });

  test('a pen with no speeds uses today\'s global feeds', () => {
    const r = PSd.resolveFeeds({ id: 'a' }, { maxFeed: MAX, drawFeed: 3000, travelFeed: 9000 });
    expect(r).toMatchObject({ drawFeed: 3000, travelFeed: 9000, custom: false });
    expect(PSd.overrides({ id: 'a' }, MAX)).toEqual({});
  });

  test('overrides() is the small hook a controller can call per pen', () => {
    expect(PSd.overrides({ drawSpeedPct: 50 }, MAX)).toEqual({ drawFeed: 5500 });
    expect(PSd.overrides({ travelSpeedPct: 100 }, MAX)).toEqual({ travelFeed: 11000 });
  });

  test('applyToAll copies one pen\'s speeds to every pen', () => {
    const pens = [{ id: 'a', drawSpeedPct: 30 }, { id: 'b' }, { id: 'c', travelSpeedPct: 10 }];
    PSd.applyToAll(pens, { drawSpeedPct: 60, travelSpeedPct: 90 });
    pens.forEach((p) => expect(p).toMatchObject({ drawSpeedPct: 60, travelSpeedPct: 90 }));
    PSd.clear(pens[0]);
    expect(pens[0].drawSpeedPct).toBeUndefined();
  });
});

describe('PlotJob uses per-pen speeds', () => {
  test('no pen speeds: job feeds equal the profile feeds (old documents unchanged)', () => {
    const job = build({ id: 'p1', name: 'P', color: '#000' });
    expect(job.pens[0].settings.drawFeed).toBe(a3.motion.drawFeed);
    expect(job.pens[0].settings.travelFeed).toBe(a3.motion.travelFeed);
  });

  test('pen speeds set the job feeds as a share of the machine cap', () => {
    const job = build({ id: 'p1', name: 'P', color: '#000', drawSpeedPct: 50, travelSpeedPct: 100 });
    expect(job.pens[0].settings.drawFeed).toBe(Math.round(CAP / 2));
    expect(job.pens[0].settings.travelFeed).toBe(CAP);
  });

  test('an explicit Send to Plotter pen feed still wins', () => {
    const job = build({ id: 'p1', name: 'P', color: '#000', drawSpeedPct: 50 }, { ...RAW, pens: { p1: { drawFeed: 1234 } } });
    expect(job.pens[0].settings.drawFeed).toBe(1234);
  });

  test('a slower pen makes the time estimate longer', () => {
    const fast = E.estimateJob(build({ id: 'p1', name: 'P', color: '#000', drawSpeedPct: 100 }), a3).seconds;
    const slow = E.estimateJob(build({ id: 'p1', name: 'P', color: '#000', drawSpeedPct: 10 }), a3).seconds;
    expect(slow).toBeGreaterThan(fast * 2);
  });
});

describe('Device Output G-code uses per-pen speeds', () => {
  const model = M.modelOf('grbl-a3');
  const withSpeeds = () => {
    const i = fx.input();
    i.groups[1].pen = { ...i.groups[1].pen, drawSpeedPct: 20, travelSpeedPct: 50 };
    return i;
  };
  test('off by default: identical output when no pen has speeds', () => {
    const a = GE.build(fx.input(), {}, model);
    const b = GE.build(fx.input(), {}, model);
    expect(b.files).toEqual(a.files);
  });
  test('a pen with speeds gets its own F words; other pens keep the global feeds', () => {
    const base = GE.build(fx.input(), {}, model);
    const r = GE.build(withSpeeds(), {}, model);
    const cap = r.options.limits.maxFeedXY || r.options.drawFeed;
    const text = r.files[0].text;
    const second = text.split('--- Pen 2')[1];
    expect(second).toContain(`F${PSd.feedFromPct(20, cap)}`);
    expect(text.split('--- Pen 2')[0]).toBe(base.files[0].text.split('--- Pen 2')[0]);
    expect(r.stats.seconds).not.toBe(base.stats.seconds);
  });
});

describe('Pen records keep their speeds through the validator', () => {
  const load = () => {
    const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>', { runScripts: 'outside-only' });
    const ctx = dom.getInternalVMContext();
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../../../src/core/pen-validate.js'), 'utf8'), ctx);
    return dom;
  };
  test('valid speeds survive; junk is dropped; a plain pen keeps exactly its old keys', () => {
    const dom = load();
    const { validatePens } = dom.window.Vectura.PenValidate;
    const out = validatePens([
      { id: 'a', name: 'A', color: '#111111', width: 0.3, drawSpeedPct: 40, travelSpeedPct: 75 },
      { id: 'b', name: 'B', color: '#222222', width: 0.3, drawSpeedPct: 'fast', travelSpeedPct: 999 },
      { id: 'c', name: 'C', color: '#333333', width: 0.3 },
    ]);
    expect(out[0]).toMatchObject({ drawSpeedPct: 40, travelSpeedPct: 75 });
    expect(out[1].drawSpeedPct).toBeUndefined();
    expect(out[1].travelSpeedPct).toBe(100);
    expect(Object.keys(out[2]).sort()).toEqual(['color', 'id', 'name', 'width']);
    dom.window.close();
  });
});
