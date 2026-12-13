// Isometric Voxel Field canvas dials: pointer to bearing maths, snapping, quarter turns.
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

describe('IsoVoxelOverlays maths', () => {
  let rt;
  let IV;
  beforeAll(async () => {
    rt = await loadVecturaRuntime();
    IV = rt.window.Vectura.IsoVoxelOverlays;
  });
  afterAll(() => rt.cleanup());
  const C = { x: 100, y: 100 };

  test('module loads and wraps the effect overlay API once', () => {
    expect(IV).toBeTruthy();
    const eo = rt.window.Vectura.EffectOverlays;
    expect(eo._ivWrapped).toBe(true);
    IV.install();
    expect(eo._ivWrapped).toBe(true);
  });

  test('bearing: 0 is up, 90 is right, 180 is down, 270 is left (screen axes, y down)', () => {
    expect(IV.bearingFromPoint(C, { x: 100, y: 50 })).toBeCloseTo(0, 6);
    expect(IV.bearingFromPoint(C, { x: 150, y: 100 })).toBeCloseTo(90, 6);
    expect(IV.bearingFromPoint(C, { x: 100, y: 150 })).toBeCloseTo(180, 6);
    expect(IV.bearingFromPoint(C, { x: 50, y: 100 })).toBeCloseTo(270, 6);
    expect(IV.bearingFromPoint(C, { x: 150, y: 50 })).toBeCloseTo(45, 6);
  });

  test('pointAtBearing is the inverse of bearingFromPoint', () => {
    [0, 5, 37, 90, 181, 270, 359].forEach((deg) => {
      expect(IV.bearingFromPoint(C, IV.pointAtBearing(C, 30, deg))).toBeCloseTo(deg, 6);
    });
  });

  test('snap: 5 degree steps, 1 degree when free, wraps at 360', () => {
    expect(IV.snapBearing(92.4, false)).toBe(90);
    expect(IV.snapBearing(92.6, false)).toBe(95);
    expect(IV.snapBearing(92.6, true)).toBe(93);
    expect(IV.snapBearing(359.9, false)).toBe(0);
    expect(IV.snapBearing(357.6, false)).toBe(0);
  });

  test('turn from a pointer snaps to the nearest 90 degrees and wraps', () => {
    expect(IV.turnFromPoint(C, { x: 100, y: 40 })).toBe(0);
    expect(IV.turnFromPoint(C, { x: 160, y: 80 })).toBe(90);
    expect(IV.turnFromPoint(C, { x: 110, y: 160 })).toBe(180);
    expect(IV.turnFromPoint(C, { x: 40, y: 110 })).toBe(270);
    expect(IV.turnFromPoint(C, { x: 98, y: 40 })).toBe(0); // just left of up: 360 wraps to 0
  });

  test('stepTurn moves a quarter turn either way and wraps', () => {
    expect(IV.stepTurn(0, 1)).toBe(90);
    expect(IV.stepTurn(270, 1)).toBe(0);
    expect(IV.stepTurn(0, -1)).toBe(270);
    expect(IV.stepTurn(90, -1)).toBe(0);
  });

  test('cancel restores the start value without a redo entry (cancelLastHistory, not undo)', () => {
    const layer = { id: 'L', type: 'isoVoxel', params: { lightAzimuth: 0 } };
    const app = {
      engine: { layers: [layer], activeLayerId: 'L' },
      ui: {},
      calls: [],
      pushHistory() { this.calls.push('push'); },
      regen() {},
      undo() { this.calls.push('undo'); },
      cancelLastHistory() { this.calls.push('cancel'); return true; },
    };
    const renderer = { app, engine: app.engine, activeTool: 'select', selectedLayerIds: new Set(['L']), scale: 1 };
    const handle = { iv: true, ownerId: 'L', kind: 'light', centre: { x: 0, y: 0 } };
    expect(IV.drag(renderer, handle, { x: 0, y: -50 }, 'start')).toBe(true);
    IV.drag(renderer, handle, { x: 50, y: 0 }, 'move');
    expect(layer.params.lightAzimuth).toBe(90);
    expect(IV.cancel(renderer)).toBe(true);
    expect(app.calls).toEqual(['push', 'cancel']);
    expect(IV.isDragging()).toBe(false);
  });
});
