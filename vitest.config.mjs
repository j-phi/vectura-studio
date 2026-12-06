import { defineConfig } from 'vitest/config';

const CI = !!process.env.CI;

export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    setupFiles: ['./tests/helpers/vitest.setup.js'],
    include: ['tests/**/*.test.js'],
    // tests/e2e is Playwright. Coverage runs (VECTURA_TEST_COVERAGE=1: test:coverage, the CI
    // shards and the merge) also skip tests/perf and tests/audit. The `perf` job runs tests/perf
    // uninstrumented (a timing budget under V8 instrumentation measures the instrumentation).
    // The path-routed `audit` job runs tests/audit (npm run test:audit:proofs).
    // scripts/test-shard-plan.js (COVERAGE_EXCLUDED_DIRS) keeps the shard roster in step.
    exclude: ['tests/e2e/**', ...(process.env.VECTURA_TEST_COVERAGE === '1' ? ['tests/perf/**', 'tests/audit/**'] : [])],
    // 180s, not 20s: the CI `test:coverage` job runs the full suite under v8
    // instrumentation with fork contention (historically four workers), which makes the heavy
    // full-stack jsdom mounts (e.g. preset-save-dev-mode) run ~5-8x slower than
    // an isolated local coverage run (~3.7s → >20s in CI). The plain test:ci job
    // never hits this. A genuine hang still fails well within 180s.
    // Raised from 60s (v1.4.0): the release.yml CI runner hit `Test timed out
    // in 60000ms` on ordinary integration tests (context-bar, expand-scene3d-
    // child-fidelity) that run in well under a second locally — the 3D Scene
    // Studio work landed a much heavier test suite this release, and CI's
    // 2-core `maxForks` runner fell further behind than this margin assumed.
    testTimeout: 180000,
    // Same reasoning, applied to hooks: `testTimeout` does NOT bound
    // beforeEach/beforeAll, which default to 10s. Many integration files do
    // their full-stack mount inside the hook, so under CI contention the mount
    // blew the default while the test body had 60s ("Hook timed out in
    // 10000ms" — raster-plane-source-widget). Keep the two in lockstep.
    hookTimeout: 180000,
    // Stay on forks. The threads pool would avoid the process-IPC transport that
    // birpc's RPC times out on (and runs ~1.7x faster), but jsdom inside
    // worker_threads segfaults V8 partway through this suite — a native crash is
    // worse than a slow run.
    pool: 'forks',
    // Vitest 4 moved the old `poolOptions.forks.maxForks` limit to the top-level
    // `maxWorkers` option. Leave the parent a core: it services every worker's
    // RPC, and if it is starved on CI's shared runner the acks are what stall.
    // Bound local memory as well as CPU: four fresh DOM workers locally, and
    // one for full local coverage (which also collects exhaustive audits).
    // 66 unit files on a 14-core Mac: 2 workers 75s, 4 workers 47s, 6 workers 47s.
    // VECTURA_VITEST_MAX_WORKERS overrides the cap (CI workflows set it and pass the same value to test-profile).
    // Keep CI's established two-worker configuration until hosted measurements.
    maxWorkers: Number.parseInt(process.env.VECTURA_VITEST_MAX_WORKERS || '', 10) > 0
      ? Number.parseInt(process.env.VECTURA_VITEST_MAX_WORKERS, 10)
      : CI ? 2 : process.env.VECTURA_TEST_COVERAGE === '1' ? 1 : 4,
    // NOTE: this block belongs under `test`. It sat as a sibling of it, where vitest
    // never reads it — so `include`/`exclude` silently did nothing and v8 instrumented
    // the WHOLE repo: build scripts, playwright.config.js, and (worst) the minified
    // vendor bundles. Coverage-mapping a 171KB single-line file like opentype.min.js is
    // pathologically expensive, and that cost lands on the parent process — which is why
    // only the coverage job ever died on "[vitest-worker]: Timeout calling onTaskUpdate"
    // (an unhandled error that fails the run with every test green). Scope it to src/.
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],
      include: ['src/**/*.js'],
      exclude: ['src/vendor/**'],
      // Ratchet, not target: pinned ~1 point below measured coverage
      // (2026-07-18: lines 84.14%, functions 78.48%, branches 70.68%) so the
      // full `test:coverage` CI job fails on silent erosion. When coverage
      // rises meaningfully, re-measure and move these up — never down without
      // a deliberate decision recorded in plans.md.
      // Re-pinned 2026-09-25 for Vitest 4 (#78), Jay's decision: its v8
      // provider remaps coverage via the AST and reports less than Vitest 3
      // did for the SAME tests. Same 729 files: Vitest 3 (run 35511272785,
      // df912343) measured lines 86.95 / branches 73.94 / functions 79.68;
      // Vitest 4 (run 35515893834, e2607b16) measured statements 75.42 /
      // lines 77.44 / functions 75.63 / branches 63.06. A measurement
      // change, not erosion.
      thresholds: {
        statements: 74,
        lines: 76,
        functions: 74,
        branches: 62,
      },
    },
  },
});
