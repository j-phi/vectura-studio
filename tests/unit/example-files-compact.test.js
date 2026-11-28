/**
 * Bundled example .vectura files must stay deployable (Cloudflare caps static assets at 25 MiB
 * per file) and must use ImageCodec's compact image form. Legacy saves wrote every RGBA byte as a
 * JSON number and kept images no layer referenced, which made rain-nice-silhouette 81 MB.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const EXAMPLES = path.join(ROOT, 'examples');
const MAX_BYTES = 25 * 1024 * 1024;

const files = fs.readdirSync(EXAMPLES).filter((f) => f.endsWith('.vectura')).sort();

describe('bundled example files', () => {
  it('finds example files', () => {
    expect(files.length).toBeGreaterThan(0);
  });

  describe.each(files)('%s', (file) => {
    const full = path.join(EXAMPLES, file);

    it('is under the 25 MiB per-file deploy limit', () => {
      expect(fs.statSync(full).size).toBeLessThan(MAX_BYTES);
    });

    it('stores images compactly and only keeps images the document references', () => {
      const doc = JSON.parse(fs.readFileSync(full, 'utf8'));
      const images = doc.images || {};
      const state = JSON.stringify(doc.state || {});
      Object.entries(images).forEach(([id, img]) => {
        expect(Array.isArray(img.data), `${id} uses legacy number-array pixels`).toBe(false);
        expect(state.includes(id), `${id} is not referenced by any layer`).toBe(true);
      });
    });
  });
});
