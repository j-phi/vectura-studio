/**
 * Radial menu overlay: slice rendering, hold-mode angle/ring mapping, dead
 * zone, keyboard, click mode, viewport clamp, single instance, cleanup.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

describe('UI.overlays.RadialMenu', () => {
  let runtime; let win; let doc; let RM;

  beforeAll(async () => {
    runtime = await loadVecturaRuntime({ useIndexHtml: true });
    win = runtime.window; doc = win.document;
    RM = win.Vectura.UI.overlays.RadialMenu;
    win.innerWidth = 1000; win.innerHeight = 800;
  });
  afterAll(() => runtime.cleanup());
  afterEach(() => { doc.querySelectorAll('.radial-menu').forEach((n) => n.remove()); });

  const mk = (n) => Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}`, label: `Pen ${i + 1}`, color: '#ff0000', width: 0.5 }));
  const key = (k) => doc.dispatchEvent(new win.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  const ptr = (type, target, x, y) => target.dispatchEvent(new win.MouseEvent(type, { clientX: x, clientY: y, bubbles: true, cancelable: true }));
  // Point at angle (deg, 0 = up, clockwise) and distance from centre (500, 400).
  const at = (deg, d) => [500 + d * Math.sin((deg * Math.PI) / 180), 400 - d * Math.cos((deg * Math.PI) / 180)];
  const open = (n, extra = {}) => {
    const calls = { sel: [], cancel: 0 };
    const h = RM.open({ x: 500, y: 400, items: mk(n), onSelect: (id) => calls.sel.push(id), onCancel: () => { calls.cancel += 1; }, centerLabel: 'Pen 1', activeId: 'p2', ...extra });
    return { h, calls };
  };

  test('renders one slice per item with a11y roles and active marker', () => {
    const { h } = open(8);
    expect(h.el.getAttribute('role')).toBe('menu');
    const slices = h.el.querySelectorAll('[role="menuitemradio"]');
    expect(slices.length).toBe(8);
    expect(slices[1].getAttribute('aria-checked')).toBe('true');
    expect(slices[0].getAttribute('aria-checked')).toBe('false');
    expect(slices[0].getAttribute('aria-label')).toBe('Pen 1');
    expect(h.isOpen()).toBe(true);
  });

  test('hold mode: angle maps to slice, commit selects', () => {
    const { h, calls } = open(8);
    h.updatePointer(...at(90, 80)); // slice index 2
    h.commit();
    expect(calls.sel).toEqual(['p3']);
    expect(h.isOpen()).toBe(false);
  });

  test('own pointermove drives highlight without caller forwarding', () => {
    const { h, calls } = open(4);
    ptr('pointermove', doc.body, ...at(180, 80));
    h.commit();
    expect(calls.sel).toEqual(['p3']);
  });

  test('dead zone cancels', () => {
    const { h, calls } = open(8);
    h.updatePointer(...at(90, 80));
    h.updatePointer(505, 402);
    h.commit();
    expect(calls.sel).toEqual([]);
    expect(calls.cancel).toBe(1);
  });

  test('outer ring chosen by distance; >24 gives More', () => {
    const { h, calls } = open(16);
    h.updatePointer(...at(0, 160));
    h.commit();
    expect(calls.sel).toEqual(['p13']);
    const b = open(30);
    expect(b.h.el.querySelectorAll('[role="menuitemradio"]').length).toBe(24);
    b.h.updatePointer(...at(-30, 160));
    b.h.commit();
    expect(b.calls.sel).toEqual(['__more__']);
  });

  test('digit selects, Esc cancels, Enter selects highlighted', () => {
    let r = open(6);
    key('3');
    expect(r.calls.sel).toEqual(['p3']);
    r = open(6);
    key('Escape');
    expect(r.calls.cancel).toBe(1);
    r = open(6);
    key('ArrowRight'); key('ArrowRight'); key('Enter');
    expect(r.calls.sel).toEqual(['p2']);
  });

  test('click mode: slice selects, outside and centre cancel', () => {
    let r = open(6);
    ptr('click', r.h.el.querySelectorAll('[role="menuitemradio"]')[4], 0, 0);
    expect(r.calls.sel).toEqual(['p5']);
    r = open(6);
    ptr('pointerdown', doc.body, 5, 5);
    expect(r.calls.cancel).toBe(1);
    r = open(6);
    ptr('click', r.h.el.querySelector('.radial-menu__center circle'), 0, 0);
    expect(r.calls.cancel).toBe(1);
    expect(r.calls.sel).toEqual([]);
  });

  test('centre is clamped inside the viewport', () => {
    const { h } = open(12, { x: 2, y: 2 });
    expect(parseFloat(h.el.style.left)).toBeGreaterThanOrEqual(0);
    expect(parseFloat(h.el.style.top)).toBeGreaterThanOrEqual(0);
    const { h: h2 } = open(12, { x: 5000, y: 5000 });
    expect(parseFloat(h2.el.style.left) + parseFloat(h2.el.style.width)).toBeLessThanOrEqual(1000);
    expect(parseFloat(h2.el.style.top) + parseFloat(h2.el.style.height)).toBeLessThanOrEqual(800);
  });

  test('only one menu at a time; close is idempotent and removes listeners', () => {
    const a = open(4);
    const b = open(4);
    expect(a.h.isOpen()).toBe(false);
    expect(doc.querySelectorAll('.radial-menu').length).toBe(1);
    b.h.close(); b.h.close();
    expect(doc.querySelectorAll('.radial-menu').length).toBe(0);
    key('1'); key('Escape');
    ptr('pointerdown', doc.body, 5, 5);
    expect(b.calls.sel).toEqual([]);
    expect(b.calls.cancel).toBe(0);
  });
});
