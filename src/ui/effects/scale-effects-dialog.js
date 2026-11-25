/*
 * Vectura Studio - Scale effects dialog (Vectura.UI.ScaleEffectsDialog).
 *
 * Modal popover for "Scale effects…" (spec 1.6): a Scale (%) field 1-1000
 * (default 100), a caption, Cancel and Scale. Enter submits, Esc cancels.
 * Built on UI.overlays.Modal (focus trap, focus restore). Copy lives in
 * Vectura.EFFECTS_UI.scaleDialog.
 *
 *   ScaleEffectsDialog.open({ ownerIds, onConfirm(percent), onCancel() }) -> { close, el }
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  const UI = (Vectura.UI = Vectura.UI || {});
  let current = null;

  const copy = () => (Vectura.EFFECTS_UI && Vectura.EFFECTS_UI.scaleDialog) || {
    title: 'Scale effects', field: 'Scale (%)', caption: '', cancel: 'Cancel', confirm: 'Scale', min: 1, max: 1000, default: 100,
  };

  const clamp = (v, c) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return c.default;
    return Math.min(c.max, Math.max(c.min, n));
  };

  const open = ({ ownerIds = [], onConfirm, onCancel } = {}) => {
    if (current) { try { current.close(); } catch (_e) { /* ignore */ } }
    const c = copy();
    const Modal = UI.overlays && UI.overlays.Modal;
    if (typeof Modal !== 'function') {
      if (typeof onConfirm === 'function') onConfirm(c.default);
      return null;
    }
    let input = null;
    let settled = false;
    let modal = null;
    const finish = (confirmed) => {
      if (settled) return;
      settled = true;
      const value = input ? clamp(input.value, c) : c.default;
      current = null;
      modal.destroy();
      if (confirmed) { if (typeof onConfirm === 'function') onConfirm(value, ownerIds); } else if (typeof onCancel === 'function') onCancel();
    };
    modal = Modal(document.body, {
      title: c.title,
      keyboard: true,
      onClose: () => { if (!settled) finish(false); },
      render(body) {
        body.classList.add('fx-scale-body');
        const row = document.createElement('label');
        row.className = 'fx-scale-field';
        const lbl = document.createElement('span');
        lbl.textContent = c.field;
        input = document.createElement('input');
        input.type = 'number';
        input.id = 'fx-scale-input';
        input.className = 'fx-scale-input';
        input.min = String(c.min);
        input.max = String(c.max);
        input.step = '1';
        input.value = String(c.default);
        input.setAttribute('inputmode', 'decimal');
        input.addEventListener('keydown', (ev) => {
          ev.stopPropagation();
          if (ev.key === 'Enter') { ev.preventDefault(); finish(true); } else if (ev.key === 'Escape') { ev.preventDefault(); finish(false); }
        });
        row.append(lbl, input);
        const cap = document.createElement('p');
        cap.className = 'fx-scale-caption vectura-dialog-msg';
        cap.textContent = c.caption;
        const footer = document.createElement('footer');
        footer.className = 'vectura-dialog-footer';
        const cancel = document.createElement('button');
        cancel.type = 'button';
        cancel.className = 'hdr-btn';
        cancel.setAttribute('data-fx-scale', 'cancel');
        cancel.textContent = c.cancel;
        cancel.addEventListener('click', () => finish(false));
        const ok = document.createElement('button');
        ok.type = 'button';
        ok.className = 'add-btn';
        ok.setAttribute('data-fx-scale', 'confirm');
        ok.textContent = c.confirm;
        ok.addEventListener('click', () => finish(true));
        footer.append(cancel, ok);
        body.append(row, cap, footer);
      },
    });
    modal.dialog.classList.add('fx-scale-dialog');
    modal.dialog.setAttribute('data-fx-scale-dialog', '');
    modal.open();
    setTimeout(() => { if (input && modal.isOpen()) { input.focus(); input.select(); } }, 10);
    current = { close: () => finish(false), el: modal.el };
    return current;
  };

  UI.ScaleEffectsDialog = Object.assign(UI.ScaleEffectsDialog || {}, { open, clamp });
})();
