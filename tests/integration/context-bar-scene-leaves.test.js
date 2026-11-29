/**
 * Contextual Task Bar — scene tree leaf bars, shadow flyout wording, boolean
 * group shortcut, and About copy (3D review, unit ctxbar).
 *
 * Every test here drives the REAL tree a user builds (Add Layer > 3D Scene).
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const FULL_STACK = {
  includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true,
};
const nextFrames = (ms = 80) => new Promise((r) => setTimeout(r, ms));

describe('Contextual Task Bar — scene leaves, shadows, boolean shortcut', () => {
  let runtime, window, document, app, CB;

  beforeAll(async () => {
    runtime = await loadVecturaRuntime(FULL_STACK);
    ({ window, document } = runtime);
    window.app = new window.Vectura.App();
    app = window.app;
    app.maxHistory = 100000;
    CB = window.Vectura.UI.ContextBar;
    await nextFrames();
  });
  afterAll(() => { runtime?.cleanup?.(); runtime = null; });

  const host = () => CB.getContentHost();
  const outsideClick = () => {
    document.body.dispatchEvent(new window.MouseEvent('pointerdown', { bubbles: true }));
  };
  const clearLayers = () => {
    outsideClick();
    app.engine.layers = [];
    app.renderer.setSelection([], null);
    app.renderer.setSceneSelection(null);
  };
  const buildTree = () => {
    clearLayers();
    const gid = app.engine.addLayer('scene3d');
    const group = app.engine.getLayerById(gid);
    const kids = app.engine.getLayerChildren(gid);
    app.engine.computeAllDisplayGeometry();
    return {
      gid, group,
      objChild: kids.find((l) => l.type === 'object3d'),
      lightChild: kids.find((l) => l.type === 'sceneLight3d'),
      groundChild: kids.find((l) => l.type === 'sceneGround3d'),
    };
  };
  const selectLeaf = (layer) => {
    app.renderer.setSelection([layer.id], layer.id);
    app.renderer.setSceneSelection(null);
    CB.restoreState();
  };
  const selectObject = (gid, child) => {
    app.renderer.setSelection([child.id], child.id);
    app.renderer.setSceneSelection({ layerId: gid, mode: 'object', objectIds: [child.id], faceKeys: [], edgeKeys: [] });
    CB.restoreState();
  };
  const barText = () => host().innerText || host().textContent || '';
  const barLabels = () => Array.from(host().querySelectorAll('button, [role="button"]'))
    .map((b) => (b.getAttribute('aria-label') || b.title || b.textContent || '').trim());
  const pill = (name) => Array.from(host().querySelectorAll('.ctxbar-scene-field'))
    .find((f) => f.getAttribute('aria-label') === name);
  const openFly = () => document.querySelector('.ctxbar-scene-flyout.is-open');
  const rowLabels = (fly) => Array.from(fly.querySelectorAll('.ctxbar-fly-label')).map((n) => n.textContent);
  const rowCtl = (fly, label) => {
    const row = Array.from(fly.querySelectorAll('.ctxbar-fly-row'))
      .find((r) => (r.querySelector('.ctxbar-fly-label') || {}).textContent === label);
    return row ? row.querySelector('.ctxbar-fly-ctl') : null;
  };

  // ── 1. Cast shadow is On / Off ─────────────────────────────────────────
  test('Cast shadow offers only On and Off; Auto (stored null) reads as On', () => {
    const { gid, objChild } = buildTree();
    selectObject(gid, objChild);
    pill('Shadow').click();
    const ctl = rowCtl(openFly(), 'Cast shadow');
    expect(ctl).toBeTruthy();
    const opts = Array.from(ctl.querySelectorAll('[data-value]')).map((b) => b.textContent.trim());
    expect(opts).toEqual(['On', 'Off']);
    const active = ctl.querySelector('.active, [aria-pressed="true"], [aria-checked="true"]');
    expect(active && active.textContent.trim()).toBe('On');
    expect(window.Vectura.CONTEXT_BAR.sceneFlyouts.shadow.castOptions.map((o) => o.label)).toEqual(['On', 'Off']);
  });

  test('Cast shadow Off writes enabled:false, On writes true; stored keys unchanged', () => {
    const { gid, objChild } = buildTree();
    selectObject(gid, objChild);
    pill('Shadow').click();
    rowCtl(openFly(), 'Cast shadow').querySelector('[data-value="off"]').click();
    expect(objChild.params.shadow.enabled).toBe(false);
    rowCtl(openFly(), 'Cast shadow').querySelector('[data-value="on"]').click();
    expect(objChild.params.shadow.enabled).toBe(true);
  });

  test('a stored Off still reads Off', () => {
    const { gid, objChild } = buildTree();
    objChild.params.shadow = { ...(objChild.params.shadow || {}), enabled: false };
    selectObject(gid, objChild);
    pill('Shadow').click();
    const active = rowCtl(openFly(), 'Cast shadow').querySelector('.active, [aria-pressed="true"], [aria-checked="true"]');
    expect(active && active.textContent.trim()).toBe('Off');
  });

  // ── 3. Shadow flyout structure + wording ───────────────────────────────
  test('Shadow flyout separates "This object" from "Scene shadows" and uses panel wording', () => {
    const { gid, objChild } = buildTree();
    selectObject(gid, objChild);
    pill('Shadow').click();
    const fly = openFly();
    const heads = Array.from(fly.querySelectorAll('.ctxbar-fly-subhead')).map((n) => n.textContent);
    expect(heads).toEqual(['This object', 'Scene shadows']);
    // The per-object row sits under "This object"; scene rows sit after "Scene shadows".
    const kids = Array.from(fly.children);
    const iThis = kids.findIndex((n) => n.textContent === 'This object');
    const iScene = kids.findIndex((n) => n.textContent === 'Scene shadows');
    const iCast = kids.findIndex((n) => n.classList.contains('ctxbar-fly-row') && n.textContent.startsWith('Cast shadow'));
    const iMode = kids.findIndex((n) => n.classList.contains('ctxbar-fly-row') && n.textContent.startsWith('Mode'));
    expect(iThis).toBeLessThan(iCast);
    expect(iCast).toBeLessThan(iScene);
    expect(iScene).toBeLessThan(iMode);
    const labels = rowLabels(fly);
    expect(labels).toContain('Line type');
    expect(labels).not.toContain('Style');
    expect(labels).toContain('Objects receive shadows');
    expect(fly.textContent).not.toContain('Fill lines (scene-wide)');
  });

  test('Highlight flyout calls the density row "Highlight density"', () => {
    const { gid, objChild } = buildTree();
    selectObject(gid, objChild);
    pill('Highlight').click();
    const fly = openFly();
    const sel = rowCtl(fly, 'Treatment').querySelector('select');
    sel.value = 'thin';
    sel.dispatchEvent(new window.Event('change', { bubbles: true }));
    const labels = rowLabels(openFly());
    expect(labels).toContain('Highlight density');
    expect(labels).not.toContain('Strength');
  });

  // ── 5. pen inherit wording ─────────────────────────────────────────────
  test('every "inherit pen" option reads "Same as layer"', () => {
    const F = window.Vectura.CONTEXT_BAR.sceneFlyouts;
    [F.style.pen, F.style.borderPen, F.shadow.pen, F.highlight.pen, F.xray.pen]
      .forEach((p) => expect(p.inherit).toBe('Same as layer'));
  });

  // ── 2. leaf bars ───────────────────────────────────────────────────────
  test('Light / Ground leaf bars use friendly names and hide Presets, Randomize and Expand', () => {
    const { lightChild, groundChild } = buildTree();
    selectLeaf(lightChild);
    expect(barText()).toContain('Light');
    expect(barText()).not.toMatch(/Scene Light3d|Light3d/);
    ['Presets', 'Expand', 'Randomize'].forEach((w) => expect(barLabels().join('|')).not.toContain(w));
    selectLeaf(groundChild);
    expect(barText()).toContain('Ground');
    expect(barText()).not.toMatch(/Ground3d/);
    ['Presets', 'Expand', 'Randomize'].forEach((w) => expect(barLabels().join('|')).not.toContain(w));
  });

  test('Object leaf (no scene selection) is titled "Object" with no bake/randomize verbs', () => {
    const { objChild } = buildTree();
    selectLeaf(objChild);
    expect(barText()).not.toMatch(/Object3d/);
    expect(barText()).toContain('Object');
    ['Presets', 'Expand', 'Randomize'].forEach((w) => expect(barLabels().join('|')).not.toContain(w));
  });

  test('Scene group bar is titled "3D Scene" and Ungroup is not the first action', () => {
    const { group } = buildTree();
    app.renderer.setSelection([group.id], group.id);
    app.renderer.setSceneSelection(null);
    CB.restoreState();
    expect(CB.getContext().kind).toBe('group');
    expect(barText()).toContain('3D Scene');
    const buttons = Array.from(host().querySelectorAll('button')).map((b) => (b.getAttribute('aria-label') || b.textContent).trim());
    expect(buttons[0]).not.toMatch(/Ungroup/);
  });

  test('Scene group "Add" menu adds a shape to the scene', () => {
    const { group } = buildTree();
    app.renderer.setSelection([group.id], group.id);
    app.renderer.setSceneSelection(null);
    CB.restoreState();
    const field = host().querySelector('.ctxbar-scene-add-field');
    expect(field).toBeTruthy();
    field.click();
    const before = app.engine.getLayerChildren(group.id).filter((l) => l.type === 'object3d').length;
    const row = Array.from(host().querySelectorAll('.ctxbar-menu-item')).find((b) => b.textContent === 'Torus');
    expect(row).toBeTruthy();
    row.click();
    expect(app.engine.getLayerChildren(group.id).filter((l) => l.type === 'object3d').length).toBe(before + 1);
  });

  test('Boolean group bar is titled "Boolean group"', () => {
    const { gid } = buildTree();
    const bg = new window.Vectura.Layer('bool-x', 'booleanGroup3d', 'Boolean 09');
    bg.isGroup = true; bg.containerRole = 'boolean'; bg.parentId = gid;
    app.engine.layers.push(bg);
    app.renderer.setSelection([bg.id], bg.id);
    app.renderer.setSceneSelection(null);
    CB.restoreState();
    expect(barText()).toContain('Boolean group');
    expect(barText()).not.toMatch(/Boolean Group3d|Group3d/);
  });

  // ── 4. Style flyout: summary + disclosure ──────────────────────────────
  test('Style flyout shows a one-line Fill Style summary; the full text sits behind (i)', () => {
    const { gid, objChild } = buildTree();
    selectObject(gid, objChild);
    app.renderer.setSceneObjectStyle(gid, [objChild.id], { mapper: 'hatch' });
    CB.restoreState();
    pill('Style').click();
    const fly = openFly();
    const notes = Array.from(fly.querySelectorAll(':scope > .ctxbar-fly-note')).map((n) => n.textContent);
    expect(notes.length).toBeGreaterThan(0);
    // A full first sentence, not a fragment like "Parallel hatching — The default."
    expect(notes[0]).toContain('The shipped default');
    expect(notes.every((t) => t.length <= 220)).toBe(true);
    const info = fly.querySelector('.ctxbar-fly-lawinfo');
    expect(info).toBeTruthy();
    expect(info.textContent).toContain('Rung detail');
  });

  // ── icon-only pills ────────────────────────────────────────────────────
  test('icon-only pills carry both an accessible name and a tooltip', () => {
    const { gid, objChild } = buildTree();
    selectObject(gid, objChild);
    ['Shape', 'Style', 'Shadow', 'Highlight', 'X-ray'].forEach((n) => {
      const f = Array.from(host().querySelectorAll('.ctxbar-text-field')).find((x) => x.getAttribute('aria-label') === n);
      expect(f).toBeTruthy();
      expect((f.title || '').length).toBeGreaterThan(0);
    });
    const unlabeled = Array.from(host().querySelectorAll('button, [role="button"]'))
      .filter((b) => !(b.getAttribute('aria-label') || b.textContent.trim()));
    expect(unlabeled.length).toBe(0);
  });

  // ── 6. Create boolean group ────────────────────────────────────────────
  test('two selected objects → "Create boolean group" builds a booleanGroup3d like the Layers menu', () => {
    const { gid, objChild } = buildTree();
    const second = app.engine.getLayerById(app.engine.addObjectToScene(gid, 'sphere'));
    app.engine.computeAllDisplayGeometry();
    app.renderer.setSelection([objChild.id, second.id], objChild.id);
    app.renderer.setSceneSelection({ layerId: gid, mode: 'object', objectIds: [objChild.id, second.id], faceKeys: [], edgeKeys: [] });
    CB.restoreState();
    const btn = Array.from(host().querySelectorAll('button')).find((b) => b.getAttribute('aria-label') === 'Create boolean group');
    expect(btn).toBeTruthy();
    btn.click();
    const bg = app.engine.layers.find((l) => l.type === 'booleanGroup3d');
    expect(bg).toBeTruthy();
    expect(app.engine.getLayerById(objChild.id).parentId).toBe(bg.id);
    expect(app.engine.getLayerById(second.id).parentId).toBe(bg.id);
  });

  test('a single selected object offers no "Create boolean group"', () => {
    const { gid, objChild } = buildTree();
    selectObject(gid, objChild);
    expect(barLabels()).not.toContain('Create boolean group');
  });

  // ── 7. About copy ──────────────────────────────────────────────────────
  test('About copy exists for every scene type', () => {
    const D = window.Vectura.DESCRIPTIONS;
    ['scene3d', 'object3d', 'sceneLight3d', 'sceneGround3d', 'booleanGroup3d'].forEach((k) => {
      expect(typeof D[k]).toBe('string');
      expect(D[k].length).toBeGreaterThan(40);
      expect(D[k]).not.toMatch(/No description/);
    });
  });

  // ── keyboard + Add menu behavior (review fixes) ────────────────────────
  const key = (el, k) => el.dispatchEvent(new window.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  const selectSceneGroup = (group) => {
    app.renderer.setSelection([group.id], group.id);
    app.renderer.setSceneSelection(null);
    CB.restoreState();
  };

  test('Add menu is keyboard operable: Enter opens and focuses the first item; arrows move; Escape closes and refocuses', () => {
    const { group } = buildTree();
    selectSceneGroup(group);
    const field = host().querySelector('.ctxbar-scene-add-field');
    document.body.appendChild(host().closest('.ctxbar') || host());
    key(field, 'Enter');
    expect(field.getAttribute('aria-expanded')).toBe('true');
    const rows = Array.from(host().querySelectorAll('.ctxbar-algo-flyout.is-open .ctxbar-menu-item'));
    expect(document.activeElement).toBe(rows[0]);
    key(rows[0], 'ArrowDown');
    expect(document.activeElement).toBe(rows[1]);
    key(rows[1], 'End');
    expect(document.activeElement).toBe(rows[rows.length - 1]);
    key(rows[rows.length - 1], 'Home');
    expect(document.activeElement).toBe(rows[0]);
    key(rows[0], 'Escape');
    expect(field.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(field);
    key(field, ' ');
    expect(field.getAttribute('aria-expanded')).toBe('true');
  });

  test('Add menu leads with Light then Ground, shapes after; "Add ground" reflects the current scene', () => {
    const { group, groundChild } = buildTree();
    selectSceneGroup(group);
    const field = host().querySelector('.ctxbar-scene-add-field');
    const labels = () => Array.from(host().querySelectorAll('.ctxbar-algo-flyout .ctxbar-align-group-label')).map((n) => n.textContent);
    field.click();
    expect(labels()).toEqual(['Light', 'Shape']); // ground already exists
    field.click();
    app.engine.removeLayer ? app.engine.removeLayer(groundChild.id) : (app.engine.layers = app.engine.layers.filter((l) => l.id !== groundChild.id));
    field.click();
    expect(labels()).toEqual(['Light', 'Ground', 'Shape']);
  });

  test('legacy monolith scene3d layer has no Expand', () => {
    clearLayers();
    const scene = new window.Vectura.Layer('mono-x', 'scene3d', 'Scene');
    app.engine.layers.push(scene);
    app.renderer.setSelection([scene.id], scene.id);
    app.renderer.setSceneSelection(null);
    CB.restoreState();
    expect(barLabels().join('|')).not.toContain('Expand');
  });

  test('leaf title chip names the layer after the type', () => {
    const { lightChild } = buildTree();
    lightChild.name = 'Key lamp';
    selectLeaf(lightChild);
    expect(barText()).toContain('Light · Key lamp');
  });

  test('no British "greyed" in the config copy', () => {
    const C = window.Vectura.SCENE_FILL_STYLES;
    expect(C.MONO_CONTOUR_NOTE).not.toMatch(/greyed/);
    expect(C.FACETED_NOTE).not.toMatch(/greyed/);
  });
});
