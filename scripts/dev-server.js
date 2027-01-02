#!/usr/bin/env node
// Tiny zero-dependency static file server for Playwright e2e tests.
// Replaces `python3 -m http.server`, which is single-threaded and cannot
// keep up with concurrent petalis-profile JSON fetches from parallel workers.
// Node's http module is async/non-blocking, so concurrent requests are served
// without head-of-line blocking on a single thread.

const http = require('http');
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');
const { loadOfflineAssets } = require('./lib/offline-assets');

const ROOT = path.resolve(__dirname, '..');
const PORT = Number(process.argv[2] || process.env.PORT || 4173);
const HOST = '127.0.0.1';

const MIME = {
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

// Set only by playwright.config.js (see scripts/lib/offline-assets.js). Null for a normal run.
let offline = null;

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', ...headers });
  res.end(body);
}

const server = http.createServer((req, res) => {
  const started = Date.now();
  const finish = (status) => {
    process.stdout.write(`${req.method} ${req.url} ${status} ${Date.now() - started}ms\n`);
  };

  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, `http://${HOST}:${PORT}`).pathname || '/');
  } catch {
    send(res, 400, 'Bad Request');
    return finish(400);
  }
  if (pathname.endsWith('/')) pathname += 'index.html';

  // Dev-mode bundle trigger — spawned by the browser after a repo preset write.
  if (pathname === '/api/bundle-presets') {
    const corsHeaders = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    };
    if (req.method === 'OPTIONS') {
      res.writeHead(204, corsHeaders);
      res.end();
      return finish(204);
    }
    if (req.method === 'POST') {
      const cmd = 'node scripts/build-user-presets.js && node scripts/build-user-wallpaper-recipes.js';
      exec(cmd, { cwd: ROOT }, (err, _stdout, stderr) => {
        if (err) {
          process.stdout.write(`bundle-presets FAILED: ${(stderr || err.message).trim()}\n`);
          send(res, 500, JSON.stringify({ ok: false, error: stderr || err.message }), {
            'Content-Type': 'application/json; charset=utf-8', ...corsHeaders,
          });
          return finish(500);
        }
        process.stdout.write('bundle-presets OK\n');
        send(res, 200, JSON.stringify({ ok: true }), {
          'Content-Type': 'application/json; charset=utf-8', ...corsHeaders,
        });
        finish(200);
      });
      return;
    }
  }

  const vendored = offline && offline.files.get(pathname);
  if (vendored) {
    send(res, 200, vendored.body, { 'Content-Type': vendored.type, 'Content-Length': vendored.body.length });
    return finish(200);
  }

  const resolved = path.resolve(ROOT, '.' + pathname);
  if (resolved !== ROOT && !resolved.startsWith(ROOT + path.sep)) {
    send(res, 403, 'Forbidden');
    return finish(403);
  }

  fs.stat(resolved, (err, stat) => {
    if (err || !stat.isFile()) {
      send(res, 404, 'Not Found');
      return finish(404);
    }
    const ext = path.extname(resolved).toLowerCase();
    const type = MIME[ext] || 'application/octet-stream';
    if (offline && ext === '.html') {
      fs.readFile(resolved, 'utf8', (readError, html) => {
        if (readError) {
          send(res, 500, 'Read Error');
          return finish(500);
        }
        const body = Buffer.from(offline.rewrite(html));
        send(res, 200, body, { 'Content-Type': type, 'Content-Length': body.length });
        finish(200);
      });
      return;
    }
    const range = req.headers.range;
    if (range && /^bytes=\d*-\d*$/.test(range)) {
      const [s, e] = range.replace('bytes=', '').split('-');
      const start = s ? parseInt(s, 10) : 0;
      const end = e ? parseInt(e, 10) : stat.size - 1;
      if (start > end || end >= stat.size) {
        send(res, 416, 'Range Not Satisfiable', { 'Content-Range': `bytes */${stat.size}` });
        return finish(416);
      }
      res.writeHead(206, {
        'Content-Type': type,
        'Content-Length': end - start + 1,
        'Content-Range': `bytes ${start}-${end}/${stat.size}`,
        'Accept-Ranges': 'bytes',
      });
      fs.createReadStream(resolved, { start, end }).pipe(res).on('close', () => finish(206));
      return;
    }
    res.writeHead(200, {
      'Content-Type': type,
      'Content-Length': stat.size,
      'Accept-Ranges': 'bytes',
    });
    fs.createReadStream(resolved).pipe(res).on('close', () => finish(200));
  });
});

async function start() {
  if (process.env.VECTURA_OFFLINE_ASSETS === '1') {
    offline = await loadOfflineAssets(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'));
  }
  server.listen(PORT, HOST, () => {
    process.stdout.write(`dev-server listening on http://${HOST}:${PORT} (root: ${ROOT})\n`);
  });
}

start().catch((error) => {
  process.stderr.write(`dev-server: ${error.message}\n`);
  process.exit(1);
});

// Stay alive through Playwright's test-timeout SIGTERM signals. Playwright
// sends SIGTERM to child processes on test timeout cleanup; without this the
// server dies before the retry attempt can reconnect.
process.on('SIGTERM', () => {
  server.close(() => process.exit(0));
});
