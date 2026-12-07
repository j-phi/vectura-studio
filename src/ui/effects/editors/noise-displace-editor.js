/*
 * Vectura Studio - Noise displace editor (layer-effects 3C, spec 10.1).
 *
 * Registers the custom editor for the 'noise' effect. It embeds the real Noise Rack
 * (UI.prototype.mountEffectNoiseRack, built on the shared _buildNoiseRack): a stack of noise
 * layers with Add noise, enable, delete and reorder, every type and blend, Reset and Randomize,
 * and each layer's full control set. Edits write effect.params.noises in place and go through
 * ui.effects, so undo, the live canvas and the Effects tab rows follow. "Limit extremes" sits
 * under the stack as a plain effect option.
 */
(() => {
  'use strict';
  const Vectura = (window.Vectura = window.Vectura || {});
  const UI = (Vectura.UI = Vectura.UI || {});

  const COPY = {
    stack: (Vectura.EFFECTS_UI && Vectura.EFFECTS_UI.noiseField && Vectura.EFFECTS_UI.noiseField.header) || 'Noise field',
    add: (Vectura.EFFECTS_UI && Vectura.EFFECTS_UI.noiseField && Vectura.EFFECTS_UI.noiseField.add) || 'Combine with another noise',
    limit: 'Limit extremes',
    limitHint: 'Softly caps the largest displacements so peaks do not tear the line.',
  };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  const NoiseDisplaceEditor = {
    ownsSeed: true,
    mount(host, ctx) {
      const { ui, ownerId, effectId } = ctx;
      host.innerHTML = '';
      // Seed first, like Jitter (same component); the editor skips its envelope seed row for this type.
      const seedHost = document.createElement('div');
      seedHost.className = 'fx-ctl';
      seedHost.setAttribute('data-fx-kind', 'seed');
      host.appendChild(seedHost);
      const seedRow = UI.EffectEditor && UI.EffectEditor.mountSeedRow ? UI.EffectEditor.mountSeedRow(seedHost, ctx) : null;
      const rackHost = document.createElement('div');
      rackHost.className = 'fx-noise-host';
      host.appendChild(rackHost);

      const owner = ui && ui.effects && ui.effects._owner ? ui.effects._owner(ownerId) : null;
      const effect = ctx.effect;
      let rack = null;
      if (owner && effect && ui && typeof ui.mountEffectNoiseRack === 'function') {
        rack = ui.mountEffectNoiseRack(owner, rackHost, effect, { cmds: ui.effects, label: COPY.stack, addLabel: COPY.add, relevanceAlgo: 'noiseDisplace' });
        if (ctx.locked && rack && rack.el) { rack.el.setAttribute('inert', ''); rack.el.classList.add('is-locked'); }
      }

      const row = document.createElement('div');
      row.className = 'fx-ctl';
      row.innerHTML = `<div class="fx-switch-row"><span class="fx-switch-lbl" title="${esc(COPY.limitHint)}">${esc(COPY.limit)}</span>`
        + '<span class="fx-switch-host" data-fx-switch="limitExtremes"></span></div>';
      host.appendChild(row);
      let sw = null;
      const slot = row.querySelector('[data-fx-switch]');
      if (slot && typeof UI.SwToggle === 'function') {
        sw = UI.SwToggle(slot, {
          checked: !!ctx.params.limitExtremes,
          ariaLabel: COPY.limit,
          onChange: (on) => { ctx.commit((p) => { p.limitExtremes = !!on; }); },
        });
      }

      return {
        unmount() {
          if (rack && rack.unmount) rack.unmount();
          if (sw && sw.destroy) sw.destroy();
          if (seedRow) seedRow.destroy();
          host.innerHTML = '';
        },
        refresh() { if (rack && rack.rebuild) rack.rebuild(); },
      };
    },
  };

  UI.NoiseDisplaceEditor = NoiseDisplaceEditor;
  if (UI.EffectEditors && typeof UI.EffectEditors.register === 'function') UI.EffectEditors.register('noise', NoiseDisplaceEditor);
})();
