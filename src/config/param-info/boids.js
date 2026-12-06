/**
 * Parameter info copy for "boids". See common.js for the entry schema.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  // Small flock with plain defaults, so only the tested param changes.
  const FLOCK = { count: 40, steps: 80, speed: 2, sepDist: 10, alignDist: 20, cohDist: 20, force: 0.05, sepWeight: 1.2, alignWeight: 1, cohWeight: 0.9, mode: 'birds' };
  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'boids.preset': {
      title: 'Preset',
      description: 'Loads a saved set of Boids values. Choose Custom to keep your own values.',
      illustrate: false,
    },
    'boids.count': {
      title: 'Agents',
      description: 'Sets how many agents fly in the flock. Each agent draws one trail. More agents draw more trails and take longer to compute.',
      illustrate: false,
    },
    'boids.steps': {
      title: 'Duration',
      description: 'Sets how many moves each agent makes. Each move adds a point to its trail, so higher values give longer trails.',
      illustrate: false,
    },
    'boids.speed': {
      title: 'Speed',
      description: 'Sets the top speed of each agent, in millimeters per step. Faster agents cover more ground, so their trails get longer.',
      illustrate: false,
    },
    'boids.sepDist': {
      title: 'Separation',
      description: 'Sets how close another agent must be, in millimeters, before an agent steers away from it. Larger values keep agents further apart.',
      illustrate: false,
    },
    'boids.alignDist': {
      title: 'Alignment',
      description: 'Sets how far an agent looks for neighbors, in millimeters, to copy their heading. Larger values make bigger groups fly the same way.',
      illustrate: false,
    },
    'boids.cohDist': {
      title: 'Cohesion',
      description: 'Sets how far an agent looks for neighbors, in millimeters, to steer toward their center. Larger values pull wider groups together.',
      illustrate: false,
    },
    'boids.force': {
      title: 'Steer Force',
      description: 'Sets how sharply an agent can turn in one step. Low values give wide, smooth arcs; high values give tight, quick turns.',
      illustrate: false,
    },
    'boids.sepWeight': {
      title: 'Separation Weight',
      description: 'Scales the push away from close neighbors. At 0 agents ignore each other\'s space and can overlap; higher values spread them out.',
      illustrate: false,
    },
    'boids.alignWeight': {
      title: 'Alignment Weight',
      description: 'Scales the pull to match the heading of neighbors. At 0 agents steer on their own; higher values make parallel streams.',
      illustrate: true,
      preview: {
        base: { ...FLOCK, sepWeight: 1, cohWeight: 0.3, alignDist: 40, steps: 60 },
        variants: [
          { label: 'Alignment 0', overrides: { alignWeight: 0 } },
          { label: 'Alignment 3', overrides: { alignWeight: 3 } },
        ],
      },
    },
    'boids.cohWeight': {
      title: 'Cohesion Weight',
      description: 'Scales the pull toward the center of nearby agents. At 0 agents do not seek each other; higher values pack them into tight clumps.',
      illustrate: true,
      preview: {
        base: { ...FLOCK, sepWeight: 0.5, alignWeight: 0.3, cohDist: 60, steps: 60 },
        variants: [
          { label: 'Cohesion 0', overrides: { cohWeight: 0 } },
          { label: 'Cohesion 3', overrides: { cohWeight: 3 } },
        ],
      },
    },
    'boids.mode': {
      title: 'Mode',
      description: 'Birds fly freely in any direction. Fish push apart and align more, cling less, and lose some vertical speed each step, so trails run more sideways.',
      illustrate: true,
      preview: {
        base: { ...FLOCK, steps: 100 },
        variants: [
          { label: 'Birds', overrides: { mode: 'birds' } },
          { label: 'Fish', overrides: { mode: 'fish' } },
        ],
      },
    },
  });
})();
