/*
 * Vectura Studio — Radial (pie) menu overlay.
 *
 * Generic pie menu used to switch pens quickly.
 *
 *   const h = UI.overlays.RadialMenu.open({ x, y, items, onSelect, onCancel,
 *                                           host, centerLabel, activeId });
 *   h = { el, updatePointer(clientX, clientY), commit(), close(), isOpen() }
 *
 * items: [{ id, label, color, width? }]. Up to 12 items sit on the inner ring.
 * Items 13-24 sit on an outer ring. With more than 24 items the last outer
 * slice is "More..." and calls onSelect('__more__').
 *
 * Hold mode: the caller holds a key or button. The menu tracks pointermove on
 * its own; the caller may also forward moves with updatePointer(). commit()
 * selects the highlighted slice (onSelect) or cancels (onCancel), then closes.
 * Click mode: a click on a slice selects it. A click on the centre or outside
 * the menu cancels.
 * Keyboard: arrows/Tab cycle, digits 1-9 select item N, Enter selects the
 * highlighted slice, Esc cancels.
 */
(() => {
  'use strict';
  const Vectura = (window.Vectura = window.Vectura || {});
  const UI = (Vectura.UI = Vectura.UI || {});
  UI.overlays = UI.overlays || {};

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const MORE_ID = '__more__';
  const DEAD_ZONE = 28;
  const CENTER_R = 44;
  const INNER_OUT = 128;
  const OUTER_OUT = 184;
  const RING_CAP = 12;
  const EDGE = 4;
  const LABEL_MAX = 10;

  let current = null;

  // Flat slice list: { item, ring: 0|1, index, count, r0, r1 }.
  const buildSlices = (items) => {
    const list = Array.isArray(items) ? items.slice(0, 24 + 1) : [];
    let entries;
    if (items && items.length > 24) {
      entries = list.slice(0, 23).concat([{ id: MORE_ID, label: 'More…', color: null }]);
    } else {
      entries = list.slice(0, 24);
    }
    const innerItems = entries.slice(0, RING_CAP);
    const outerItems = entries.slice(RING_CAP);
    const slices = [];
    innerItems.forEach((item, i) => slices.push({ item, ring: 0, index: i, count: innerItems.length, r0: CENTER_R, r1: INNER_OUT }));
    outerItems.forEach((item, i) => slices.push({ item, ring: 1, index: i, count: outerItems.length, r0: INNER_OUT + 2, r1: OUTER_OUT }));
    return { slices, hasOuter: outerItems.length > 0 };
  };

  // Angle in radians, 0 = up, clockwise, in [0, 2PI).
  const angleOf = (dx, dy) => {
    let a = Math.atan2(dx, -dy);
    if (a < 0) a += Math.PI * 2;
    return a;
  };

  const polar = (r, a) => [r * Math.sin(a), -r * Math.cos(a)];

  const wedgePath = (r0, r1, a0, a1) => {
    const [x0, y0] = polar(r1, a0);
    const [x1, y1] = polar(r1, a1);
    const [x2, y2] = polar(r0, a1);
    const [x3, y3] = polar(r0, a0);
    const large = a1 - a0 > Math.PI ? 1 : 0;
    const f = (n) => Math.round(n * 100) / 100;
    return `M${f(x0)} ${f(y0)}A${r1} ${r1} 0 ${large} 1 ${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}A${r0} ${r0} 0 ${large} 0 ${f(x3)} ${f(y3)}Z`;
  };

  const truncate = (s) => {
    const t = String(s == null ? '' : s);
    return t.length > LABEL_MAX ? `${t.slice(0, LABEL_MAX - 1)}…` : t;
  };

  const open = (opts = {}) => {
    if (current) current.close();
    const host = opts.host || document.body;
    const doc = host.ownerDocument || document;
    const win = doc.defaultView || window;
    const { slices, hasOuter } = buildSlices(opts.items);
    const R = (hasOuter ? OUTER_OUT : INNER_OUT) + 4;
    const size = R * 2;

    // Clamp the centre so the whole menu stays inside the viewport.
    const vw = win.innerWidth || doc.documentElement.clientWidth || size;
    const vh = win.innerHeight || doc.documentElement.clientHeight || size;
    const clampAxis = (v, extent) => {
      const lo = R + EDGE;
      const hi = extent - R - EDGE;
      if (hi < lo) return extent / 2;
      return Math.max(lo, Math.min(hi, Number.isFinite(v) ? v : extent / 2));
    };
    const cx = clampAxis(opts.x, vw);
    const cy = clampAxis(opts.y, vh);

    const prevFocus = doc.activeElement;
    const el = doc.createElement('div');
    el.className = 'radial-menu';
    el.setAttribute('role', 'menu');
    el.setAttribute('aria-label', 'Pens');
    el.tabIndex = -1;
    el.dataset.cx = String(cx);
    el.dataset.cy = String(cy);
    el.style.left = `${cx - R}px`;
    el.style.top = `${cy - R}px`;
    el.style.width = `${size}px`;
    el.style.height = `${size}px`;

    const svg = doc.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'radial-menu__svg');
    svg.setAttribute('viewBox', `${-R} ${-R} ${size} ${size}`);
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    el.appendChild(svg);

    let highlighted = -1;
    let done = false;
    const nodes = [];

    slices.forEach((s, i) => {
      const step = (Math.PI * 2) / s.count;
      const mid = s.index * step;
      const a0 = mid - step / 2 + 0.012;
      const a1 = mid + step / 2 - 0.012;
      const g = doc.createElementNS(SVG_NS, 'g');
      g.setAttribute('class', 'radial-menu__slice');
      g.setAttribute('role', 'menuitemradio');
      g.setAttribute('aria-label', String(s.item.label == null ? s.item.id : s.item.label));
      const active = opts.activeId != null && s.item.id === opts.activeId;
      g.setAttribute('aria-checked', active ? 'true' : 'false');
      if (active) g.classList.add('is-active');
      g.dataset.index = String(i);
      g.dataset.id = String(s.item.id);
      const path = doc.createElementNS(SVG_NS, 'path');
      path.setAttribute('class', 'radial-menu__wedge');
      path.setAttribute('d', wedgePath(s.r0, s.r1, a0, a1));
      g.appendChild(path);
      const rm = (s.r0 + s.r1) / 2;
      if (s.item.id !== MORE_ID && s.item.color) {
        const half = Math.min(14, (rm * step) / 4);
        const [sx, sy] = polar(rm - 8, mid);
        const w = Math.max(2, Math.min(10, Number(s.item.width) > 0 ? Number(s.item.width) * 4 : 4));
        const line = doc.createElementNS(SVG_NS, 'line');
        line.setAttribute('class', 'radial-menu__swatch');
        // Swatch runs tangentially so it fits narrow wedges.
        const tx = Math.cos(mid) * half;
        const ty = Math.sin(mid) * half;
        line.setAttribute('x1', String(Math.round((sx - tx) * 100) / 100));
        line.setAttribute('y1', String(Math.round((sy - ty) * 100) / 100));
        line.setAttribute('x2', String(Math.round((sx + tx) * 100) / 100));
        line.setAttribute('y2', String(Math.round((sy + ty) * 100) / 100));
        line.setAttribute('stroke', String(s.item.color));
        line.setAttribute('stroke-width', String(w));
        line.setAttribute('stroke-linecap', 'round');
        g.appendChild(line);
      }
      const [lx, ly] = polar(rm + 10, mid);
      const text = doc.createElementNS(SVG_NS, 'text');
      text.setAttribute('class', 'radial-menu__label');
      text.setAttribute('x', String(Math.round(lx * 100) / 100));
      text.setAttribute('y', String(Math.round(ly * 100) / 100));
      text.setAttribute('text-anchor', 'middle');
      text.setAttribute('dominant-baseline', 'middle');
      text.textContent = truncate(s.item.label);
      g.appendChild(text);
      if (active) {
        const dot = doc.createElementNS(SVG_NS, 'circle');
        dot.setAttribute('class', 'radial-menu__active-dot');
        const [dx, dy] = polar(s.r1 - 6, mid);
        dot.setAttribute('cx', String(Math.round(dx * 100) / 100));
        dot.setAttribute('cy', String(Math.round(dy * 100) / 100));
        dot.setAttribute('r', '2.5');
        g.appendChild(dot);
      }
      svg.appendChild(g);
      nodes.push(g);
    });

    const centre = doc.createElementNS(SVG_NS, 'g');
    centre.setAttribute('class', 'radial-menu__center');
    const disc = doc.createElementNS(SVG_NS, 'circle');
    disc.setAttribute('r', String(CENTER_R - 2));
    centre.appendChild(disc);
    const ctext = doc.createElementNS(SVG_NS, 'text');
    ctext.setAttribute('class', 'radial-menu__center-label');
    ctext.setAttribute('text-anchor', 'middle');
    ctext.setAttribute('dominant-baseline', 'middle');
    ctext.textContent = truncate(opts.centerLabel || '');
    centre.appendChild(ctext);
    svg.appendChild(centre);

    const setHighlight = (i) => {
      if (i === highlighted) return;
      highlighted = i;
      nodes.forEach((n, k) => n.classList.toggle('is-highlighted', k === i));
    };

    // Map a client point to a slice index, or -1 inside the dead zone.
    const hitTest = (clientX, clientY) => {
      const dx = clientX - cx;
      const dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist < DEAD_ZONE || !slices.length) return -1;
      const ring = hasOuter && dist > INNER_OUT ? 1 : 0;
      const ringSlices = slices.filter((s) => s.ring === ring);
      if (!ringSlices.length) return -1;
      const n = ringSlices.length;
      const k = Math.round(angleOf(dx, dy) / ((Math.PI * 2) / n)) % n;
      return slices.indexOf(ringSlices[k]);
    };

    const updatePointer = (clientX, clientY) => {
      if (done) return;
      setHighlight(hitTest(clientX, clientY));
    };

    const onKeyDown = (e) => {
      if (done) return;
      const k = e.key;
      const stop = () => { e.preventDefault(); e.stopPropagation(); };
      if (k === 'Escape') { stop(); cancel(); return; }
      if (k === 'Enter') {
        stop();
        if (highlighted >= 0) select(highlighted); else cancel();
        return;
      }
      if (/^[1-9]$/.test(k) && !e.ctrlKey && !e.metaKey && !e.altKey) {
        stop();
        const idx = Number(k) - 1;
        if (idx < slices.length) select(idx);
        return;
      }
      const n = slices.length;
      if (!n) return;
      let dir = 0;
      if (k === 'ArrowRight' || k === 'ArrowDown') dir = 1;
      else if (k === 'ArrowLeft' || k === 'ArrowUp') dir = -1;
      else if (k === 'Tab') dir = e.shiftKey ? -1 : 1;
      if (dir) {
        stop();
        const base = highlighted < 0 ? (dir > 0 ? -1 : 0) : highlighted;
        setHighlight((base + dir + n) % n);
      }
    };

    const onMove = (e) => updatePointer(e.clientX, e.clientY);

    const onOutside = (e) => {
      if (done || el.contains(e.target)) return;
      cancel();
    };

    const onElClick = (e) => {
      const g = e.target && e.target.closest ? e.target.closest('.radial-menu__slice') : null;
      if (g && el.contains(g)) { select(Number(g.dataset.index)); return; }
      cancel();
    };

    const teardown = () => {
      done = true;
      doc.removeEventListener('pointermove', onMove, true);
      doc.removeEventListener('pointerdown', onOutside, true);
      doc.removeEventListener('keydown', onKeyDown, true);
      el.removeEventListener('click', onElClick);
      if (el.parentNode) el.parentNode.removeChild(el);
      if (current === handle) current = null;
      if (prevFocus && typeof prevFocus.focus === 'function' && prevFocus !== doc.body) {
        try { prevFocus.focus({ preventScroll: true }); } catch (_) { /* detached */ }
      }
    };

    const close = () => { if (!done) teardown(); };
    function select(i) {
      if (done) return;
      const s = slices[i];
      const cb = opts.onSelect;
      close();
      if (s && typeof cb === 'function') cb(s.item.id);
    }
    function cancel() {
      if (done) return;
      const cb = opts.onCancel;
      close();
      if (typeof cb === 'function') cb();
    }
    const commit = () => {
      if (done) return;
      if (highlighted >= 0) select(highlighted); else cancel();
    };

    const handle = { el, updatePointer, commit, close, isOpen: () => !done };

    doc.addEventListener('pointermove', onMove, true);
    doc.addEventListener('pointerdown', onOutside, true);
    doc.addEventListener('keydown', onKeyDown, true);
    el.addEventListener('click', onElClick);
    host.appendChild(el);
    current = handle;
    try { el.focus({ preventScroll: true }); } catch (_) { /* ignore */ }
    return handle;
  };

  UI.overlays.RadialMenu = { open, MORE_ID, DEAD_ZONE };
})();
