/*
 * w3-effect-icons: every registered effect type resolves to its own picker drawing (UI.EffectThumb.sample).
 * A type with subtypes (Mirror) needs one per subtype. No drawing may be empty (the empty-card fallback)
 * and no two types (or subtypes) may share a drawing. New effect types must ship a drawing to pass.
 */
const fs = require('fs');
const path = require('path');
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

describe('effect type icons (picker drawings)', () => {
  let rt; let win;
  beforeAll(async () => {
    rt = await loadVecturaRuntime();
    win = rt.window;
    win.eval(fs.readFileSync(path.resolve(__dirname, '../../src/ui/effects/effect-thumb.js'), 'utf8'));
  });
  afterAll(() => rt.cleanup());

  const ids = () => {
    const E = win.Vectura.Effects;
    const out = [];
    E.types().forEach((t) => {
      const subs = (E.get(t).subtypes || []).map((s) => s.id);
      if (subs.length) subs.forEach((s) => out.push(`${t}:${s}`));
      else out.push(t);
    });
    return out;
  };
  const draw = (id) => { const [t, s] = id.split(':'); return win.Vectura.UI.EffectThumb.sample(t, s); };

  test('the registry has the wave 2 types loaded (guards against an empty list passing)', () => {
    const types = win.Vectura.Effects.types();
    ['warp', 'lens', 'roughen', 'imageoverlay', 'shatter', 'split', 'linefilter'].forEach((t) => expect(types).toContain(t));
  });

  test('the registry has the wave 3 types loaded, so their drawings are checked', () => {
    const types = win.Vectura.Effects.types();
    ['linestyle', 'ribbon', 'followpath', 'duplicator'].forEach((t) => expect(types).toContain(t));
  });

  test('every registered effect type resolves to a dedicated drawing, not the empty fallback', () => {
    const missing = ids().filter((id) => !/^<svg[^>]*viewBox="0 0 64 40"/.test(draw(id) || ''));
    expect(missing).toEqual([]);
  });

  test('no two effect types share a drawing', () => {
    const all = ids();
    const seen = new Map();
    const dupes = [];
    all.forEach((id) => { const d = draw(id); if (seen.has(d)) dupes.push(`${seen.get(d)}=${id}`); else seen.set(d, id); });
    expect(dupes).toEqual([]);
  });

  test('every Add-effect menu item resolves to a drawing', () => {
    const U = win.Vectura.EFFECTS_UI;
    const missing = [];
    U.categories.forEach((c) => c.items.forEach((id) => { if (!draw(id)) missing.push(id); }));
    expect(missing).toEqual([]);
  });
});
