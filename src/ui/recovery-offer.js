/**
 * Recovery offer banner — window.Vectura.UI.RecoveryOffer.show(app, meta, recovery).
 * A non-modal strip at the top of the window (it sits over the Start Page too, and never takes focus or Esc):
 * "Recover unsaved changes to "Study" from 4 minutes ago?"  [Recover] [Discard].
 * Recover loads the snapshot as an unsaved document; Discard deletes it. Ignoring the banner keeps the snapshot.
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  const UI = (Vectura.UI = Vectura.UI || {});

  const show = (app, meta, recovery) => {
    const doc = document;
    const old = doc.getElementById('vectura-recovery-offer');
    if (old) old.remove();
    const bar = doc.createElement('div');
    bar.id = 'vectura-recovery-offer';
    bar.className = 'vectura-recovery-offer';
    bar.setAttribute('role', 'region');
    bar.setAttribute('aria-label', 'Recover unsaved changes');

    const text = doc.createElement('span');
    text.className = 'vectura-recovery-text';
    const name = (meta.name || 'Untitled').replace(/\.vectura$/i, '');
    const age = Vectura.Recovery.ageText(Date.now() - meta.savedAt);
    text.textContent = `Recover unsaved changes to “${name}” from ${age}?`;
    if (age === 'just now') text.textContent = `Recover unsaved changes to “${name}” from a moment ago?`;

    const recoverBtn = doc.createElement('button');
    recoverBtn.type = 'button';
    recoverBtn.className = 'add-btn';
    recoverBtn.dataset.action = 'recover';
    recoverBtn.textContent = 'Recover';
    const discardBtn = doc.createElement('button');
    discardBtn.type = 'button';
    discardBtn.className = 'hdr-btn';
    discardBtn.dataset.action = 'discard';
    discardBtn.textContent = 'Discard';

    const close = () => { bar.remove(); };
    recoverBtn.addEventListener('click', async () => {
      recoverBtn.disabled = true; discardBtn.disabled = true;
      let ok = false;
      try { ok = await recovery.recover(meta.id); } catch (err) { console.error('recover failed', err); }
      if (ok) { close(); app._toast?.('Recovered your unsaved changes. Save the file to keep them.', 'success'); }
      else { recoverBtn.disabled = false; discardBtn.disabled = false; }
    });
    discardBtn.addEventListener('click', async () => {
      await recovery.discard(meta.id);
      close();
    });
    bar.append(text, recoverBtn, discardBtn);
    doc.body.appendChild(bar);
    return bar;
  };

  UI.RecoveryOffer = { show };
})();
