const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const wait = (ms = 80) => new Promise((r) => setTimeout(r, ms));
const FULL = { includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true };

/*
 * F2: the Noise Rack (Source racks and the rack inside Noise displace) uses the Mirror design system:
 * a stack with a count badge, StackRow rows (eye + trash), a dashed "+ Add noise", paired two-column
 * sliders, no duplicated value readouts, icon Reset / Randomize, a Jitter-style Seed row, one label
 * vocabulary, and a live canvas preview while a Source-rack Angle dial drags (P3-8).
 */
describe('Noise rack: Mirror design system (F2)', () => {
  let runtime; let win; let doc; let app;

  afterEach(() => { try { app.ui.effects && app.ui.effects.dispose && app.ui.effects.dispose(); } catch (_) {} runtime?.cleanup?.(); runtime = null; });

  const boot = async (algo = 'wavetable') => {
    runtime = await loadVecturaRuntime(FULL);
    win = runtime.window; doc = win.document;
    win.app = new win.Vectura.App();
    await wait();
    app = win.app;
    const id = app.engine.addLayer(algo);
    app.engine.activeLayerId = id;
    app.renderer.setSelection([id], id);
    app.ui.renderLayers();
    app.ui.buildControls();
    return id;
  };
  const rackEl = () => doc.querySelector('#dynamic-controls .noise-list');
  const labelsOf = (root) => Array.from(root.querySelectorAll('.control-label')).map((e) => e.textContent.trim());
  const noise0 = (id) => app.engine.getLayerById(id).params.noises[0];

  describe('Source rack (wavetable)', () => {
    test('stack frame: NOISE STACK + count, StackRow per layer (eye, trash, no lock), dashed Add noise', async () => {
      await boot();
      const r = rackEl();
      expect(r.classList.contains('vx-stack')).toBe(true);
      expect(r.querySelector('.vx-stack-hdr .vx-stack-lbl').textContent).toMatch(/Noise stack|NOISE STACK/i);
      expect(r.querySelector('.vx-stack-count').textContent.trim()).toBe(String(app.engine.getActiveLayer().params.noises.length));
      const row = r.querySelector('.vx-row');
      expect(row).toBeTruthy();
      expect(row.querySelector('.vx-row-thumb svg')).toBeTruthy();
      expect(row.querySelector('[data-act="toggle"]')).toBeTruthy();
      expect(row.querySelector('[data-act="delete"]')).toBeTruthy();
      expect(row.querySelector('[data-act="lock"]')).toBeFalsy();
      expect(row.querySelector('input[type="checkbox"]')).toBeFalsy();
      const add = r.querySelector('.noise-add');
      expect(add.classList.contains('vx-stack-add')).toBe(true);
      expect(add.textContent.trim()).toBe('Add noise');
      const n = r.querySelectorAll('.noise-card').length;
      add.click();
      expect(rackEl().querySelectorAll('.noise-card').length).toBe(n + 1);
    });

    test('eye toggles enabled with one history step; trash deletes (never the last one)', async () => {
      const id = await boot();
      rackEl().querySelector('.noise-add').click();
      const h0 = app.history.length;
      rackEl().querySelectorAll('.noise-card')[1].querySelector('[data-act="toggle"]').click();
      expect(app.engine.getLayerById(id).params.noises[1].enabled).toBe(false);
      expect(app.history.length - h0).toBe(1);
      rackEl().querySelectorAll('.noise-card')[1].querySelector('.noise-delete').click();
      expect(app.engine.getLayerById(id).params.noises).toHaveLength(1);
    });

    test('related values share a two-column row; one label vocabulary; selects show no second value label', async () => {
      await boot();
      // Blend mode shows from the second noise on (the first has nothing to combine with), so add one.
      rackEl().querySelector('.noise-add').click();
      const r = rackEl();
      const pairOf = (label) => {
        const l = Array.from(r.querySelectorAll('.vx-paired .control-label')).find((e) => e.textContent.trim() === label);
        return l ? Array.from(l.closest('.vx-paired').querySelectorAll('.control-label')).map((e) => e.textContent.trim()) : null;
      };
      expect(pairOf('Amplitude')).toEqual(['Amplitude', 'Zoom']);
      expect(pairOf('X shift')).toEqual(['X shift', 'Y shift']);
      const all = labelsOf(r);
      ['Noise Amplitude', 'Noise Zoom', 'Noise X-Shift', 'Noise Y-Shift', 'Noise Angle'].forEach((old) => expect(all).not.toContain(old));
      expect(all).toEqual(expect.arrayContaining(['Angle', 'Blend mode', 'Tile mode', 'Frequency']));
      const blend = Array.from(r.querySelectorAll('.noise-control')).find((c) => c.querySelector('.control-label')?.textContent.trim() === 'Blend mode');
      expect(blend.querySelector('select')).toBeTruthy();
      expect(blend.querySelector('.font-mono')).toBeFalsy();
      expect(blend.querySelector('.text-vectura-accent')).toBeFalsy();
    });

    test('Reset and Randomize are the shared icon buttons (dice like Jitter)', async () => {
      const id = await boot();
      const reset = rackEl().querySelector('.noise-reset');
      const rand = rackEl().querySelector('.noise-rand');
      [reset, rand].forEach((b) => { expect(b.classList.contains('vx-icon-btn')).toBe(true); expect(b.textContent.trim()).toBe(''); expect(b.getAttribute('aria-label')).toBeTruthy(); });
      expect(rand.querySelectorAll('svg circle').length).toBe(3);
      const before = JSON.stringify(noise0(id));
      rand.click();
      expect(JSON.stringify(noise0(id))).not.toBe(before);
    });

    test('Seed (seeded types) is the Jitter seed row: slider, value box, dice that rolls a new seed', async () => {
      const id = await boot();
      noise0(id).type = 'perlin';
      app.ui.buildControls();
      const seedCtl = rackEl().querySelector('.noise-control--seed');
      expect(seedCtl).toBeTruthy();
      expect(seedCtl.querySelector('.control-label').textContent.trim()).toBe('Seed');
      expect(seedCtl.querySelector('.slider-val')).toBeTruthy();
      const dice = seedCtl.querySelector('.fx-seed-dice');
      const h0 = app.history.length;
      const before = noise0(id).seed;
      for (let i = 0; i < 6 && noise0(id).seed === before; i += 1) dice.click();
      expect(noise0(id).seed).not.toBe(before);
      expect(app.history.length).toBeGreaterThan(h0);
    });

    test('P3-8: dragging the Noise Angle dial previews on the canvas (value written, preview regen, one undo step)', async () => {
      const id = await boot();
      const ctrl = Array.from(rackEl().querySelectorAll('.noise-control')).find((c) => c.querySelector('.mp-dial'));
      const range = ctrl.querySelector('input[type="range"][data-param="angle"]');
      const regens = [];
      const origRegen = app.regen.bind(app);
      app.regen = (o) => { regens.push(o || {}); return origRegen(o); };
      let pushes = 0;
      const origPush = app.pushHistory.bind(app);
      app.pushHistory = (...a) => { pushes += 1; return origPush(...a); };
      range.value = '41';
      range.dispatchEvent(new win.Event('input', { bubbles: true }));
      await new Promise((r) => win.requestAnimationFrame(() => r()));
      expect(Number(noise0(id).angle)).toBe(41);
      expect(regens.some((o) => o.preview === true)).toBe(true);
      range.value = '57';
      range.dispatchEvent(new win.Event('input', { bubbles: true }));
      range.dispatchEvent(new win.Event('change', { bubbles: true }));
      app.regen = origRegen; app.pushHistory = origPush;
      expect(Number(noise0(id).angle)).toBe(57);
      expect(regens[regens.length - 1].preview).toBeFalsy();
      expect(pushes).toBe(1);
    });
  });

  describe('Rack inside Noise displace', () => {
    test('same frame and vocabulary; Frequency/Octaves and Lacunarity/Gain pair up; framed as one Noise field', async () => {
      const id = await boot('harmonograph');
      app.ui.effects.run('add', { ownerIds: [id], type: 'noise' });
      await wait();
      const eid = app.engine.getLayerById(id).effects[0].id;
      doc.getElementById('fx-tab-effects').click();
      app.ui.effects.select(id, eid);
      await wait();
      const r = doc.querySelector('#left-section-effects .fx-noise-rack .noise-list');
      expect(r.querySelector('.vx-stack-lbl').textContent).toMatch(/Noise field/i);
      expect(r.querySelector('.noise-add').classList.contains('vx-stack-add')).toBe(true);
      const groups = Array.from(r.querySelectorAll('.vx-paired')).map((p) => Array.from(p.querySelectorAll('.control-label')).map((e) => e.textContent.trim()).join('|'));
      expect(groups).toEqual(expect.arrayContaining(['Amplitude|Zoom', 'Frequency|Octaves', 'Lacunarity|Gain', 'X shift|Y shift']));
      // Tile mode matters for the Image type only in Noise displace (w5 relevance), so a simplex noise hides it.
      const tile = Array.from(r.querySelectorAll('.noise-control')).find((c) => c.querySelector('.control-label')?.textContent.trim() === 'Tile mode');
      expect(tile).toBeUndefined();
    });
  });
});
