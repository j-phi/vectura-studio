const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

/**
 * ci-ok (judgment R-1) is the one required check on main. It must need every job in the
 * Tests workflow, and must fail on any failure, cancellation, or a required job that did not run.
 */
const ROOT = path.resolve(__dirname, '../..');
const ciOk = require('../../scripts/ci-ok.js');
const ciPlan = require('../../scripts/ci-plan.js');
const workflow = fs.readFileSync(path.join(ROOT, '.github/workflows/test.yml'), 'utf8');
const job = (name) => workflow.match(new RegExp(`^  ${name}:\\n([\\s\\S]*?)(?=^  [a-z0-9-]+:\\n|(?![\\s\\S]))`, 'm'))?.[1] || '';
const jobsBlock = workflow.slice(workflow.indexOf('\njobs:\n'));
const allJobs = [...jobsBlock.matchAll(/^  ([a-z0-9-]+):$/gm)].map((m) => m[1]);
const needsOf = (name) => (job(name).match(/^    needs: \[([^\]]*)\]/m)?.[1] || '').split(',').map((s) => s.trim()).filter(Boolean);

// The Vitest roster mode ci-plan pairs with each event (R-21): uninstrumented on a PR,
// coverage on every main push and on a nightly that runs its heavy graph.
const mode = (event, plan) => ({
  vitest: event === 'pull_request' ? plan.heavy : 'false',
  coverage: event === 'push' ? 'true' : event === 'schedule' ? plan.heavy : 'false',
});
// A full needs context: ci-plan says heavy/vitest/coverage/audit; every planned job succeeds,
// the rest skip.
const results = (event, overrides = {}, plan = { heavy: 'true', audit: 'true' }) => {
  const outputs = { ...mode(event, plan), ...plan, tree: 'f'.repeat(40) };
  const required = new Set(ciOk.expectedJobs(event, outputs));
  const needs = {};
  for (const name of ciOk.ALL_JOBS) needs[name] = { result: required.has(name) ? 'success' : 'skipped', outputs: {} };
  needs['ci-plan'].outputs = outputs;
  for (const [name, result] of Object.entries(overrides)) needs[name] = { ...needs[name], result };
  return needs;
};

const run = (needs, event, extraEnv = {}) => spawnSync(process.execPath, [path.join(ROOT, 'scripts/ci-ok.js')], {
  env: { ...process.env, GITHUB_OUTPUT: '', VERDICT_OUT: '', NEEDS_JSON: JSON.stringify(needs), EVENT_NAME: event, ...extraEnv }, encoding: 'utf8',
});

describe('ci-ok required check', () => {
  it('needs every other job in test.yml, and the script classifies exactly those jobs', () => {
    const real = allJobs.filter((n) => !['ci-ok', 'report-red-main', 'report-flaky-main'].includes(n));
    expect(needsOf('ci-ok').sort()).toEqual(real.sort());
    expect([...ciOk.ALL_JOBS].sort()).toEqual(real.sort());
    expect(job('ci-ok')).toMatch(/^    if: always\(\)$/m);
    expect(job('ci-ok')).toContain('NEEDS_JSON: ${{ toJSON(needs) }}');
  });

  it('gates each job on the ci-plan output that ci-ok classifies it by', () => {
    for (const [names, key] of [[ciOk.HEAVY, 'heavy'], [ciOk.VITEST, 'vitest'], [ciOk.COVERAGE, 'coverage']]) {
      for (const name of names) {
        expect(needsOf(name), name).toContain('ci-plan');
        expect(job(name), name).toMatch(new RegExp(`^    if: (always\\(\\) && )?needs\\.ci-plan\\.outputs\\.${key} == 'true'$`, 'm'));
      }
    }
    // Each merge job waits for its own shards.
    expect(needsOf('vitest')).toEqual(['ci-plan', 'vitest-shard']);
    expect(needsOf('coverage')).toEqual(['ci-plan', 'coverage-shard']);
    for (const name of ciOk.AUDIT) {
      expect(needsOf(name), name).toEqual(['ci-plan']);
      expect(job(name), name).toMatch(/^    if: needs\.ci-plan\.outputs\.audit == 'true'$/m);
    }
    // The touch and visual nightly jobs never depend on the plan: a dedup skip must not drop them (R-19).
    for (const name of [...ciOk.TOUCH_NIGHTLY, ...ciOk.VISUAL_NIGHTLY]) {
      expect(needsOf(name), name).toEqual([]);
      expect(job(name), name).toContain("if: github.event_name == 'schedule' || github.event_name == 'workflow_dispatch'");
    }
    expect(job('ci-plan')).not.toMatch(/^    if:/m);
    expect(job('ci-plan')).toContain('run: node scripts/ci-plan.js');
    for (const key of ['heavy', 'vitest', 'coverage', 'audit', 'tree']) expect(job('ci-plan')).toContain(`${key}: \${{ steps.plan.outputs.${key} }}`);
  });

  it('passes when every planned job succeeds and every by-design skip skips', () => {
    for (const event of ['pull_request', 'push', 'schedule']) {
      for (const plan of [{ heavy: 'true', audit: 'true' }, { heavy: 'true', audit: 'false' }, { heavy: 'false', audit: 'true' }, { heavy: 'false', audit: 'false' }]) {
        expect(ciOk.evaluate(results(event, {}, plan), event).ok, `${event} ${JSON.stringify(plan)}`).toBe(true);
      }
    }
    expect(ciOk.evaluate(results('workflow_dispatch', {}, { heavy: 'false', audit: 'false' }), 'workflow_dispatch').ok).toBe(true);
    expect(run(results('pull_request'), 'pull_request').status).toBe(0);
  });

  it('a dedup-skipped push passes with the heavy graph and audits skipped, but still needs coverage', () => {
    const needs = results('push', {}, { heavy: 'false', audit: 'false' });
    for (const name of [...ciOk.HEAVY, ...ciOk.VITEST, ...ciOk.AUDIT]) expect(needs[name].result).toBe('skipped');
    for (const name of ciOk.COVERAGE) expect(needs[name].result).toBe('success');
    expect(run(needs, 'push').status).toBe(0);
    // The PR verdict it reused carries no coverage: a skipped or red coverage merge fails main.
    for (const result of ['skipped', 'failure']) {
      const verdict = ciOk.evaluate(results('push', { coverage: result }, { heavy: 'false', audit: 'false' }), 'push');
      expect(verdict.ok, result).toBe(false);
      expect(verdict.failed).toEqual(['coverage']);
    }
  });

  it('expects the uninstrumented roster on a PR and the coverage ratchet on main and nightly (R-21)', () => {
    const on = (event, plan) => new Set(ciOk.expectedJobs(event, { ...mode(event, plan), ...plan }));
    const pr = on('pull_request', { heavy: 'true', audit: 'false' });
    for (const name of ciOk.VITEST) expect(pr.has(name), name).toBe(true);
    for (const name of ciOk.COVERAGE) expect(pr.has(name), name).toBe(false);
    for (const event of ['push', 'schedule']) {
      const main = on(event, { heavy: 'true', audit: 'true' });
      for (const name of ciOk.COVERAGE) expect(main.has(name), `${event} ${name}`).toBe(true);
      for (const name of ciOk.VITEST) expect(main.has(name), `${event} ${name}`).toBe(false);
    }
    // A PR run whose coverage graph ran (or a main run whose PR graph ran) is a plan/if mismatch.
    expect(ciOk.evaluate(results('pull_request', { coverage: 'success', 'coverage-shard': 'success' }), 'pull_request').ok).toBe(false);
    expect(ciOk.evaluate(results('push', { vitest: 'success', 'vitest-shard': 'success' }), 'push').ok).toBe(false);
    // A failed or skipped PR shard fails the gate; so does a skipped merge.
    for (const name of ciOk.VITEST) {
      for (const result of ['failure', 'skipped', 'cancelled']) {
        expect(ciOk.evaluate(results('pull_request', { [name]: result }), 'pull_request').failed, `${name} ${result}`).toEqual([name]);
      }
    }
  });

  it('rejects a plan that breaks the per-event roster rules, so a ci-plan bug cannot drop a gate', () => {
    const withPlan = (event, outputs) => {
      const needs = results(event);
      needs['ci-plan'].outputs = { ...needs['ci-plan'].outputs, ...outputs };
      return ciOk.evaluate(needs, event).problems.join(' | ');
    };
    expect(withPlan('pull_request', { coverage: 'true' })).toContain('must not run the coverage graph');
    expect(withPlan('pull_request', { vitest: 'false' })).toContain('gates on the Vitest roster');
    expect(withPlan('push', { coverage: 'false' })).toContain('every main push must run the coverage ratchet');
    expect(withPlan('push', { vitest: 'true' })).toContain('PR-only');
    expect(withPlan('schedule', { coverage: 'false' })).toContain('the nightly runs coverage with its heavy graph');
    expect(withPlan('pull_request', { vitest: undefined })).toContain('ci-plan: output vitest=undefined');
    // ci-plan's real decisions pass these rules on every event (the two scripts agree).
    for (const event of ['pull_request', 'push', 'schedule', 'workflow_dispatch']) {
      for (const heavy of [true, false]) {
        const d = ciPlan.vitestMode(event, { heavy, audit: true });
        const outputs = { heavy: String(heavy), vitest: String(d.vitest), coverage: String(d.coverage), audit: 'true' };
        expect(ciOk.planProblems(event, outputs), `${event} heavy=${heavy}`).toEqual([]);
      }
    }
  });

  it('fails on a failed, cancelled, or skipped planned job', () => {
    for (const result of ['failure', 'cancelled', 'skipped']) {
      const verdict = ciOk.evaluate(results('pull_request', { 'vitest-shard': result }), 'pull_request');
      expect(verdict.ok, result).toBe(false);
      expect(verdict.failed).toEqual(['vitest-shard']);
      expect(ciOk.evaluate(results('pull_request', { audit: result }), 'pull_request').ok, `audit ${result}`).toBe(false);
    }
    const r = run(results('push', { perf: 'cancelled' }), 'push');
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('perf: cancelled');
  });

  it('trusts only an explicit plan output for a skip, never an inferred `skipped`', () => {
    // ci-plan failed: its outputs are empty and nothing downstream ran. That must fail.
    const failedPlan = results('pull_request', { 'ci-plan': 'failure' }, {});
    for (const name of [...ciOk.HEAVY, ...ciOk.AUDIT]) failedPlan[name].result = 'skipped';
    expect(ciOk.evaluate(failedPlan, 'pull_request').ok).toBe(false);
    // ci-plan succeeded but did not say heavy/audit: fail, do not read a skip as a pass.
    const silent = results('push', {}, { heavy: 'false', audit: 'false' });
    silent['ci-plan'].outputs = { tree: '' };
    expect(ciOk.evaluate(silent, 'push').problems.join(' ')).toContain('ci-plan: output heavy=undefined');
    // A job that ran although the plan skipped it means the plan and its `if:` disagree.
    expect(ciOk.evaluate(results('push', { audit: 'success' }, { heavy: 'true', audit: 'false' }), 'push').ok).toBe(false);
  });

  it('fails on a nightly job failure, and when a job is missing from needs', () => {
    expect(ciOk.evaluate(results('schedule', { audit: 'failure' }), 'schedule').ok).toBe(false);
    expect(ciOk.evaluate(results('schedule', { 'touch-e2e-nightly': 'skipped' }, { heavy: 'false', audit: 'false' }), 'schedule').ok).toBe(false);
    expect(ciOk.evaluate(results('workflow_dispatch', { 'touch-audit-nightly': 'skipped' }, { heavy: 'false', audit: 'false' }), 'workflow_dispatch').ok).toBe(false);
    // R-38: the pixel snapshots must run (and pass) nightly, and must skip on a PR.
    expect(ciOk.evaluate(results('schedule', { 'visual-nightly': 'skipped' }, { heavy: 'false', audit: 'false' }), 'schedule').ok).toBe(false);
    const red = ciOk.evaluate(results('schedule', { 'visual-nightly': 'failure' }), 'schedule');
    expect(red.ok).toBe(false);
    expect(red.failed).toEqual(['visual-nightly']);
    expect(ciOk.evaluate(results('pull_request', { 'visual-nightly': 'success' }), 'pull_request').ok).toBe(false);
    expect(results('pull_request')['visual-nightly'].result).toBe('skipped');
    const missing = results('pull_request');
    delete missing.coverage;
    expect(ciOk.evaluate(missing, 'pull_request').problems).toContain('coverage: missing from ci-ok needs');
  });

  it('writes the verdict record a later main push reads (R-20), and uploads it only from PRs', () => {
    const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'ci-ok-verdict-'));
    const out = path.join(dir, 'v.json');
    const r = run(results('pull_request', {}, { heavy: 'true', audit: 'false' }), 'pull_request', { VERDICT_OUT: out, GITHUB_RUN_ID: '42', GITHUB_SHA: 'a'.repeat(40) });
    expect(r.status, r.stderr).toBe(0);
    expect(JSON.parse(fs.readFileSync(out, 'utf8'))).toEqual({ schemaVersion: 2, ok: true, event: 'pull_request', runId: '42', sha: 'a'.repeat(40), tree: 'f'.repeat(40), heavy: true, vitest: true, coverage: false, audit: false });
    fs.rmSync(out);
    expect(run(results('pull_request', { perf: 'failure' }), 'pull_request', { VERDICT_OUT: out }).status).toBe(1);
    expect(fs.existsSync(out)).toBe(false);
    fs.rmSync(dir, { recursive: true, force: true });
    const upload = job('ci-ok').slice(job('ci-ok').indexOf('- name: Upload the ci-ok verdict'));
    expect(upload).toContain("if: success() && github.event_name == 'pull_request'");
    expect(upload).toContain('name: ci-ok-verdict');
  });
});

describe('red main gets an owner (R-5)', () => {
  it('opens or updates one labelled issue only on a failed main push or nightly', () => {
    const report = job('report-red-main');
    expect(report).toContain('needs: [ci-ok]');
    expect(report).toContain("needs.ci-ok.result == 'failure'");
    expect(report).toContain("github.event_name == 'schedule' || (github.event_name == 'push' && github.ref == 'refs/heads/main')");
    expect(report).not.toContain('pull_request');
    expect(report).toMatch(/permissions:\n\s+issues: write\n/);
    expect(report).toContain('gh issue list --label "$label" --state open');
    expect(report).toContain('gh issue comment');
    expect(report).toContain('gh issue create');
    // A cancelled (timed-out) ci-ok on main is red main too.
    expect(report).toContain("(needs.ci-ok.result == 'failure' || needs.ci-ok.result == 'cancelled')");
    // The issue permission is scoped to the report jobs only.
    expect(workflow.match(/issues: write/g)).toHaveLength(2);
  });
});

describe('workflow hygiene', () => {
  const top = (text) => text.slice(0, text.indexOf('\njobs:\n'));
  it('gives every workflow a read-only default token; jobs declare anything more', () => {
    expect(top(workflow)).toMatch(/^permissions:\n  contents: read\n\n/m);
    for (const file of ['release.yml', 'codeql.yml', 'dependency-review.yml']) {
      expect(top(fs.readFileSync(path.join(ROOT, '.github/workflows', file), 'utf8')), file).toMatch(/^permissions:\n  contents: read\n/m);
    }
    expect(job('ci-plan')).toMatch(/permissions:\n\s+contents: read\n\s+actions: read\n/);
  });

  it('every upload overwrites an earlier attempt, so "Re-run all jobs" cannot hit a 409 artifact conflict', () => {
    const uploads = workflow.split('uses: actions/upload-artifact@').slice(1).map((step) => step.slice(0, step.search(/\n      - |\n  [a-z]/)));
    expect(uploads.length).toBeGreaterThan(10);
    for (const step of uploads) expect(step, step.match(/name: (\S+)/)?.[1]).toMatch(/\n\s+overwrite: true/);
    expect(job('ci-ok')).toMatch(/name: ci-ok-verdict[\s\S]*overwrite: true/);
  });

  it('every job has a timeout', () => {
    for (const name of allJobs) expect(job(name), name).toMatch(/^    timeout-minutes: \d+$/m);
  });

  it('the release smoke imports Chromium from the direct @playwright/test dependency', () => {
    const smoke = fs.readFileSync(path.join(ROOT, 'scripts/release-smoke.js'), 'utf8');
    expect(smoke).toContain("require('@playwright/test')");
    expect(smoke).not.toMatch(/require\('playwright'\)/);
  });
});

describe('touch baseline waiver rule (TUX-058)', () => {
  it('runs on every event outside the plan, so a deduplicated main push still checks the merge commit', () => {
    const waiver = job('touch-waiver');
    expect(waiver).not.toMatch(/^    if:/m);
    expect(needsOf('touch-waiver')).toEqual([]);
    expect(waiver).toContain('git fetch --no-tags --shallow-since="$(node scripts/touch-baseline-waiver.js --anchor-since)" origin "$GITHUB_SHA"');
    expect(waiver).toContain('node scripts/touch-baseline-waiver.js --since-anchor');
    expect(waiver).toContain('docs/touch-audit/baseline-waivers.json');
    expect(job('perf')).not.toContain('touch-baseline-waiver');
    expect([...ciOk.ALWAYS]).toEqual(['touch-waiver']);
    for (const event of ['pull_request', 'push', 'schedule', 'workflow_dispatch']) {
      expect(ciOk.expectedJobs(event, { heavy: 'false', vitest: 'false', coverage: 'false', audit: 'false' }), event).toContain('touch-waiver');
    }
    // A deduplicated push (heavy=false) with a red waiver fails ci-ok.
    const verdict = ciOk.evaluate(results('push', { 'touch-waiver': 'failure' }, { heavy: 'false', audit: 'false' }), 'push');
    expect(verdict.ok).toBe(false);
    expect(verdict.failed).toEqual(['touch-waiver']);
    expect(ciOk.evaluate(results('push', { 'touch-waiver': 'skipped' }, { heavy: 'false', audit: 'false' }), 'push').ok).toBe(false);
  });
});

describe('PR job graph (R-7)', () => {
  it('has no alias, router or lane-gate hops: ci-ok is the only aggregate', () => {
    for (const gone of ['lane-plan', 'feedback', 'unit', 'integration', 'visual', 'coverage-plan', 'lane-gate']) {
      expect(allJobs, gone).not.toContain(gone);
    }
    expect([...ciOk.HEAVY].sort()).toEqual(['e2e-smoke', 'perf']);
    expect([...ciOk.VITEST]).toEqual(['vitest-shard', 'vitest']);
    expect([...ciOk.COVERAGE]).toEqual(['coverage-shard', 'coverage']);
    expect(allJobs).not.toContain('scheduled-audit');
  });

  it('runs the Node process-lifecycle tests in perf, and the coverage probe only on plumbing changes', () => {
    const perf = job('perf');
    expect(perf).toContain('run: npm run test:runner');
    expect(perf).toContain('run: npm run test:perf');
    const probe = perf.slice(perf.indexOf('- name: Verify bounded coverage shard and merge plumbing'));
    expect(probe).toContain("if: steps.infra.outputs.run == 'true'");
    expect(probe).toContain('run: npm run test:coverage:probe');
    const detect = perf.slice(perf.indexOf('- name: Detect coverage plumbing changes'), perf.indexOf('- name: Verify bounded'));
    for (const file of ['test-shard-plan', 'test-coverage-probe', 'vitest\\.coverage-shard\\.config', 'package-lock']) expect(detect, file).toContain(file);
    // Fail-safe: an unknown base runs the probe.
    expect(detect).toContain('run=true\n');
  });
});

describe('Playwright flakes are visible (R-15)', () => {
  it('summarizes flakes in every PR/nightly Playwright job and reports main flakes to an issue', () => {
    for (const name of ['e2e-smoke', 'touch-e2e-nightly']) {
      expect(job(name), name).toContain('node scripts/playwright-flaky.js summarize');
      expect(job(name), name).toMatch(/name: playwright-flaky-/);
    }
    const report = job('report-flaky-main');
    expect(report).toContain('needs: [ci-ok]');
    expect(report).not.toContain('pull_request');
    expect(report).toContain('pattern: playwright-flaky-*');
    expect(report).toContain('playwright-flaky.js total');
    expect(report).toContain('gh issue comment');
  });
});

describe('setup hygiene (R-14)', () => {
  it('installs with npm ci and caches Playwright browsers by Playwright version', () => {
    expect(workflow).not.toContain('npm install');
    expect(workflow).not.toMatch(/npx playwright install/);
    const action = fs.readFileSync(path.join(ROOT, '.github/actions/setup-playwright/action.yml'), 'utf8');
    expect(action).toContain("require('@playwright/test/package.json').version");
    expect(action).toContain('path: ~/.cache/ms-playwright');
    expect(action).toContain('steps.version.outputs.playwright');
  });

  it('survives a broken packages.microsoft.com apt source and retries the browser install', () => {
    const action = fs.readFileSync(path.join(ROOT, '.github/actions/setup-playwright/action.yml'), 'utf8');
    expect(action).toMatch(/rm -f \/etc\/apt\/sources\.list\.d\/microsoft/);
    expect(action).toMatch(/for attempt in 1 2 3/);
  });

  it('bounds each browser install attempt so a stalled apt mirror is retried, not waited out', () => {
    // PR #270 run 49310100146: apt-get update hung on azure.archive.ubuntu.com until the 30 min job cap.
    const action = fs.readFileSync(path.join(ROOT, '.github/actions/setup-playwright/action.yml'), 'utf8');
    expect(action).toMatch(/Acquire::http::Timeout/);
    expect(action).toMatch(/Acquire::Retries/);
    expect(action).toMatch(/timeout --kill-after=\d+s? \d+m? npx playwright install --with-deps/);
  });
});

describe('concurrency (R-2)', () => {
  it('keeps schedule and dispatch runs out of the push-to-main group, and cancels only PR runs', () => {
    // A push groups by SHA, so a queued main run is never replaced and every main SHA gets a ci-ok.
    expect(workflow).toContain("group: ${{ github.workflow }}-${{ github.event_name }}-${{ github.event.pull_request.number || (github.event_name == 'push' && github.sha) || github.ref }}");
    expect(workflow).toContain("cancel-in-progress: ${{ github.event_name == 'pull_request' }}");
  });
});
