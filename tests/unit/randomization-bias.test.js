const { applyAlgorithmBias } = require('../../src/ui/randomization-utils.js');

const clone = (value) => JSON.parse(JSON.stringify(value));

const makeRandom = (seed = 1) => {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0xffffffff;
  };
};

const average = (list) => list.reduce((sum, value) => sum + value, 0) / Math.max(1, list.length);

describe('Randomization bias profiles', () => {
  test('Flowfield bias keeps Minimum Steps reachable inside the paper (a long step with 24 minimum steps drew nothing)', () => {
    const layer = { type: 'flowfield', params: { stepLen: 21.5, maxSteps: 190, minSteps: 24, minLength: 12 } };
    applyAlgorithmBias(layer, makeRandom(7));
    expect(layer.params.minSteps * layer.params.stepLen).toBeLessThanOrEqual(60);
    expect(layer.params.minSteps).toBeGreaterThanOrEqual(2);
    const long = { type: 'flowfield', params: { stepLen: 2, maxSteps: 400, minSteps: 200, minLength: 200 } };
    applyAlgorithmBias(long, makeRandom(7));
    expect(long.params.minLength).toBeLessThanOrEqual(60);
  });

  test('Shape Pack bias favors denser scenes', () => {
    const rng = makeRandom(101);
    const counts = [];
    const minRs = [];
    const attempts = [];

    for (let i = 0; i < 300; i++) {
      const layer = {
        type: 'shapePack',
        params: clone({
          shape: 'circle',
          count: 500,
          minR: 2,
          maxR: 20,
          padding: 1,
          attempts: 200,
          segments: 32,
        }),
      };
      applyAlgorithmBias(layer, rng);
      counts.push(layer.params.count);
      minRs.push(layer.params.minR);
      attempts.push(layer.params.attempts);
    }

    expect(average(counts)).toBeGreaterThan(430);
    expect(average(minRs)).toBeLessThan(4.5);
    expect(average(attempts)).toBeGreaterThan(2500);
  });

  test('Petalis Designer bias caps complexity to avoid runaway line counts', () => {
    const rng = makeRandom(202);
    const counts = [];
    const centerDensity = [];

    for (let i = 0; i < 300; i++) {
      const layer = {
        type: 'petalisDesigner',
        params: {
          count: 260,
          ringMode: 'single',
          innerCount: 120,
          outerCount: 180,
          centerDensity: 20,
          centerRingDensity: 16,
          connectorCount: 60,
          shadings: [],
        },
      };
      applyAlgorithmBias(layer, rng);
      counts.push(layer.params.count);
      centerDensity.push(layer.params.centerDensity);
    }

    const maxCount = Math.max(...counts);
    expect(maxCount).toBeLessThanOrEqual(430);
    expect(Math.max(...centerDensity)).toBeLessThanOrEqual(40);
  });

  test('Rainfall bias trends less screen-filling', () => {
    const rng = makeRandom(303);
    const counts = [];
    let noneShapeCount = 0;

    for (let i = 0; i < 300; i++) {
      const layer = {
        type: 'rainfall',
        params: {
          count: 210,
          traceLength: 120,
          traceStep: 3,
          dropShape: 'none',
          dropFill: 'none',
          widthMultiplier: 1,
          turbulence: 0.25,
          windStrength: 0,
          gustStrength: 0,
        },
      };
      applyAlgorithmBias(layer, rng);
      counts.push(layer.params.count);
      if (layer.params.dropShape === 'none') noneShapeCount += 1;
    }

    expect(average(counts)).toBeLessThan(360);
    expect(noneShapeCount / 300).toBeGreaterThan(0.5);
  });

  test('Harmonograph bias favors legible figures: small whole-number frequencies, low damping, snapped phases', () => {
    const rng = makeRandom(404);
    let wholeFreqs = 0;
    let freqs = 0;
    for (let i = 0; i < 300; i++) {
      const layer = {
        type: 'harmonograph',
        params: {
          machineType: 'harmonograph',
          pendulums: [
            { id: 'pend-1', enabled: true, ampX: 84, ampY: 0, phaseX: 0, phaseY: 0, freq: 3, micro: 0, damp: 0.002 },
            { id: 'pend-2', enabled: true, ampX: 0, ampY: 84, phaseX: 0, phaseY: 0, freq: 2, micro: 0, damp: 0.002 },
          ],
        },
      };
      applyAlgorithmBias(layer, rng);
      layer.params.pendulums.forEach((p) => {
        freqs += 1;
        if (Number.isInteger(p.freq)) wholeFreqs += 1;
        expect(p.freq).toBeGreaterThanOrEqual(1);
        expect(p.freq).toBeLessThanOrEqual(6);
        expect(p.damp).toBeGreaterThanOrEqual(0.0005);
        expect(p.damp).toBeLessThanOrEqual(0.004);
        expect(Math.abs(p.micro)).toBeLessThanOrEqual(0.02);
        expect(p.phaseX % 15).toBe(0);
        expect(p.phaseY % 15).toBe(0);
      });
    }
    expect(wholeFreqs / freqs).toBeGreaterThan(0.7);
  });
});
