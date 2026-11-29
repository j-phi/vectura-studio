/**
 * Cloudflare deploy build (scripts/build-dist.sh -> wrangler.jsonc assets.directory).
 * The build copies the no-build runtime tree; every asset must stay under Cloudflare's
 * 25 MiB per-file cap, and wrangler must serve the directory the build writes.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const MAX_BYTES = 25 * 1024 * 1024;

const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));

describe('build-dist (Cloudflare static assets)', () => {
  let out;
  let files;

  beforeAll(() => {
    out = fs.mkdtempSync(path.join(os.tmpdir(), 'vectura-dist-'));
    execFileSync('bash', [path.join(ROOT, 'scripts/build-dist.sh')], {
      cwd: ROOT, env: { ...process.env, DIST_DIR: out }, stdio: 'pipe',
    });
    files = walk(out);
  });

  afterAll(() => { if (out) fs.rmSync(out, { recursive: true, force: true }); });

  it('ships the app shell and the runtime tree it loads', () => {
    ['index.html', 'src/main.js', 'src/config/version.js', 'assets'].forEach((p) => {
      expect(fs.existsSync(path.join(out, p)), p).toBe(true);
    });
    const scriptSrcs = [...fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8')
      .matchAll(/<script[^>]+src="\.?\/?(src\/[^"?#]+)/g)].map((m) => m[1]);
    expect(scriptSrcs.length).toBeGreaterThan(0);
    scriptSrcs.forEach((src) => expect(fs.existsSync(path.join(out, src)), src).toBe(true));
  });

  it('keeps every asset under the 25 MiB per-file limit and leaves dev-only trees out', () => {
    files.forEach((f) => expect(fs.statSync(f).size, f).toBeLessThan(MAX_BYTES));
    ['node_modules', 'tests', 'docs', '.git', 'graphify-out'].forEach((d) => {
      expect(fs.existsSync(path.join(out, d)), d).toBe(false);
    });
  });

  it('is the directory wrangler serves', () => {
    const cfg = fs.readFileSync(path.join(ROOT, 'wrangler.jsonc'), 'utf8');
    expect(cfg).toMatch(/"directory"\s*:\s*"\.\/dist"/);
    expect(fs.readFileSync(path.join(ROOT, 'scripts/build-dist.sh'), 'utf8')).toMatch(/DIST="\$\{DIST_DIR:-dist\}"/);
  });
});
