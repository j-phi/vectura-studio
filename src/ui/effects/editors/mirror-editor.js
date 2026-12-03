/*
 * Vectura Studio - Mirror effect editor (layer-effects 3A, spec 3.4, 10.1, 11).
 *
 * Registers the editor of the "mirror" effect with UI.EffectEditors. It mounts the REAL Mirror
 * panel (src/ui/panels/mirror-panel.js, effect mode) for ONE mirror: "Editing mirror" with Change type
 * for Line / Radial / Arc / Wallpaper, every per-type control, the info triggers and the Cmd+Left/Right
 * wallpaper cycle. There is no axis stack and no Add mirror: each Mirror effect holds exactly one
 * mirror (Effects.splitMirrorEffects normalizes older files), and Effect > Mirror adds another effect.
 * The panel edits effect.params.mirrors[0] in place; every edit goes through
 * ui.effects.editParams (one undo entry per command or gesture, preview then full regeneration).
 *
 * Added here: the Center control (Layer | Page, or Group | Page on a group) and the order caption
 * "Effects above Mirror are mirrored. Effects below it may not be."
 *
 * The generic effect panel header ("Editing Mirror" + Change type) would repeat the panel's own
 * header, so the editor marks its host (.fx-editor-mirror) and CSS hides the generic one; the Mirror
 * panel's Change type works on the selected axis, which is what the owner's reference shows.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  const UI = (Vectura.UI = Vectura.UI || {});

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  const COPY = {
    center: 'Center',
    layer: 'Layer',
    group: 'Group',
    page: 'Page',
    caption: 'Effects above Mirror are mirrored. Effects below it may not be.',
    centerHintLayer: 'Axes are centered on the layer’s own geometry.',
    centerHintGroup: 'Axes are centered on everything inside the group.',
    centerHintPage: 'Axes are centered on the page, as legacy Mirror groups were.',
    locked: 'This effect is locked. Unlock it to edit.',
  };

  // The panel keys its remembered state (selected axis, open picker) on an object. Effects are
  // replaced by undo, so key on the effect id to keep the selection across rebuilds.
  const STATE_KEYS = new Map();
  const stateKeyFor = (effectId) => {
    let k = STATE_KEYS.get(effectId);
    if (!k) { k = { effectId }; STATE_KEYS.set(effectId, k); }
    return k;
  };

  // Drawings for the Center toggle, the same picture-toggle look Clip's Center uses: the axis through the layer's
  // own geometry, or through the page.
  const art = (inner) => `<svg viewBox="0 0 36 22" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
  const CENTER_ART = {
    layer: art('<rect x="3" y="2" width="30" height="18" rx="1.5" opacity=".4"/><rect x="9" y="6" width="14" height="10" rx="1" /><path d="M16 3v16" stroke-dasharray="2.4 1.6"/>'),
    page: art('<rect x="3" y="2" width="30" height="18" rx="1.5"/><rect x="5" y="6" width="12" height="10" rx="1" opacity=".5"/><path d="M18 3v16" stroke-dasharray="2.4 1.6"/>'),
  };

  const MirrorEditor = {
    COPY,
    mount(host, ctx) {
      const { ui, ownerId, effectId } = ctx;
      const cmds = ui && ui.effects;
      const outer = host.closest ? host.closest('.fx-editor') : null;
      if (outer) outer.classList.add('fx-editor-mirror');
      host.classList.add('fx-mirror-host');
      const panelHost = document.createElement('div');
      panelHost.className = 'fx-mirror-panel';
      const extras = document.createElement('div');
      extras.className = 'fx-mirror-extras';
      host.appendChild(panelHost);
      host.appendChild(extras);

      const owner = () => (cmds && cmds._owner ? cmds._owner(ownerId) : null);
      const lookup = () => {
        const ow = owner();
        return ow && Array.isArray(ow.effects) ? ow.effects.find((e) => e.id === effectId) || null : null;
      };
      const gestureKey = `${ownerId}:${effectId}`;

      // editParams dry-runs a mutator on a copy to skip no-op edits, then runs it on the live params.
      // The panel's mutators edit the params object they are given (axes found by id), so the same
      // function serves both runs.
      const run = (fn) => (params) => { fn(params); return undefined; };

      let panel = null;
      let centerBound = null;

      const destroyPanel = () => {
        if (panel && panel.destroy) { try { panel.destroy(); } catch (_e) { /* ignore */ } }
        panel = null;
      };

      const commit = (fn, { rebuild = true } = {}) => {
        if (!cmds) return;
        cmds.editParams(ownerId, effectId, run(fn), { preview: false });
        if (rebuild) build();
      };
      const edit = (fn) => {
        if (!cmds) return;
        cmds.editParams(ownerId, effectId, run(fn), { preview: true, gestureKey });
      };
      const endEdit = () => {
        if (!cmds) return;
        cmds.editParams(ownerId, effectId, () => undefined, { preview: false, gestureKey });
      };

      function renderExtras(effect, isGroup) {
        const center = effect.params && effect.params.center === 'page' ? 'page' : 'layer';
        const opts = [
          { value: 'layer', label: isGroup ? COPY.group : COPY.layer, svg: CENTER_ART.layer },
          { value: 'page', label: COPY.page, svg: CENTER_ART.page },
        ];
        const hint = center === 'page' ? COPY.centerHintPage : (isGroup ? COPY.centerHintGroup : COPY.centerHintLayer);
        extras.innerHTML = `<div class="mp-ctrl-grp vx-field fx-mirror-center" data-fx-mirror-center>`
          + `<div class="mp-ctrl-lbl vx-field-lbl">${esc(COPY.center)}</div>${UI.PictureToggle.html({ param: 'center', value: center, options: opts, variant: 'side' })}`
          + `<div class="fx-mirror-hint">${esc(hint)}</div></div>`
          + `<p class="fx-mirror-caption" data-fx-mirror-caption>${esc(COPY.caption)}</p>`;
        UI.PictureToggle.bind(extras, (param, value) => {
          if (param !== 'center') return;
          const v = value === 'page' ? 'page' : 'layer';
          commit((params) => { params.center = v; }, { rebuild: false });
          const e2 = lookup();
          if (e2) renderExtras(e2, isGroup);
        });
        centerBound = true;
      }

      function build() {
        destroyPanel();
        panelHost.innerHTML = '';
        const effect = lookup();
        const ow = owner();
        if (!effect || !ow) return;
        const locked = !!effect.locked;
        host.classList.toggle('is-locked', locked);
        if (!Array.isArray(effect.params.mirrors)) effect.params.mirrors = [];
        const MP = UI.MirrorPanel;
        if (!MP || typeof MP.build !== 'function') return;
        panel = MP.build(ui, ow, panelHost, {
          modifier: effect.params,
          getParams: () => { const e2 = lookup(); return e2 ? e2.params : null; },
          stateKey: stateKeyFor(effectId),
          commit,
          edit,
          endEdit,
        });
        renderExtras(effect, !!ow.isGroup);
        if (locked) {
          const note = document.createElement('div');
          note.className = 'fx-locked-note';
          note.textContent = COPY.locked;
          panelHost.insertBefore(note, panelHost.firstChild);
        }
      }

      build();

      return {
        refresh() { build(); },
        unmount() {
          destroyPanel();
          panelHost.innerHTML = '';
          extras.innerHTML = '';
          host.classList.remove('fx-mirror-host', 'is-locked');
          if (outer) outer.classList.remove('fx-editor-mirror');
          void centerBound;
        },
      };
    },
  };

  UI.MirrorEditor = MirrorEditor;
  if (UI.EffectEditors && typeof UI.EffectEditors.register === 'function') UI.EffectEditors.register('mirror', MirrorEditor);
})();
