#!/usr/bin/env node
/*
 * repo-cleanup: remove merged worktrees, merged local branches, and stale scratch output.
 * Layout contract: CLAUDE.md > "File Placement & Cleanup".
 *
 *   node scripts/repo-cleanup.js            dry run (default): print what would go
 *   node scripts/repo-cleanup.js --apply    delete it
 *   --quiet     print only when something is (or would be) removed
 *   --no-gh     skip the GitHub merged-PR lookup (squash merges then go undetected)
 *
 * Safety rules (a worktree is removed only when ALL hold):
 *   - it lives under .claude/worktrees/ (or the legacy vectura-worktrees/), not the main tree
 *   - it is not locked, not the current directory, and has no live session heartbeat
 *   - `git status --porcelain` is empty (nothing uncommitted or untracked)
 *   - its branch tip is an ancestor of origin/main, OR equals the head of a merged PR
 * Anything else is reported as "kept" with the reason. Never force-deletes unmerged work.
 */
'use strict';
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const args = new Set(process.argv.slice(2));
const APPLY = args.has('--apply');
const QUIET = args.has('--quiet');
const USE_GH = !args.has('--no-gh');
const SESSION_TTL_S = 1800;
const SCRATCH_MAX_AGE_DAYS = 7;

const sh = (cmd, a, opts = {}) => {
  try {
    return execFileSync(cmd, a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], ...opts }).trim();
  } catch (e) {
    return null;
  }
};
const git = (a, cwd) => sh('git', a, cwd ? { cwd } : {});

const common = git(['rev-parse', '--git-common-dir']);
if (!common) process.exit(0);
const mainRoot = path.dirname(path.resolve(common));
const cwd = fs.realpathSync(process.cwd());
const lines = [];
const log = (s) => lines.push(s);

// ---- merged-PR heads (covers squash merges) ----
const mergedHeads = new Map(); // branch -> Set(headOid)
if (USE_GH && sh('gh', ['--version'])) {
  const out = sh('gh', ['pr', 'list', '--state', 'merged', '--limit', '300', '--json', 'headRefName,headRefOid'], { cwd: mainRoot });
  try {
    for (const pr of JSON.parse(out || '[]')) {
      if (!mergedHeads.has(pr.headRefName)) mergedHeads.set(pr.headRefName, new Set());
      mergedHeads.get(pr.headRefName).add(pr.headRefOid);
    }
  } catch (e) { /* offline: fall back to ancestor check only */ }
}
const baseRef = git(['rev-parse', '--verify', 'origin/main'], mainRoot) ? 'origin/main' : 'main';
const isMerged = (branch, oid) =>
  git(['merge-base', '--is-ancestor', oid, baseRef], mainRoot) !== null ||
  (mergedHeads.get(branch) || new Set()).has(oid);

// ---- live sessions ----
const liveCwds = new Set();
const sessDir = path.join(mainRoot, '.claude', 'active-sessions');
if (fs.existsSync(sessDir)) {
  const now = Math.floor(Date.now() / 1000);
  for (const f of fs.readdirSync(sessDir)) {
    try {
      const [ts, wt] = fs.readFileSync(path.join(sessDir, f), 'utf8').trim().split('\t');
      if (now - Number(ts) <= SESSION_TTL_S && wt) liveCwds.add(wt);
    } catch (e) { /* ignore */ }
  }
}

// ---- worktrees ----
git(['worktree', 'prune'], mainRoot);
const porcelain = git(['worktree', 'list', '--porcelain'], mainRoot) || '';
const removedBranches = new Set();
for (const block of porcelain.split('\n\n')) {
  const f = Object.fromEntries(block.split('\n').map((l) => { const i = l.indexOf(' '); return i < 0 ? [l, ''] : [l.slice(0, i), l.slice(i + 1)]; }));
  const wt = f.worktree;
  if (!wt || path.resolve(wt) === mainRoot) continue;
  const rel = path.relative(mainRoot, wt);
  if (!(rel.startsWith(path.join('.claude', 'worktrees')) || rel.startsWith('vectura-worktrees'))) {
    log(`kept   ${wt}  (outside .claude/worktrees; move it per CLAUDE.md)`);
    continue;
  }
  const branch = (f.branch || '').replace('refs/heads/', '');
  const keep = (why) => log(`kept   ${rel}  [${branch || 'detached'}]  ${why}`);
  if ('locked' in f) { keep('locked'); continue; }
  if (cwd === wt || cwd.startsWith(wt + path.sep)) { keep('current directory'); continue; }
  if ([...liveCwds].some((c) => c === wt || c.startsWith(wt + path.sep))) { keep('live session'); continue; }
  if (!fs.existsSync(wt)) { keep('directory missing (git worktree prune handles it)'); continue; }
  const dirty = git(['status', '--porcelain'], wt);
  if (dirty === null) { keep('git status failed'); continue; }
  if (dirty) { keep(`dirty (${dirty.split('\n').length} paths)`); continue; }
  if (!branch) { keep('detached HEAD'); continue; }
  if (!isMerged(branch, f.HEAD)) { keep('branch not merged'); continue; }
  log(`${APPLY ? 'REMOVED' : 'remove'} ${rel}  [${branch}]  merged`);
  if (APPLY) {
    if (git(['worktree', 'remove', wt], mainRoot) === null) log(`  ! remove failed for ${rel}`);
    else removedBranches.add(branch);
  }
}

// ---- merged local branches (not checked out anywhere) ----
const checkedOut = new Set((git(['worktree', 'list', '--porcelain'], mainRoot) || '').split('\n')
  .filter((l) => l.startsWith('branch ')).map((l) => l.slice(7).replace('refs/heads/', '')));
for (const row of (git(['for-each-ref', '--format=%(refname:short) %(objectname)', 'refs/heads'], mainRoot) || '').split('\n')) {
  const [b, oid] = row.split(' ');
  if (!b || b === 'main' || checkedOut.has(b) && !removedBranches.has(b)) continue;
  if (!isMerged(b, oid)) continue;
  log(`${APPLY ? 'DELETED' : 'delete'} branch ${b}  merged`);
  if (APPLY) git(['branch', '-D', b], mainRoot);
}

// ---- stale scratch output (all gitignored; see CLAUDE.md layout) ----
const SCRATCH = ['.scratch', 'tmp-screens', 'tmp-measure', 'test-results', 'playwright-report', 'playwright-json', 'coverage', '.playwright-mcp', '.x_test'];
const cutoff = Date.now() - SCRATCH_MAX_AGE_DAYS * 864e5;
const newest = (p) => {
  let m = 0;
  const st = fs.statSync(p);
  m = st.mtimeMs;
  if (st.isDirectory()) for (const n of fs.readdirSync(p)) m = Math.max(m, newest(path.join(p, n)));
  return m;
};
for (const name of SCRATCH) {
  const p = path.join(mainRoot, name);
  if (!fs.existsSync(p)) continue;
  try {
    if (newest(p) > cutoff) continue;
    log(`${APPLY ? 'REMOVED' : 'remove'} ${name}/  untouched >${SCRATCH_MAX_AGE_DAYS}d`);
    if (APPLY) fs.rmSync(p, { recursive: true, force: true });
  } catch (e) { /* skip */ }
}

// ---- stray top-level files that belong elsewhere ----
for (const n of fs.readdirSync(mainRoot)) {
  if (/\.(png|jpe?g|gif|webm|mp4)$/i.test(n) || /^_.*\.(svg|mjs)$/.test(n) || /^(tmp|scratch)[-_.]/i.test(n)) {
    if (git(['ls-files', '--error-unmatch', n], mainRoot) === null) log(`stray  ${n}  (repo root: move to .scratch/ or screenshots/<slug>/)`);
  }
}

const acted = lines.some((l) => /^(remove|REMOVED|delete|DELETED|stray)/.test(l));
if (!QUIET || acted) {
  console.log(`[repo-cleanup] ${APPLY ? 'applied' : 'dry run (pass --apply to delete)'}`);
  console.log(lines.length ? lines.join('\n') : '  nothing to do');
}
