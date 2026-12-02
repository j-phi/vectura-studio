const { loadFoundationModules } = require('../../helpers/load-foundation-modules');

const load = () => loadFoundationModules(['src/core/utils.js', 'src/config/presentation.js', 'src/core/snapshot-sequence.js']).SnapshotSequence;

const layer = (id, params, extra = {}) => ({ id, type: 'spiral', name: id, params, strokeWidth: 0.3, visible: true, effects: [], ...extra });
const state = (layers, bg = '#000000', extra = {}) => ({
  engine: { formatVersion: 4, activeLayerId: layers[0] && layers[0].id, layers },
  settings: { bgColor: bg, paper: { type: 'none', color: bg, texture: 0, bleed: 0 }, margin: 20, ...extra },
  selectedLayerId: layers[0] && layers[0].id,
  selectedLayerIds: [],
});

describe('SnapshotSequence interpolation', () => {
  let S;
  beforeEach(() => { S = load(); });

  test('numeric params of a layer present in both frames blend (nested objects and arrays too)', () => {
    const a = state([layer('L1', { count: 10, ratio: 0, nest: { k: 2 }, arr: [0, 10] })]);
    const b = state([layer('L1', { count: 20, ratio: 1, nest: { k: 4 }, arr: [10, 20] })]);
    const mid = S.interpolateState(a, b, 0.25);
    const p = mid.engine.layers[0].params;
    expect(p.count).toBeCloseTo(12.5);
    expect(p.ratio).toBeCloseTo(0.25);
    expect(p.nest.k).toBeCloseTo(2.5);
    expect(p.arr[0]).toBeCloseTo(2.5);
    expect(p.arr[1]).toBeCloseTo(12.5);
    expect(mid.engine.layers[0].strokeWidth).toBeCloseTo(0.3);
  });

  test('discrete values (strings, booleans, seeds) switch at the midpoint', () => {
    const a = state([layer('L1', { mode: 'a', flag: false, seed: 1 })]);
    const b = state([layer('L1', { mode: 'b', flag: true, seed: 99 })]);
    const before = S.interpolateState(a, b, 0.49).engine.layers[0].params;
    const after = S.interpolateState(a, b, 0.5).engine.layers[0].params;
    expect(before).toMatchObject({ mode: 'a', flag: false, seed: 1 });
    expect(after).toMatchObject({ mode: 'b', flag: true, seed: 99 });
  });

  test('page colour blends in RGB and falls back to the midpoint switch for non-hex values', () => {
    const a = state([layer('L1', { n: 0 })], '#000000');
    const b = state([layer('L1', { n: 1 })], '#ff8000');
    const mid = S.interpolateState(a, b, 0.5);
    expect(mid.settings.bgColor).toBe('#804000');
    expect(mid.settings.paper.color).toBe('#804000');
    const odd = S.interpolateState(state([layer('L1', {})], 'red'), state([layer('L1', {})], 'blue'), 0.7);
    expect(odd.settings.bgColor).toBe('blue');
  });

  test('settings other than the page (margin, sheet size) never blend', () => {
    const a = state([layer('L1', {})], '#000000', { margin: 10 });
    const b = state([layer('L1', {})], '#000000', { margin: 30 });
    expect(S.interpolateState(a, b, 0.3).settings.margin).toBe(10);
    expect(S.interpolateState(a, b, 0.8).settings.margin).toBe(30);
  });

  test('layers match by id, not position; an unmatched layer comes from the nearer frame', () => {
    const a = state([layer('A', { n: 0 }), layer('B', { n: 0 })]);
    const b = state([layer('B', { n: 10 }), layer('C', { n: 5 })]);
    const early = S.interpolateState(a, b, 0.25);
    expect(early.engine.layers.map((l) => l.id)).toEqual(['A', 'B']);
    expect(early.engine.layers[1].params.n).toBeCloseTo(2.5);
    const late = S.interpolateState(a, b, 0.75);
    expect(late.engine.layers.map((l) => l.id)).toEqual(['B', 'C']);
    expect(late.engine.layers[0].params.n).toBeCloseTo(7.5);
  });

  test('t = 0 and t = 1 reproduce the endpoints exactly and the inputs are never mutated', () => {
    const a = state([layer('L1', { n: 1, s: 'x' })], '#112233');
    const b = state([layer('L1', { n: 5, s: 'y' })], '#445566');
    const snapA = JSON.stringify(a);
    const snapB = JSON.stringify(b);
    expect(S.interpolateState(a, b, 0)).toEqual(a);
    expect(S.interpolateState(a, b, 1)).toEqual(b);
    expect(JSON.stringify(a)).toBe(snapA);
    expect(JSON.stringify(b)).toBe(snapB);
  });

  test('arrays of different length switch at the midpoint instead of blending', () => {
    const a = state([layer('L1', { pts: [1, 2] })]);
    const b = state([layer('L1', { pts: [1, 2, 3] })]);
    expect(S.interpolateState(a, b, 0.2).engine.layers[0].params.pts).toEqual([1, 2]);
    expect(S.interpolateState(a, b, 0.6).engine.layers[0].params.pts).toEqual([1, 2, 3]);
  });
});

describe('SnapshotSequence discrete and whole-number params', () => {
  let S; let V;
  beforeEach(() => { V = loadFoundationModules(['src/core/utils.js', 'src/config/presentation.js', 'src/core/snapshot-sequence.js']); S = V.SnapshotSequence; });

  test('every key ending in seed switches at the midpoint, not just "seed"', () => {
    const a = state([layer('L1', { seed: 1, noiseSeed: 100, crackSeed: 7, ratio: 0 })]);
    const b = state([layer('L1', { seed: 3, noiseSeed: 201, crackSeed: 9, ratio: 1 })]);
    const lo = S.interpolateState(a, b, 0.4).engine.layers[0].params;
    const hi = S.interpolateState(a, b, 0.6).engine.layers[0].params;
    expect([lo.seed, lo.noiseSeed, lo.crackSeed]).toEqual([1, 100, 7]);
    expect([hi.seed, hi.noiseSeed, hi.crackSeed]).toEqual([3, 201, 9]);
    expect(lo.ratio).toBeCloseTo(0.4);
  });

  test('integer-step controls blend to whole numbers; select controls switch', () => {
    V.UI = { CONTROL_DEFS: { spiral: [
      { id: 'arms', type: 'range', min: 1, max: 40, step: 1 },
      { id: 'tight', type: 'range', min: 0, max: 5, step: 0.1 },
      { id: 'mode', type: 'select', options: [] },
    ] } };
    const a = state([layer('L1', { arms: 3, tight: 1, mode: 0 })]);
    const b = state([layer('L1', { arms: 10, tight: 2, mode: 2 })]);
    const p = S.interpolateState(a, b, 0.33).engine.layers[0].params;
    expect(Number.isInteger(p.arms)).toBe(true);
    expect(p.arms).toBe(5);
    expect(p.tight).toBeCloseTo(1.33);
    expect(p.mode).toBe(0);
  });
});

describe('SnapshotSequence timeline', () => {
  let S;
  beforeEach(() => { S = load(); });
  const seq = (loop, easing = 'linear') => {
    const q = S.createSequence();
    q.easing = easing;
    q.loop = loop;
    [0, 10, 20].forEach((n, i) => q.snapshots.push(S.createSnapshot(state([layer('L1', { n })]), { name: `F${i}`, durationMs: [1000, 3000, 2000][i] })));
    return q;
  };

  test('segments use each frame\'s own duration; Loop adds last-to-first', () => {
    expect(S.buildSegments(seq(false)).map((s) => [s.from, s.to, s.durationMs])).toEqual([[0, 1, 1000], [1, 2, 3000]]);
    expect(S.buildSegments(seq(true)).map((s) => [s.from, s.to, s.durationMs])).toEqual([[0, 1, 1000], [1, 2, 3000], [2, 0, 2000]]);
    expect(S.totalDurationMs(seq(false))).toBe(4000);
    expect(S.totalDurationMs(seq(true))).toBe(6000);
  });

  test('stateAt walks segments in time and holds the last frame past the end', () => {
    const q = seq(false);
    expect(S.stateAt(q, 500).engine.layers[0].params.n).toBeCloseTo(5);
    expect(S.stateAt(q, 1000).engine.layers[0].params.n).toBeCloseTo(10);
    expect(S.stateAt(q, 2500).engine.layers[0].params.n).toBeCloseTo(15);
    expect(S.stateAt(q, 99999).engine.layers[0].params.n).toBeCloseTo(20);
    const looped = seq(true);
    expect(S.stateAt(looped, 5000).engine.layers[0].params.n).toBeCloseTo(10); // halfway back from 20 to 0
  });

  test('easing reshapes progress inside a segment and keeps its endpoints', () => {
    const q = seq(false, 'ease-in');
    expect(S.stateAt(q, 500).engine.layers[0].params.n).toBeCloseTo(2.5); // t = 0.5 -> 0.25
    expect(S.ease('ease-in-out', 0)).toBe(0);
    expect(S.ease('ease-in-out', 1)).toBe(1);
    expect(S.ease('cubic-out', 0.5)).toBeCloseTo(0.875);
    expect(S.ease('nonsense', 0.4)).toBe(0.4);
  });

  test('a single frame has no segments and plays as itself', () => {
    const q = S.createSequence();
    q.snapshots.push(S.createSnapshot(state([layer('L1', { n: 7 })])));
    expect(S.buildSegments(q)).toEqual([]);
    expect(S.stateAt(q, 100).engine.layers[0].params.n).toBe(7);
  });
});

describe('SnapshotSequence document field', () => {
  let S;
  beforeEach(() => { S = load(); });

  test('an empty or missing sequence saves as no field at all', () => {
    expect(S.toJSON(null)).toBeNull();
    expect(S.toJSON(S.createSequence())).toBeNull();
    expect(S.normalizeSequence(undefined)).toBeNull();
    expect(S.normalizeSequence({ snapshots: 'x' })).toBeNull();
  });

  test('createSnapshot deep-copies and drops lock ids', () => {
    const st = { ...state([layer('L1', { n: 1 })]), layerLockedIds: ['L1'] };
    const snap = S.createSnapshot(st, { name: 'A' });
    st.engine.layers[0].params.n = 99;
    expect(snap.state.engine.layers[0].params.n).toBe(1);
    expect(snap.state.layerLockedIds).toBeUndefined();
  });

  test('normalizeSequence validates untrusted input: bad frames, names, ids, durations, easing, count', () => {
    const good = state([layer('L1', { n: 1 })]);
    const raw = {
      easing: 'bogus', loop: 'yes',
      snapshots: [
        { id: 'same', name: '<img src=x onerror=1>Hello\u0007', durationMs: 5, state: good },
        { id: 'same', name: '', durationMs: 'x', state: good },
        { id: 'bad id!', state: good, durationMs: 1e9 },
        { id: 'broken', state: { engine: {} } },
        null,
      ],
    };
    const q = S.normalizeSequence(raw);
    expect(q.easing).toBe('ease-in-out');
    expect(q.loop).toBe(false);
    expect(q.snapshots).toHaveLength(3);
    expect(new Set(q.snapshots.map((s) => s.id)).size).toBe(3);
    expect(q.snapshots.every((s) => /^[A-Za-z0-9_-]+$/.test(s.id))).toBe(true);
    expect(q.snapshots[0].name).toBe('img src=x onerror=1Hello');
    expect(q.snapshots[0].durationMs).toBe(100);
    expect(q.snapshots[1].name).toBe('Snapshot 2');
    expect(q.snapshots[2].durationMs).toBe(60000);
    const many = { snapshots: Array.from({ length: 80 }, () => ({ state: good })) };
    expect(S.normalizeSequence(many).snapshots).toHaveLength(24);
  });

  test('toJSON / normalizeSequence round-trip', () => {
    const q = S.createSequence();
    q.loop = true;
    q.easing = 'cubic-out';
    q.snapshots.push(S.createSnapshot(state([layer('L1', { n: 1 })]), { name: 'One', durationMs: 1500 }));
    const back = S.normalizeSequence(JSON.parse(JSON.stringify(S.toJSON(q))));
    expect(back).toEqual(q);
  });
});

describe('SnapshotSequence editing and thumbnails', () => {
  let S;
  beforeEach(() => { S = load(); });
  const seq = () => {
    let q = S.createSequence();
    ['a', 'b', 'c'].forEach((n) => { q = S.addSnapshot(q, S.createSnapshot(state([layer('L1', { n: 1 })]), { id: n, name: n })); });
    return q;
  };

  test('move, rename, delete and per-frame duration leave the input untouched', () => {
    const q = seq();
    expect(S.moveSnapshot(q, 'c', 0).snapshots.map((s) => s.id)).toEqual(['c', 'a', 'b']);
    expect(S.moveSnapshot(q, 'a', 99).snapshots.map((s) => s.id)).toEqual(['b', 'c', 'a']);
    expect(S.removeSnapshot(q, 'b').snapshots.map((s) => s.id)).toEqual(['a', 'c']);
    expect(S.renameSnapshot(q, 'a', '  Intro  ').snapshots[0].name).toBe('Intro');
    expect(S.renameSnapshot(q, 'a', '   ').snapshots[0].name).toBe('a');
    expect(S.setSnapshotDuration(q, 'b', 99999999).snapshots[1].durationMs).toBe(60000);
    expect(q.snapshots.map((s) => s.id)).toEqual(['a', 'b', 'c']);
    expect(q.snapshots[0].name).toBe('a');
  });

  test('addSnapshot stops at the configured cap', () => {
    let q = S.createSequence();
    for (let i = 0; i < 30; i += 1) q = S.addSnapshot(q, S.createSnapshot(state([layer('L1', {})])));
    expect(q.snapshots).toHaveLength(24);
  });

  test('only small image data URLs survive as thumbnails', () => {
    const ok = 'data:image/jpeg;base64,/9j/4AAQ';
    expect(S.createSnapshot(state([layer('L1', {})]), { thumb: ok }).thumb).toBe(ok);
    expect(S.createSnapshot(state([layer('L1', {})]), { thumb: 'javascript:alert(1)' }).thumb).toBeUndefined();
    expect(S.createSnapshot(state([layer('L1', {})]), { thumb: 'data:image/svg+xml;base64,AAAA' }).thumb).toBeUndefined();
    expect(S.createSnapshot(state([layer('L1', {})]), { thumb: `data:image/png;base64,${'A'.repeat(70000)}` }).thumb).toBeUndefined();
  });
});
