/*
 * Vectura Studio - Effect editor (layer-effects 2A, spec 10.2, 11.2, 11.3).
 *
 * The "Editing <effect>" panel under the Effects stack, in the Mirror panel's visual language:
 * a header (Editing + type chip + Change type), then the type controls, then the universal
 * envelope (Strength, Falloff, Seed). Every mutation goes through ui.effects (undo, toasts,
 * regeneration); nothing here touches layer state directly.
 *
 *   UI.EffectEditors.register(type, { mount(host, ctx) -> { unmount?, refresh? } })
 *   UI.EffectEditors.get(type)   -> the registered editor, else the schema-driven default
 *   UI.EffectEditor.mount(host, { ui, ownerId, effectId, onTypeChanged? }) -> { refresh, destroy }
 *
 * ctx handed to an editor's mount: { ui, ownerId, effectId, effect, def, params, locked,
 *   commit(mutator, { gestureKey }), preview(mutator), defaults }
 *   - mutator(params, effect) edits params in place (or returns a new object);
 *   - preview() is for slider drags: one undo entry per gesture, a fast regeneration;
 *   - commit() ends the gesture (or is a discrete edit): full regeneration.
 *
 * The default editor builds the controls from def.schema (ControlDef: range | angle | seg |
 * picture | pair | checkbox). Consecutive ranges pair up two per row. Types that carry drawings for
 * a choice (Ripple direction, Taper axis, Clip center) get a PictureToggle; others a text toggle.
 */
(() => {
  'use strict';
  const Vectura = (window.Vectura = window.Vectura || {});
  const UI = (Vectura.UI = Vectura.UI || {});

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const clone = (v) => Vectura.Utils.clone(v);

  const COPY = {
    editing: 'Editing',
    changeType: 'Change effect type',
    step: 'Step 1 / 2',
    pickerTitle: 'Choose an effect',
    resetNote: 'Types in the same group keep the settings they share. Switching to another group resets the settings to defaults; Undo brings them back.',
    reset: 'Changed to {name}. Settings reset to defaults.',
    carried: 'Changed to {name}.',
    envelope: 'Envelope',
    strength: 'Strength',
    seed: 'Seed',
    randomize: 'Randomize seed',
    falloff: 'Falloff',
    locked: 'This effect is locked. Unlock it to edit.',
    noControls: 'No settings for this effect.',
  };

  /* ---------- drawings for choices that a picture explains ---------- */
  const draw = (inner) => `<svg viewBox="0 0 36 22" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
  const DRAWINGS = {
    'ripple.direction.radial': draw('<circle cx="18" cy="11" r="3"/><circle cx="18" cy="11" r="7" opacity=".7"/><circle cx="18" cy="11" r="10.5" opacity=".4"/>'),
    'ripple.direction.x': draw('<path d="M9 3c-2 3-2 13 0 16M18 3c-2 3-2 13 0 16M27 3c-2 3-2 13 0 16"/><path d="M3 11h4M33 11h-4" opacity=".6"/>'),
    'ripple.direction.y': draw('<path d="M4 6c3-2 13-2 16 0s10 2 12 0M4 12c3-2 13-2 16 0s10 2 12 0M4 18c3-2 13-2 16 0s10 2 12 0" opacity=".9"/>'),
    'taper.axis.vertical': draw('<path d="M8 3h20L22 19H14z"/>'),
    'taper.axis.horizontal': draw('<path d="M5 6v10l14-3V9zM19 9v4l12-1.5v-1z" opacity=".95"/>'),
    'clip.center.anchor': draw('<rect x="3" y="2" width="30" height="18" rx="1.5" opacity=".4"/><circle cx="18" cy="11" r="6"/><circle cx="18" cy="11" r="1" fill="currentColor"/>'),
    'clip.center.page': draw('<rect x="3" y="2" width="30" height="18" rx="1.5"/><circle cx="18" cy="11" r="7" stroke-dasharray="2.4 1.6"/><path d="M18 3v16M4 11h28" opacity=".35"/>'),
  };
  const drawingFor = (type, key, value) => DRAWINGS[`${type}.${key}.${value}`] || '';

  /* ---------- editor registry ---------- */
  const registry = new Map();
  const EffectEditors = {
    register(type, impl) { if (type && impl && typeof impl.mount === 'function') registry.set(type, impl); },
    get(type) { return registry.get(type) || SchemaEditor; },
    has(type) { return registry.has(type); },
  };

  const defaultsFor = (type, subtype) => {
    try {
      const d = Vectura.Effects.get(type);
      return d && d.defaults ? d.defaults(subtype) : {};
    } catch (_e) { return {}; }
  };

  const unitLabel = (c) => {
    const u = c.unit === 'mm' ? 'mm' : null;
    return u ? `${esc(c.label)} <span class="fx-unit">${u}</span>` : esc(c.label);
  };
  const fmtFor = (c) => (c.type === 'angle' || c.unit === 'deg' ? 'deg' : (c.unit === '%' ? 'pct' : undefined));

  /* ---------- info triggers ---------- */
  // Presentation hints live in EFFECTS_CONFIG.info as "type.key" -> one sentence.
  const infoText = (type, key) => {
    const cfg = Vectura.EFFECTS_CONFIG || {};
    return (cfg.info && cfg.info[`${type}.${key}`]) || '';
  };
  const infoBtn = (id, text, label) => (text
    ? `<button type="button" class="mp-info-trigger fx-info" data-fx-info="${esc(id)}" aria-expanded="false" title="${esc(text)}" aria-label="${esc(`About ${label}`)}">i</button>`
    : '');

  /* ---------- seed row (Jitter bespoke editor and the envelope share it) ---------- */
  // Lucide shelving-unit (src/ui/icons.js): the icon-only "Change effect type" button, as on the noise cards.
  const changeTypeIcon = () => ((Vectura.Icons && Vectura.Icons.misc && Vectura.Icons.misc.shelvingUnit) ? Vectura.Icons.misc.shelvingUnit(16) : '<svg><use href="#mp-ic-pick"/></svg>');
  const diceSvg = () => '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="2" width="12" height="12" rx="2.5"/><g fill="currentColor" stroke="none"><circle cx="5.5" cy="5.5" r="1"/><circle cx="10.5" cy="10.5" r="1"/><circle cx="8" cy="8" r="1"/></g></svg>';
  const seedRowHtml = () => `<div class="fx-seed-row" data-fx-seed>${UI.PairedSlider.fieldHtml({ param: 'env:seed', label: COPY.seed, min: 0, max: 9999, step: 1 })}`
    + `<button type="button" class="mp-icon-btn vx-icon-btn fx-seed-dice" data-act="seed-random" title="${esc(COPY.randomize)}" aria-label="${esc(COPY.randomize)}">${diceSvg()}</button></div>`;

  // Mount the envelope Seed row (the same component Jitter uses) into a container: bespoke editors that own the
  // seed (Noise displace) put it at the top. Returns { destroy }.
  function mountSeedRow(container, ctx) {
    container.innerHTML = seedRowHtml();
    const gestureKey = `${ctx.ownerId}:${ctx.effectId}`;
    const inst = UI.PairedSlider.hydrate(container, {
      value: () => (ctx.liveEffect().seed || 0),
      defaults: () => 0,
      onChange: (p, v) => ctx.setEnv('env:seed', v, { preview: true, gestureKey }),
      onCommit: (p, v) => ctx.setEnv('env:seed', v, { preview: false, gestureKey }),
    });
    const dice = container.querySelector('[data-act="seed-random"]');
    if (dice) {
      dice.addEventListener('click', () => {
        const v = Math.floor(Math.random() * 10000);
        ctx.setEnv('env:seed', v, { preview: false });
        if (inst['env:seed'] && inst['env:seed'].setValue) inst['env:seed'].setValue(v, { silent: true });
      });
    }
    return { destroy() { Object.values(inst).forEach((i) => i && i.destroy && i.destroy()); container.innerHTML = ''; } };
  }

  /* ---------- the schema-driven editor, and the layout engine bespoke editors use ---------- */
  const groupsFromSchema = (schema) => {
    const groups = [];
    for (let i = 0; i < schema.length; i += 1) {
      const c = schema[i];
      if (c.type === 'range') {
        const next = schema[i + 1];
        if (next && next.type === 'range' && !c.solo && !next.solo) {
          groups.push({ kind: 'pair', ctl: [c, next] });
          i += 1;
        } else groups.push({ kind: 'range', ctl: [c] });
      } else if (c.type === 'pair') groups.push({ kind: 'pair', ctl: [c.left, c.right].filter(Boolean) });
      else if (c.type === 'custom') continue;
      else groups.push({ kind: c.type, ctl: [c] });
    }
    return groups;
  };

  // layout: [{ type:'picture'|'range'|'angle'|'switch', key, variant?, info? } | { type:'pair', keys:[a,b] }
  //          | { type:'seed' } | { type:'note', text }]
  const groupsFromLayout = (schema, layout) => {
    const by = (k) => schema.find((c) => c.key === k);
    const out = [];
    layout.forEach((it) => {
      if (it.type === 'seed') out.push({ kind: 'seed', ctl: [] });
      else if (it.type === 'note') out.push({ kind: 'note', ctl: [], text: it.text });
      else if (it.type === 'pair') out.push({ kind: 'pair', ctl: it.keys.map(by).filter(Boolean), info: it.info });
      else {
        const c = by(it.key);
        if (!c) return;
        const kind = it.type === 'switch' ? 'checkbox' : (it.type === 'picture' ? 'picture' : it.type);
        out.push({ kind, ctl: [c], variant: it.variant, info: it.info, label: it.label });
      }
    });
    return out;
  };

  function mountGroups(host, ctx, groups, schema) {
    let params = ctx.params;
    const type = ctx.effect.type;
    const sliderDef = (c, info, gi) => ({
      param: c.key, label: c.label, labelHtml: unitLabel(c) + (info || ''), min: c.min, max: c.max, step: c.step, fmt: fmtFor(c),
    });
    const visible = (c) => (typeof c.showIf === 'function' ? !!c.showIf(params) : true);

    const html = groups.map((g, gi) => {
      const c = g.ctl[0];
      const keys = g.ctl.map((x) => x.key).join(' ');
      const hidden = g.ctl.length && g.ctl.every((x) => !visible(x)) ? ' hidden' : '';
      const infoTxt = g.info || (c ? infoText(type, c.key) : '');
      const info = c ? infoBtn(`${gi}`, infoTxt, c.label) : '';
      let inner = '';
      if (g.kind === 'note') inner = `<p class="fx-hint" data-fx-hint>${esc(g.text)}</p>`;
      else if (g.kind === 'seed') inner = seedRowHtml();
      else if (g.kind === 'range') inner = UI.PairedSlider.fieldHtml(sliderDef(c, info));
      else if (g.kind === 'pair') {
        inner = UI.PairedSlider.pairHtml({ left: sliderDef(g.ctl[0], info), right: g.ctl[1] ? sliderDef(g.ctl[1]) : null });
      } else if (g.kind === 'angle') {
        inner = UI.DialSlider.html({
          param: c.key, label: c.label, labelHtml: esc(c.label) + info, value: params[c.key], min: c.min != null ? c.min : 0, max: c.max != null ? c.max : 360, step: c.step,
          mode: c.min != null && c.min < 0 ? 'range' : 'compass', ariaLabel: c.label,
        });
      } else if (g.kind === 'seg' || g.kind === 'picture') {
        const opts = (c.options || []).map((o) => ({ value: o.value, label: o.label, svg: o.svg || drawingFor(type, c.key, o.value) }));
        const variant = g.variant || (opts.some((o) => o.svg) ? (opts.length > 2 ? 'mode' : 'side') : 'text');
        inner = `<div class="mp-ctrl-grp vx-field"><div class="mp-ctrl-lbl vx-field-lbl">${esc(g.label || c.label)}${info}</div>${UI.PictureToggle.html({ param: c.key, value: params[c.key], options: opts, variant })}</div>`;
      } else if (g.kind === 'checkbox') {
        inner = `<div class="fx-switch-row"><span class="fx-switch-lbl">${esc(c.label)}${info}</span><span class="fx-switch-host" data-fx-switch="${esc(c.key)}"></span></div>`;
      }
      const tail = infoTxt && c ? `<p class="fx-info-note" data-fx-info-note="${gi}" hidden>${esc(infoTxt)}</p>` : '';
      return `<div class="fx-ctl" data-fx-keys="${esc(keys || g.kind)}" data-fx-kind="${g.kind}"${hidden}>${inner}${tail}</div>`;
    }).join('');

    host.innerHTML = html || `<div class="fx-empty-note">${esc(COPY.noControls)}</div>`;

    host.querySelectorAll('[data-fx-info]').forEach((b) => {
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        const note = host.querySelector(`[data-fx-info-note="${b.dataset.fxInfo}"]`);
        if (!note) return;
        note.hidden = !note.hidden;
        b.setAttribute('aria-expanded', String(!note.hidden));
      });
    });

    const refreshVisibility = () => {
      host.querySelectorAll('.fx-ctl').forEach((el) => {
        const keys = (el.dataset.fxKeys || '').split(' ');
        const ctls = schema.filter((c) => keys.includes(c.key));
        el.hidden = ctls.length > 0 && ctls.every((c) => !visible(c));
      });
    };

    const sliderKey = `${ctx.ownerId}:${ctx.effectId}`;
    const setter = (p, v) => (pr) => { pr[p] = v; };
    const live = () => ctx.liveParams();
    const instances = UI.PairedSlider.hydrate(host, {
      value: (p) => (p === 'env:seed' ? (ctx.liveEffect().seed || 0) : params[p]),
      defaults: (p) => (p === 'env:seed' ? 0 : ctx.defaults[p]),
      onChange: (p, v) => {
        if (p === 'env:seed') { ctx.setEnv(p, v, { preview: true, gestureKey: sliderKey }); return; }
        UI.DialSlider.sync(host, p, v);
        ctx.preview(setter(p, v));
        params = live();
        refreshVisibility();
      },
      onCommit: (p, v) => {
        if (p === 'env:seed') { ctx.setEnv(p, v, { preview: false, gestureKey: sliderKey }); return; }
        ctx.commit(setter(p, v), { gestureKey: sliderKey });
        params = live();
        refreshVisibility();
      },
    });
    UI.DialSlider.bind(host, { defaultFor: (p) => ctx.defaults[p] });

    const dice = host.querySelector('[data-act="seed-random"]');
    if (dice) {
      dice.addEventListener('click', () => {
        const v = Math.floor(Math.random() * 10000);
        ctx.setEnv('env:seed', v, { preview: false });
        if (instances['env:seed'] && instances['env:seed'].setValue) instances['env:seed'].setValue(v);
      });
    }

    UI.PictureToggle.bind(host, (p, v, raw, btn) => {
      ctx.commit(setter(p, v));
      params = live();
      const row = btn.closest('.vx-pic-row');
      if (row) {
        row.querySelectorAll('[data-set]').forEach((b) => {
          const on = b.dataset.val === raw;
          b.classList.toggle('active', on);
          b.setAttribute('aria-pressed', String(on));
        });
      }
      refreshVisibility();
    });

    const switches = [];
    host.querySelectorAll('[data-fx-switch]').forEach((slot) => {
      const key = slot.dataset.fxSwitch;
      const c = schema.find((x) => x.key === key);
      if (typeof UI.SwToggle !== 'function') return;
      const sw = UI.SwToggle(slot, {
        checked: !!params[key],
        ariaLabel: c ? c.label : key,
        onChange: (on) => { ctx.commit(setter(key, on)); params = live(); refreshVisibility(); },
      });
      switches.push(sw);
    });

    return {
      unmount() {
        Object.values(instances).forEach((i) => i && i.destroy && i.destroy());
        switches.forEach((s) => s && s.destroy && s.destroy());
        host.innerHTML = '';
      },
      refresh(next) { this.syncParams(next); },
      // Move the controls to the model's values in place (no rebuild).
      syncParams(next) {
        params = next;
        Object.keys(instances).forEach((k) => {
          if (params[k] == null || !instances[k].setValue) return;
          instances[k].setValue(params[k], { silent: true });
          UI.DialSlider.sync(host, k, params[k]);
        });
        refreshVisibility();
      },
    };
  }

  const SchemaEditor = {
    mount(host, ctx) {
      const schema = (ctx.def && ctx.def.schema) || [];
      return mountGroups(host, ctx, groupsFromSchema(schema), schema);
    },
  };

  // A bespoke editor: the effect's own control order, drawings, hints and info triggers.
  //   UI.EffectEditor.layoutEditor(layout, { ownsSeed }) -> editor impl for EffectEditors.register
  const layoutEditor = (layout, opts = {}) => ({
    ownsSeed: !!opts.ownsSeed,
    layout,
    mount(host, ctx) {
      const schema = (ctx.def && ctx.def.schema) || [];
      const items = typeof layout === 'function' ? layout(ctx) : layout;
      return mountGroups(host, ctx, groupsFromLayout(schema, items), schema);
    },
  });

  /* ---------- the panel ---------- */
  function mount(host, o = {}) {
    const { ui, ownerId, effectId } = o;
    const cmds = ui && ui.effects;
    host.classList.add('fx-editor', 'vx-editor', 'mp-editor');
    let picker = false;
    let inner = null;
    let falloffBlock = null;
    let envSliders = null;

    const owner = () => (cmds && cmds._owner ? cmds._owner(ownerId) : null);
    const lookup = () => {
      const ow = owner();
      return ow && ow.effects ? ow.effects.find((e) => e.id === effectId) || null : null;
    };
    const key = `${ownerId}:${effectId}`;

    // Envelope and seed edits go through editEnvelope (it dry-runs on a full effect copy, so they
    // count as changes: one undo entry per gesture).
    const runEnv = (fn, opts) => (cmds ? cmds.editEnvelope(ownerId, effectId, (_env, eff) => { fn(eff); }, opts) : null);
    const run = (mutator, { preview = false, gestureKey } = {}) => {
      if (!cmds) return null;
      return cmds.editParams(ownerId, effectId, mutator, { preview, gestureKey });
    };

    function teardown() {
      if (inner && inner.unmount) { try { inner.unmount(); } catch (_e) { /* ignore */ } }
      inner = null;
      if (falloffBlock && falloffBlock.destroy) { try { falloffBlock.destroy(); } catch (_e) { /* ignore */ } }
      falloffBlock = null;
      envSliders = null;
    }

    function render() {
      teardown();
      const effect = lookup();
      const E = Vectura.Effects;
      const def = effect && E ? E.get(effect.type) : null;
      host.innerHTML = '';
      if (!effect || !def) { host.hidden = true; return; }
      host.hidden = false;
      const cat = (UI.FxCategories && UI.FxCategories[def.category]) || null;
      host.style.setProperty('--vx-type-color', cat ? cat.color : 'var(--ui-accent)');
      host.style.setProperty('--mp-type-color', cat ? cat.color : 'var(--ui-accent)');
      // Text on the category-colored "Change type" button: the skin's on-color ink for that category.
      // Mirror's "Change type" sits on the sub-type color (pastel in light skins), not the category color: keep base's dark ink.
      host.style.setProperty('--vx-type-ink', cat && cat.id === 'mirror' ? '#141417' : (cat ? `var(--fx-cat-${cat.id}-ink)` : 'var(--ui-on-accent, #141417)'));
      host.style.setProperty('--vx-cta-hover-mix', 'var(--fx-cta-hover-mix, white)');
      const locked = !!effect.locked;
      const name = (Vectura.EFFECTS_UI && Vectura.EFFECTS_UI.typeName) ? Vectura.EFFECTS_UI.typeName(effect) : def.label;

      if (picker) { renderPicker(effect, def); return; }

      const hdr = document.createElement('div');
      hdr.className = `mp-editor-hdr vx-editor-hdr${locked ? ' is-locked' : ' is-clickable'}`;
      hdr.innerHTML = `<div class="mp-editor-hdr-left vx-editor-hdr-left"><span class="mp-step-tag vx-step-tag">${esc(COPY.editing)}</span>`
        + `<span class="mp-type-chip vx-type-chip" data-fx-editing-name><span class="mp-chip-dot vx-chip-dot"></span>${esc(name)}</span></div>`
        + `<button type="button" class="mp-change-cta vx-change-cta is-icon" data-act="change-type" aria-label="${esc(COPY.changeType)}" title="${esc(COPY.changeType)}"${locked ? ' disabled' : ''}>${changeTypeIcon()}</button>`;
      if (!locked) {
        const open = (e) => { if (e) e.stopPropagation(); picker = true; render(); };
        hdr.querySelector('[data-act="change-type"]').addEventListener('click', open);
        hdr.addEventListener('click', open);
      }
      host.appendChild(hdr);

      const body = document.createElement('div');
      body.className = `mp-editor-body vx-editor-body${locked ? ' is-locked' : ''}`;
      host.appendChild(body);
      if (locked) {
        const note = document.createElement('div');
        note.className = 'fx-locked-note';
        note.textContent = COPY.locked;
        body.appendChild(note);
      }

      const typeHost = document.createElement('div');
      typeHost.className = 'fx-type-controls';
      body.appendChild(typeHost);
      const ctx = {
        ui, ownerId, effectId, effect, def, locked,
        params: effect.params,
        defaults: defaultsFor(effect.type, effect.subtype),
        liveParams: () => { const e2 = lookup(); return e2 ? e2.params : effect.params; },
        liveEffect: () => lookup() || effect,
        setEnv: (p, v, o) => runEnv((e) => { setEnv(e, p, v); }, o),
        editEnvelope: (fn, o) => runEnv(fn, o),
        preview: (m) => run(m, { preview: true }),
        commit: (m, opts) => run(m, { preview: false, gestureKey: opts && opts.gestureKey }),
      };
      const impl = EffectEditors.get(effect.type);
      try { inner = impl.mount(typeHost, ctx) || null; } catch (err) { console.error(err); }

      renderEnvelope(body, effect, def, !!(impl && impl.ownsSeed));
    }

    function renderEnvelope(body, effect, def, ownsSeed) {
      const env = def.envelope || {};
      const hasStrength = !!env.strength;
      const hasFalloff = !!env.falloff;
      const hasSeed = !!env.seed && !ownsSeed;
      if (!hasStrength && !hasFalloff && !hasSeed) return;
      const sec = document.createElement('div');
      sec.className = 'fx-envelope';
      sec.setAttribute('data-fx-envelope', '');
      let h = `<div class="fx-sec-lbl">${esc(COPY.envelope)}</div>`;
      if (hasStrength) h += UI.PairedSlider.fieldHtml({ param: 'env:strength', label: COPY.strength, min: 0, max: 100, step: 1, fmt: 'pct' });
      if (hasFalloff) h += `<div class="fx-falloff-slot"><div class="mp-ctrl-lbl vx-field-lbl">${esc(COPY.falloff)}</div><div data-fx-falloff></div></div>`;
      if (hasSeed) {
        h += seedRowHtml();
      }
      sec.innerHTML = h;
      body.appendChild(sec);

      envSliders = UI.PairedSlider.hydrate(sec, {
        value: (p) => (p === 'env:strength' ? (effect.envelope ? effect.envelope.strength : 100) : (effect.seed || 0)),
        defaults: (p) => (p === 'env:strength' ? 100 : 0),
        onChange: (p, v) => {
          runEnv((e) => { setEnv(e, p, v); }, { preview: true, gestureKey: key });
        },
        onCommit: (p, v) => {
          runEnv((e) => { setEnv(e, p, v); }, { preview: false, gestureKey: key });
        },
      });
      const dice = sec.querySelector('[data-act="seed-random"]');
      if (dice) {
        dice.addEventListener('click', () => {
          const v = Math.floor(Math.random() * 10000);
          runEnv((e) => { e.seed = v; }, { preview: false });
          if (envSliders && envSliders['env:seed'] && envSliders['env:seed'].setValue) envSliders['env:seed'].setValue(v);
        });
      }
      const slot = sec.querySelector('[data-fx-falloff]');
      if (slot && UI.FalloffBlock) {
        const modes = ['edges', 'vertical', 'radial', 'band', 'noise'];
        falloffBlock = UI.FalloffBlock.mount(slot, {
          falloffs: clone((effect.envelope && effect.envelope.falloffs) || []),
          modes,
          multi: true,
          onChange: (list) => { runEnv((e) => { e.envelope.falloffs = clone(list); }, { preview: true, gestureKey: key }); },
          onCommit: (list) => { runEnv((e) => { e.envelope.falloffs = clone(list); }, { preview: false, gestureKey: key }); },
        });
      }
    }

    function setEnv(e, p, v) {
      if (!e.envelope) e.envelope = { strength: 100, falloffs: [] };
      if (p === 'env:strength') e.envelope.strength = Math.max(0, Math.min(100, Number(v)));
      else if (p === 'env:seed') e.seed = Math.max(0, Math.floor(Number(v) || 0));
    }

    function renderPicker(effect, def) {
      const E = Vectura.Effects;
      const UIc = Vectura.EFFECTS_UI || {};
      const cats = (UIc.categories && UIc.categories.length) ? UIc.categories : [];
      const groups = [];
      cats.forEach((c) => {
        const cat = UI.FxCategories && UI.FxCategories[c.id];
        const items = [];
        (c.items || []).forEach((id) => {
          const [type, subtype] = String(id).split(':');
          const d = E.get(type);
          if (!d) return;
          const label = (UIc.itemNames && UIc.itemNames[id]) || d.label;
          const sub = subtype && d.subtypes ? d.subtypes.find((s) => s.id === subtype) : null;
          // The dot and ink follow the effect's own category (Noise displace is Noise, listed under Distort).
          const own = (UI.FxCategories && UI.FxCategories[d.category]) || cat;
          items.push({
            id,
            label: sub ? `${d.label} · ${sub.label}` : label,
            desc: (UIc.itemDescs && UIc.itemDescs[id]) || '',
            thumbSvg: (UI.EffectThumb && UI.EffectThumb.sample) ? UI.EffectThumb.sample(type, subtype) : '',
            color: own ? own.color : undefined,
            ink: own ? `var(--fx-cat-${own.id}-ink)` : undefined,
          });
        });
        if (items.length) groups.push({ label: c.label, items });
      });
      const m0 = effect.type === 'mirror' && effect.params && Array.isArray(effect.params.mirrors) ? effect.params.mirrors[0] : null;
      const curSub = effect.subtype || (m0 && m0.type) || null;
      const curId = effect.type === 'mirror' && curSub ? `mirror:${curSub}` : effect.type;
      UI.TypePicker.mount(host, {
        stepTag: COPY.step,
        title: COPY.pickerTitle,
        resetNote: COPY.resetNote,
        groups,
        current: curId,
        searchable: false,
        onCancel: () => { picker = false; render(); },
        onPick: (id) => {
          picker = false;
          const [type, subtype] = String(id).split(':');
          if (type === effect.type && (!subtype || subtype === effect.subtype)) { render(); return; }
          const res = cmds.run('change-type', { ownerId, effectId, type, subtype });
          if (res && res.ok !== false) {
            const nm = (UIc.typeName ? UIc.typeName(type) : type);
            const msg = (res.carried ? COPY.carried : COPY.reset).replace('{name}', nm);
            try {
              const app = ui.app;
              const token = app && app.history ? app.history[app.history.length - 1] : null;
              if (cmds._toast) cmds._toast(msg, { token });
            } catch (_e) { /* toast is a nicety */ }
            if (o.onTypeChanged) o.onTypeChanged(res);
          }
          render();
        },
      });
      // The cards sit below the stack and the header; on a tablet they opened below the fold, so a tap
      // missed. Bring the picker into view as soon as it opens (top-aligned on touch, nearest otherwise).
      const reveal = () => {
        try {
          const touchUi = !!(document.body && document.body.classList.contains('touch-ui'));
          host.scrollIntoView({ block: touchUi ? 'start' : 'nearest', inline: 'nearest' });
          // A short pane (a phone in landscape) is filled by the sticky header and the reset note, so the first card
          // would still sit below the fold: bring it into view too.
          const first = host.querySelector('.vx-type-card');
          if (first) {
            const r = first.getBoundingClientRect();
            if (r.top + Math.min(r.height, 48) > window.innerHeight) first.scrollIntoView({ block: 'nearest', inline: 'nearest' });
          }
        } catch (_e) { /* scrolling is a nicety */ }
      };
      reveal();
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(reveal);
    }

    // Pull the model's values into the mounted controls without rebuilding them (canvas handle drags,
    // undo). Skipped while the Change type picker is open and for Mirror (its panel owns its sync).
    function sync() {
      if (picker) return;
      const effect = lookup();
      if (!effect || effect.type === 'mirror') return;
      if (inner && inner.syncParams) { try { inner.syncParams(effect.params); } catch (_e) { /* ignore */ } }
      if (envSliders) {
        const st = effect.envelope ? effect.envelope.strength : 100;
        if (envSliders['env:strength'] && envSliders['env:strength'].setValue) envSliders['env:strength'].setValue(st, { silent: true });
        if (envSliders['env:seed'] && envSliders['env:seed'].setValue) envSliders['env:seed'].setValue(effect.seed || 0, { silent: true });
      }
      if (falloffBlock && falloffBlock.update) falloffBlock.update(clone((effect.envelope && effect.envelope.falloffs) || []));
    }

    render();
    return {
      refresh: render,
      sync,
      destroy() { teardown(); host.innerHTML = ''; host.classList.remove('fx-editor', 'vx-editor', 'mp-editor'); },
      isPicking: () => picker,
    };
  }

  UI.EffectEditors = EffectEditors;
  UI.EffectEditor = { mount, mountSeedRow, COPY, SchemaEditor, DRAWINGS, layoutEditor, mountGroups, groupsFromLayout, groupsFromSchema, infoText };
})();
