const fs = require('fs');
const path = require('path');

// The Generator pane header shows one version badge, kept in step with package.json by
// `npm run version:sync`. A stale second badge (V.1.5.70) survived several merges because
// the sync script only rewrites the first match.
describe('Generator pane version badge', () => {
  it('index.html has exactly one badge and it matches package.json', () => {
    const root = path.resolve(__dirname, '../..');
    const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    const { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
    const badges = [...html.matchAll(/<span class="pane-meta text-\[11px\] text-vectura-muted">V\.([^<]+)<\/span>/g)]
      .map((m) => m[1]);
    expect(badges).toEqual([version]);
  });
});
