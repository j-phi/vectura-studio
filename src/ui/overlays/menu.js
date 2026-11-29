/*
 * Vectura Studio — Menu overlay.
 *
 * Floating dropdown menu (mockup `.menu-dropdown` + `.menu-entry`), anchored to
 * an arbitrary element via getBoundingClientRect. Supports one or more levels
 * of submenus (Layer Effects, spec 1.1).
 *
 * Public API:
 *   const menu = UI.overlays.Menu(host, props);
 *   menu.open(anchor), menu.close(), menu.update(props), menu.destroy()
 *   UI.overlays.Menu.placeSubmenu(args)  (pure placement maths, unit-tested)
 *
 * Props:
 *   items   — [{ key, label, shortcut?, icon?, disabled?, reason?, checked?,
 *                submenu?: items[], separator?, category?, caption? }]
 *             `category`: non-interactive header row (role="presentation").
 *             `caption`: muted non-interactive row.
 *             `reason`: plain-language title on a disabled item (aria-disabled).
 *             `checked`: boolean renders a checkmark item (menuitemcheckbox).
 *             `submenu`: nested items; opens on hover after 150 ms, on click,
 *             or with ArrowRight / Enter; flips left and scrolls when needed.
 *   onSelect(key, item) — required.
 *   placement — 'bottom' (default) | 'top'.
 *
 * Returns: { el, isOpen, open, close, update, destroy }
 *
 * Keyboard: ArrowDown/Up cycle, Home/End jump, ArrowRight opens a submenu,
 * ArrowLeft closes it, Enter/Space selects, Esc closes one level (or the menu),
 * type-ahead picks the first matching label.
 */
(() => {
  'use strict';
  const Vectura = (window.Vectura = window.Vectura || {});
  const UI = (Vectura.UI = Vectura.UI || {});
  UI.overlays = UI.overlays || {};

  const HOVER_OPEN_MS = 150;
  const EDGE = 4;

  // Pure placement for a submenu next to its parent entry. Opens to the right,
  // flips left on horizontal overflow, caps the height (the menu then scrolls).
  const placeSubmenu = ({ parent, size, vw, vh, edge = EDGE }) => {
    const maxHeight = Math.max(0, vh - edge * 2);
    const h = Math.min(size.height, maxHeight);
    let left = parent.right;
    let flipped = false;
    if (left + size.width > vw - edge) {
      left = parent.left - size.width;
      flipped = true;
    }
    left = Math.max(edge, Math.min(left, Math.max(edge, vw - edge - size.width)));
    let top = parent.top - 4;
    if (top + h > vh - edge) top = vh - edge - h;
    top = Math.max(edge, top);
    return { left, top, maxHeight, flipped, capped: size.height > maxHeight };
  };

  const create = (host, initialProps = {}) => {
    let props = Object.assign({ placement: 'bottom' }, initialProps);
    const utils = UI.utils || {};
    const ownerDoc = (host && host.ownerDocument) || document;
    const win = ownerDoc.defaultView || window;

    const el = ownerDoc.createElement('div');
    el.className = 'menu-dropdown';
    el.setAttribute('role', 'menu');
    el.style.position = 'fixed';
    el.style.zIndex = '9999';
    el.style.display = 'none';

    // levels[0] is the root; deeper levels are open submenus.
    const levels = [{ el, entries: [], hi: -1, parentEntry: null }];
    const subEls = [];

    const buildInto = (container, items, entries) => {
      container.textContent = '';
      entries.length = 0;
      (Array.isArray(items) ? items : []).forEach((item) => {
        if (item.separator) {
          const sep = ownerDoc.createElement('div');
          sep.className = 'menu-sep';
          sep.setAttribute('role', 'separator');
          container.appendChild(sep);
          return;
        }
        if (item.category) {
          const cat = ownerDoc.createElement('div');
          cat.className = 'menu-cat';
          cat.setAttribute('role', 'presentation');
          cat.textContent = item.category;
          container.appendChild(cat);
          return;
        }
        if (item.caption) {
          const cap = ownerDoc.createElement('div');
          cap.className = 'menu-caption';
          cap.setAttribute('role', 'presentation');
          cap.textContent = item.caption;
          container.appendChild(cap);
          return;
        }
        const entry = ownerDoc.createElement('div');
        entry.className = 'menu-entry';
        entry.dataset.key = String(item.key);
        entry.dataset.cmd = String(item.key);
        const isCheck = typeof item.checked === 'boolean';
        entry.setAttribute('role', isCheck ? 'menuitemcheckbox' : 'menuitem');
        if (isCheck) entry.setAttribute('aria-checked', item.checked ? 'true' : 'false');
        entry.tabIndex = -1;
        if (item.disabled) {
          entry.classList.add('dim');
          entry.setAttribute('aria-disabled', 'true');
          if (item.reason) { entry.classList.add('has-reason'); entry.title = item.reason; }
        }
        if (item.submenu) {
          entry.classList.add('has-sub');
          entry.setAttribute('aria-haspopup', 'menu');
          entry.setAttribute('aria-expanded', 'false');
        }
        const label = ownerDoc.createElement('span');
        label.className = 'menu-entry-label';
        label.textContent = item.label || String(item.key);
        entry.appendChild(label);
        if (item.shortcut) {
          const sc = ownerDoc.createElement('span');
          sc.className = 'msc';
          sc.textContent = item.shortcut;
          entry.appendChild(sc);
        }
        // The check sits at the trailing edge, like the menubar's checkmarks.
        if (isCheck) {
          const chk = ownerDoc.createElement('span');
          chk.className = 'menu-check';
          chk.setAttribute('aria-hidden', 'true');
          chk.textContent = item.checked ? '✓' : '';
          entry.appendChild(chk);
        }
        if (item.submenu) {
          const chev = ownerDoc.createElement('span');
          chev.className = 'menu-chevron';
          chev.setAttribute('aria-hidden', 'true');
          chev.textContent = '›';
          entry.appendChild(chev);
        }
        container.appendChild(entry);
        entries.push({ item, entry });
      });
    };
    const buildItems = () => {
      closeSubs(0);
      buildInto(el, props.items, levels[0].entries);
    };

    let anchor = null;
    let isOpen = false;
    let typeAheadTimer = 0;
    let typeAheadBuf = '';
    let hoverTimer = 0;

    const viewport = () => ({
      vw: win.innerWidth || ownerDoc.documentElement.clientWidth || 1024,
      vh: win.innerHeight || ownerDoc.documentElement.clientHeight || 768,
    });

    // Keep any menu element inside the visible viewport; cap height and scroll when taller.
    const clampRoot = (target) => {
      if (!target) return;
      const rect = target.getBoundingClientRect();
      const { vw, vh } = viewport();
      el.style.maxHeight = '';
      let menuRect = el.getBoundingClientRect();
      const maxH = Math.max(0, vh - EDGE * 2);
      if (menuRect.height > maxH) {
        el.style.maxHeight = `${maxH}px`;
        el.style.overflowY = 'auto';
        menuRect = el.getBoundingClientRect();
      }
      let top = props.placement === 'top' ? rect.top - menuRect.height - 4 : rect.bottom + 4;
      let left = rect.left;
      if (left + menuRect.width > vw - EDGE) left = Math.max(EDGE, vw - EDGE - menuRect.width);
      if (top + menuRect.height > vh - EDGE && props.placement !== 'top') top = Math.max(EDGE, rect.top - menuRect.height - 4);
      if (top + menuRect.height > vh - EDGE) top = Math.max(EDGE, vh - EDGE - menuRect.height);
      if (top < EDGE) top = EDGE;
      el.style.top = `${top}px`;
      el.style.left = `${left}px`;
    };

    const top = () => levels[levels.length - 1];

    const setHighlight = (levelIdx, idx, { focus = true } = {}) => {
      const lv = levels[levelIdx];
      if (!lv) return;
      lv.entries.forEach(({ entry }, i) => {
        const isHi = i === idx;
        entry.classList.toggle('is-active', isHi);
        if (isHi && focus) entry.focus();
      });
      lv.hi = idx;
    };

    function closeSubs(keepLevels) {
      if (hoverTimer) { clearTimeout(hoverTimer); hoverTimer = 0; }
      while (levels.length > Math.max(1, keepLevels)) {
        const lv = levels.pop();
        if (lv.parentEntry) lv.parentEntry.setAttribute('aria-expanded', 'false');
        if (lv.el.parentNode) lv.el.parentNode.removeChild(lv.el);
        const i = subEls.indexOf(lv.el);
        if (i >= 0) subEls.splice(i, 1);
      }
    }

    function openSub(levelIdx, entryObj, { focusFirst = false } = {}) {
      const item = entryObj.item;
      if (!item.submenu || item.disabled) return;
      closeSubs(levelIdx + 1);
      const sub = ownerDoc.createElement('div');
      sub.className = `${el.className.replace(/\bopen\b/g, '').trim()} menu-submenu open`;
      sub.setAttribute('role', 'menu');
      sub.style.position = 'fixed';
      sub.style.zIndex = '10000';
      sub.style.display = 'block';
      sub.style.top = '0px';
      sub.style.left = '0px';
      sub.style.maxHeight = '';
      const lv = { el: sub, entries: [], hi: -1, parentEntry: entryObj.entry };
      buildInto(sub, item.submenu, lv.entries);
      (host || ownerDoc.body).appendChild(sub);
      subEls.push(sub);
      levels.push(lv);
      entryObj.entry.setAttribute('aria-expanded', 'true');
      const pr = entryObj.entry.getBoundingClientRect();
      const sr = sub.getBoundingClientRect();
      const { vw, vh } = viewport();
      const pos = placeSubmenu({ parent: pr, size: { width: sr.width, height: sr.height }, vw, vh });
      sub.style.left = `${pos.left}px`;
      sub.style.top = `${pos.top}px`;
      if (pos.capped) { sub.style.maxHeight = `${pos.maxHeight}px`; sub.style.overflowY = 'auto'; }
      sub.classList.toggle('is-flipped', pos.flipped);
      if (focusFirst) {
        const first = lv.entries.findIndex((e) => !e.item.disabled);
        if (first >= 0) setHighlight(levels.length - 1, first);
      }
    }

    const isInsideMenu = (target) => levels.some((lv) => lv.el.contains(target)) || !!(anchor && anchor.contains(target));
    const handleOutside = () => { if (isOpen) close(); };

    const select = (e) => {
      if (!e || e.item.disabled) return;
      if (e.item.submenu) return;
      const { key, item } = { key: e.item.key, item: e.item };
      close();
      if (typeof props.onSelect === 'function') props.onSelect(key, item);
    };

    const handleKey = (event) => {
      if (!isOpen) return;
      const li = levels.length - 1;
      const lv = levels[li];
      const enabled = lv.entries.filter((e) => !e.item.disabled);
      if (event.key === 'Escape') {
        event.preventDefault(); event.stopPropagation();
        if (li > 0) {
          const parent = lv.parentEntry;
          closeSubs(li);
          if (parent) parent.focus();
          return;
        }
        close();
        if (anchor && typeof anchor.focus === 'function') anchor.focus();
        return;
      }
      if (event.key === 'ArrowRight') {
        const cur = lv.entries[lv.hi];
        if (cur && cur.item.submenu && !cur.item.disabled) {
          event.preventDefault();
          openSub(li, cur, { focusFirst: true });
        }
        return;
      }
      if (event.key === 'ArrowLeft') {
        if (li > 0) {
          event.preventDefault();
          const parent = lv.parentEntry;
          closeSubs(li);
          if (parent) parent.focus();
        }
        return;
      }
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        const cur = lv.entries[lv.hi];
        if (cur && !cur.item.disabled) {
          if (cur.item.submenu) openSub(li, cur, { focusFirst: true });
          else select(cur);
        }
        return;
      }
      const direction = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
      if (direction !== 0) {
        event.preventDefault();
        if (!enabled.length) return;
        const currentIdx = enabled.findIndex((e) => lv.entries.indexOf(e) === lv.hi);
        const nextIdx = (currentIdx + direction + enabled.length) % enabled.length;
        setHighlight(li, lv.entries.indexOf(enabled[nextIdx]));
        return;
      }
      if (event.key === 'Home') { event.preventDefault(); if (enabled.length) setHighlight(li, lv.entries.indexOf(enabled[0])); return; }
      if (event.key === 'End') { event.preventDefault(); if (enabled.length) setHighlight(li, lv.entries.indexOf(enabled[enabled.length - 1])); return; }
      if (event.key.length === 1 && /\S/.test(event.key)) {
        typeAheadBuf += event.key.toLowerCase();
        if (typeAheadTimer) clearTimeout(typeAheadTimer);
        typeAheadTimer = setTimeout(() => { typeAheadBuf = ''; }, 600);
        const found = enabled.find((e) => (e.item.label || '').toLowerCase().startsWith(typeAheadBuf));
        if (found) setHighlight(li, lv.entries.indexOf(found));
      }
    };

    const locate = (target) => {
      const node = target && target.closest && target.closest('.menu-entry');
      if (!node) return null;
      for (let i = 0; i < levels.length; i++) {
        if (!levels[i].el.contains(node)) continue;
        const found = levels[i].entries.find(({ entry }) => entry === node);
        if (found) return { levelIdx: i, found };
      }
      return null;
    };

    const handleEntryClick = (event) => {
      const hit = locate(event.target);
      if (!hit || hit.found.item.disabled) return;
      if (hit.found.item.submenu) { openSub(hit.levelIdx, hit.found); return; }
      select(hit.found);
    };

    const handleOver = (event) => {
      const hit = locate(event.target);
      if (!hit) return;
      const { levelIdx, found } = hit;
      if (found.item.disabled) return;
      const idx = levels[levelIdx].entries.indexOf(found);
      if (levels[levelIdx].hi !== idx) setHighlight(levelIdx, idx, { focus: false });
      if (hoverTimer) { clearTimeout(hoverTimer); hoverTimer = 0; }
      if (found.item.submenu) {
        if (levels[levelIdx + 1] && levels[levelIdx + 1].parentEntry === found.entry) return;
        hoverTimer = setTimeout(() => { hoverTimer = 0; if (isOpen) openSub(levelIdx, found); }, HOVER_OPEN_MS);
      } else if (levels.length > levelIdx + 1) {
        hoverTimer = setTimeout(() => { hoverTimer = 0; closeSubs(levelIdx + 1); }, HOVER_OPEN_MS);
      }
    };

    const on = (target, type, fn) => (utils.on ? utils.on(target, type, fn) : (target.addEventListener(type, fn), () => target.removeEventListener(type, fn)));
    const offClick = on(ownerDoc, 'click', (event) => { if (levels.some((lv) => lv.el.contains(event.target))) handleEntryClick(event); });
    const offOver = on(ownerDoc, 'mouseover', (event) => { if (isOpen && levels.some((lv) => lv.el.contains(event.target))) handleOver(event); });
    const offKey = on(ownerDoc, 'keydown', handleKey);
    const offOutside = utils.onOutsidePointer
      ? utils.onOutsidePointer(ownerDoc, isInsideMenu, handleOutside)
      : (() => {
        const h = (event) => { if (!isInsideMenu(event.target)) handleOutside(); };
        ownerDoc.addEventListener('pointerdown', h, { capture: true });
        return () => ownerDoc.removeEventListener('pointerdown', h, { capture: true });
      })();

    buildItems();
    (host || ownerDoc.body).appendChild(el);

    function open(target) {
      if (isOpen) return;
      anchor = target || null;
      el.style.display = 'block';
      el.classList.add('open');
      isOpen = true;
      clampRoot(anchor);
      if (utils.scrollCue) utils.scrollCue.bind(el);
      const enabled = levels[0].entries.filter((e) => !e.item.disabled);
      if (enabled.length) setHighlight(0, levels[0].entries.indexOf(enabled[0]));
    }
    function close() {
      closeSubs(0);
      if (!isOpen) return;
      isOpen = false;
      el.style.display = 'none';
      el.classList.remove('open');
      levels[0].hi = -1;
      levels[0].entries.forEach(({ entry }) => entry.classList.remove('is-active'));
    }

    return {
      el,
      isOpen: () => isOpen,
      open,
      close,
      // Re-run viewport clamping against the current anchor (e.g. after items change while open).
      reposition: () => clampRoot(anchor),
      update(newProps) {
        const merged = Object.assign({}, props, newProps || {});
        if (newProps && Array.isArray(newProps.items)) {
          props.items = newProps.items;
          buildItems();
        }
        if (newProps && newProps.placement) merged.placement = newProps.placement;
        props = merged;
      },
      destroy() {
        if (typeAheadTimer) clearTimeout(typeAheadTimer);
        closeSubs(0);
        offClick(); offOver(); offKey(); offOutside();
        if (el.parentNode) el.parentNode.removeChild(el);
      },
    };
  };

  UI.overlays.Menu = create;
  UI.overlays.Menu.placeSubmenu = placeSubmenu;
})();
