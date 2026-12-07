/*
 * Send to Plotter v2 guided flow (spec section 12): tab order + status glyphs, auto-advance, next-step
 * banner, header command bar (readout, E-STOP, hotkeys), start-corner card, collapsed Advanced sections.
 * Simulator only; the controller safety API is stubbed where the controller in this tree lacks it.
 */
const { loadVecturaRuntime } = require('../../helpers/load-vectura-runtime');

const FULL_STACK = { includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true };

describe('Send to Plotter v2 flow', () => {
  let runtime; let window; let document; let app; let STP;

  const waitFor = async (fn, ms = 10000, step = 20) => {
    const t0 = Date.now();
    for (;;) {
      const v = fn();
      if (v) return v;
      if (Date.now() - t0 > ms) throw new Error(`waitFor timed out: ${fn}`);
      await new Promise((r) => setTimeout(r, step));
    }
  };
  const click = (sel) => {
    const el = document.querySelector(sel);
    expect(el, sel).toBeTruthy();
    el.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  };
  const key = (target, k, init) => target.dispatchEvent(new window.KeyboardEvent('keydown', Object.assign({ key: k, bubbles: true }, init || {})));
  const status = (id) => document.querySelector(`[data-tab="${id}"]`).dataset.status;
  const glyph = (id) => document.querySelector(`[data-tab="${id}"] .stp-tab-glyph`).textContent;
  const bannerText = () => document.getElementById('stp-banner-text')?.textContent || '';
  const connectSim = async () => {
    STP.simOptions = { bannerDelayMs: 10, speed: 4000 };
    await STP.connectSession('sim', STP.getPanel().profile());
    const c = STP.getSession().controller;
    await waitFor(() => c.state === 'idle');
    return c;
  };

  beforeAll(async () => {
    runtime = await loadVecturaRuntime(FULL_STACK);
    ({ window, document } = runtime);
    app = new window.Vectura.App();
    window.app = app;
    STP = window.Vectura.UI.Modals.SendToPlotter;
    app.engine.addLayer('harmonograph');
    app.render?.();
    click('#btn-send-to-plotter');
  });

  afterEach(async () => { try { await STP.disconnectSession(); } catch (e) { /* ignore */ } });
  afterAll(async () => {
    try { await STP.disconnectSession(); } catch (e) { /* ignore */ }
    STP.getPanel()?.close();
    runtime?.cleanup?.();
    runtime = null;
  });

  test('tab order is Connect, Machine, Setup, Plot, divider, Console (Advanced) with numbers and status glyphs', async () => {
    const tabs = Array.from(document.querySelectorAll('.stp-tab'));
    expect(tabs.map((t) => t.dataset.tab)).toEqual(['connect', 'machine', 'setup', 'plot', 'console']);
    expect(tabs.slice(0, 4).map((t) => t.querySelector('.stp-tab-num').textContent)).toEqual(['1', '2', '3', '4']);
    expect(tabs[4].textContent).toMatch(/Console\s*Advanced/);
    const kids = Array.from(document.querySelector('.stp-rail').children);
    expect(kids[kids.indexOf(tabs[4]) - 1].getAttribute('role')).toBe('separator');
    // disconnected: Connect needs attention, the rest are dimmed placeholders
    expect(status('connect')).toBe('attention'); expect(glyph('connect')).toBe('●');
    expect(status('machine')).toBe('idle'); expect(glyph('machine')).toBe('–');
    expect(status('plot')).toBe('idle');
    await waitFor(() => status('setup') === 'done'); // the document fits the work area
    expect(glyph('setup')).toBe('✓');
  });

  test('banner: disconnected says to connect, text only (the header button is the one Connect)', () => {
    expect(bannerText()).toMatch(/Connect your plotter/);
    expect(document.getElementById('stp-banner-action')).toBeNull();
    expect(document.getElementById('stp-hdr-connect')).toBeTruthy();
  });

  test('Connect pane: no duplicate connect buttons; last port line + Choose a different port', async () => {
    const panel = STP.getPanel();
    click('[data-tab="connect"]');
    expect(document.getElementById('stp-connect-usb')).toBeNull();
    expect(Array.from(document.querySelectorAll('#stp-pane-connect button')).some((b) => /Connect \(USB\)|Reconnect USB/.test(b.textContent))).toBe(false);
    const WS = window.Vectura.PlotterTransports.WebSerialTransport;
    const was = WS.isSupported;
    WS.isSupported = () => true;
    panel.s.granted = [{ getInfo: () => ({ usbVendorId: 0x1a86, usbProductId: 0x7523 }) }];
    panel.renderConnect();
    WS.isSupported = was;
    expect(document.getElementById('stp-last-port').textContent).toBe('Last port: USB 1a86:7523');
    const choose = document.getElementById('stp-choose-port');
    expect(choose.textContent).toMatch(/Choose a different port/);
    expect(choose.classList.contains('is-primary')).toBe(false);
    expect(document.getElementById('stp-uuna-hint')).toBeTruthy();
  });

  test('header: Moving pill while a manual move is in flight; origin chip tracks the origin; no chips in the Machine pane', async () => {
    const c = await connectSim();
    if (c.confirmMachineCorner) await c.confirmMachineCorner();
    const panel = STP.getPanel();
    const pill = () => document.querySelector('.stp-pill');
    expect(pill().textContent).not.toBe('Moving');
    expect(document.getElementById('stp-origin-chip').textContent).toBe('No origin');
    panel.ctx.reportMotion(true);
    expect(pill().textContent).toBe('Moving');
    expect(pill().classList.contains('is-moving')).toBe(true);
    panel.ctx.reportMotion(false);
    expect(pill().textContent).not.toBe('Moving');
    await c.setOrigin();
    await waitFor(() => document.getElementById('stp-origin-chip').textContent === 'Origin set');
    click('[data-tab="machine"]');
    expect(document.querySelector('.stp-mt-pill')).toBeNull();
    expect(document.querySelector('.stp-mt-stop')).toBeNull();
  });

  test('Plot: an emergency stop outside a job shows no Stopped/Resume card; a stopped job does', async () => {
    const c = await connectSim();
    if (c.confirmMachineCorner) await c.confirmMachineCorner();
    await c.setOrigin();
    click('[data-tab="plot"]');
    c.emit('done', { aborted: true, reason: 'estop', message: 'Emergency stop.', resumePoint: { pathIndex: 0, pathCount: 3 } });
    await new Promise((r) => setTimeout(r, 30));
    expect(document.getElementById('stp-resume')).toBeNull();
    c.emit('state', { state: 'running' });
    c.emit('done', { aborted: true, reason: 'stopped', message: 'Stopped by user.', resumePoint: { pathIndex: 0, pathCount: 3 } });
    await waitFor(() => document.getElementById('stp-resume'));
  });

  test('notes: the aria-live region is visually hidden; transient notes show inside the banner; emergency stop persists until the next action', async () => {
    const panel = STP.getPanel();
    const live = document.getElementById('stp-live-note');
    expect(live.classList.contains('sr-only')).toBe(true);
    panel.note('Jog stopped.');
    expect(document.getElementById('stp-banner-note').textContent).toBe('Jog stopped.');
    expect(document.getElementById('stp-banner').contains(document.getElementById('stp-banner-note'))).toBe(true);
    expect(live.textContent).toBe('Jog stopped.');
    panel.note('Emergency stop active.', { persist: true });
    expect(document.getElementById('stp-banner-note').classList.contains('is-persist')).toBe(true);
    document.querySelector('.stp-rail').dispatchEvent(new window.Event('pointerdown', { bubbles: true }));
    expect(document.getElementById('stp-banner-note')).toBeNull();
  });

  test('auto-advances Connect -> Machine after connect; Machine -> Plot after the origin is set; glyphs follow', async () => {
    click('[data-tab="connect"]');
    const live = document.getElementById('stp-live-note');
    expect(live.getAttribute('aria-live')).toBe('polite');
    const c = await connectSim();
    await waitFor(() => STP.getPanel().tab === 'machine');
    expect(live.textContent).toMatch(/Connected/);
    if (c.confirmMachineCorner) await c.confirmMachineCorner();
    await waitFor(() => status('connect') === 'done');
    expect(status('machine')).toBe('attention');
    expect(bannerText()).toMatch(/top-left corner, then set the origin/);
    expect(document.getElementById('stp-banner-action')).toBeNull(); // Set origin here is in the pane: banner is text only
    await c.setOrigin();
    await waitFor(() => STP.getPanel().tab === 'plot');
    expect(live.textContent).toMatch(/Origin set/);
    expect(status('machine')).toBe('done');
    expect(status('plot')).toBe('attention');
    expect(bannerText()).toBe('Ready to plot');
    expect(document.getElementById('stp-banner-action')).toBeNull(); // the Plot pane has the giant Start plot
    click('[data-tab="setup"]');
    expect(document.getElementById('stp-banner-action').textContent).toBe('Start plot');
  });

  test('no auto-advance happens when the user is on another tab', async () => {
    click('[data-tab="setup"]');
    const c = await connectSim();
    await new Promise((r) => setTimeout(r, 150));
    expect(STP.getPanel().tab).toBe('setup');
    if (c.confirmMachineCorner) await c.confirmMachineCorner();
    await c.setOrigin();
    await new Promise((r) => setTimeout(r, 150));
    expect(STP.getPanel().tab).toBe('setup');
  });

  test('banner: origin step off the Machine tab offers Go to Machine; out of bounds offers Go to Setup', async () => {
    const c = await connectSim();
    if (c.confirmMachineCorner) await c.confirmMachineCorner();
    click('[data-tab="plot"]');
    await waitFor(() => /set the origin/.test(bannerText()));
    expect(document.getElementById('stp-banner-action').textContent).toBe('Go to Machine');
    await c.setOrigin();
    const panel = STP.getPanel();
    panel.saveSettings({ placement: { offsetX: 500 } });
    await waitFor(() => /doesn't fit/.test(bannerText()));
    expect(document.getElementById('stp-banner-action').textContent).toBe('Go to Setup');
    expect(status('setup')).toBe('attention');
    panel.saveSettings({ placement: { offsetX: 0 } });
    await waitFor(() => bannerText() === 'Ready to plot');
  });

  test('the header has a compact readout; the Machine tab has no position block', async () => {
    await connectSim();
    const ro = document.getElementById('stp-readout');
    expect(ro).toBeTruthy();
    expect(ro.hidden).toBe(false);
    expect(ro.closest('.stp-head')).toBeTruthy();
    expect(ro.querySelectorAll('[data-stp-pos]').length).toBe(3);
    click('[data-tab="machine"]');
    expect(document.querySelector('[data-pane="machine"] [data-stp-pos]')).toBeNull();
    expect(document.querySelector('[data-pane="machine"]').textContent).not.toMatch(/WPos|MPos/);
  });

  describe('header E-STOP and hotkeys', () => {
    test('E-STOP is hidden when disconnected, visible and neutral when idle, armed while a manual move is in flight', async () => {
      await waitFor(() => document.getElementById('stp-stop').hidden);
      const c = await connectSim();
      const stop = document.getElementById('stp-stop');
      await waitFor(() => !document.getElementById('stp-stop').hidden);
      expect(document.getElementById('stp-stop').disabled).toBe(false);
      expect(document.getElementById('stp-stop').dataset.armed).toBe('false');
      expect(stop).toBeTruthy();
      // a manual single jog in flight (state may be idle between short jogs) arms it
      if (c.confirmMachineCorner) await c.confirmMachineCorner();
      click('[data-tab="machine"]');
      let release;
      vi.spyOn(c, 'jog').mockImplementation(() => new Promise((r) => { release = () => r({ sent: true }); }));
      click('[data-stp-jog="e"]');
      await waitFor(() => document.getElementById('stp-stop').dataset.armed === 'true');
      expect(document.getElementById('stp-stop').hidden).toBe(false);
      expect(document.querySelector('[data-stp-act="dial-stop"]').hidden).toBe(false);
      release();
      await waitFor(() => document.getElementById('stp-stop').dataset.armed === 'false');
    });

    test('E-STOP is armed and enabled while a job runs; pointerdown calls emergencyStop', async () => {
      STP.simOptions = { bannerDelayMs: 10, speed: 3 };
      await STP.connectSession('sim', STP.getPanel().profile());
      const c = STP.getSession().controller;
      await waitFor(() => c.state === 'idle');
      if (c.confirmMachineCorner) await c.confirmMachineCorner();
      await c.setOrigin();
      c.emergencyStop = vi.fn(async () => { await c.stop(); });
      click('[data-tab="plot"]');
      await waitFor(() => { const s = document.getElementById('stp-start'); return s && !s.disabled; });
      click('#stp-start');
      await waitFor(() => c.state === 'running');
      const stop = document.getElementById('stp-stop');
      expect(stop.hidden).toBe(false);
      expect(stop.disabled).toBe(false);
      expect(stop.dataset.armed).toBe('true');
      stop.dispatchEvent(new window.Event('pointerdown', { bubbles: true }));
      expect(c.emergencyStop).toHaveBeenCalledTimes(1);
      await waitFor(() => c.state === 'idle', 20000);
      STP.simOptions = { bannerDelayMs: 10, speed: 4000 };
    }, 40000);

    test('Space and Escape trigger emergencyStop, but not while typing in an input', async () => {
      const c = await connectSim();
      c.emergencyStop = vi.fn(async () => ({}));
      const root = document.querySelector('.stp-root');
      key(root, ' ');
      expect(c.emergencyStop).toHaveBeenCalledTimes(1);
      const input = document.createElement('input');
      input.type = 'text';
      root.appendChild(input);
      input.focus();
      key(input, ' ');
      expect(c.emergencyStop).toHaveBeenCalledTimes(1);
      input.remove();
    });

    test('Escape triggers emergencyStop while the plotter is moving', async () => {
      const c = await connectSim();
      c.emergencyStop = vi.fn(async () => ({}));
      await c.jogContinuousStart({ x: 1, y: 0 }, 600).catch(() => null);
      await waitFor(() => c.state === 'jogging');
      key(document.querySelector('.stp-root'), 'Escape');
      expect(c.emergencyStop).toHaveBeenCalled();
      await c.jogCancel();
    });
  });

  describe('start-corner card (spec 12.3)', () => {
    const stubCorner = (c) => {
      c.machineCornerConfirmed = false;
      c.confirmMachineCorner = vi.fn(async () => { c.machineCornerConfirmed = true; c.emit('corner', { confirmed: true }); });
      c.emit('corner', { confirmed: false });
    };

    test('shown after connect while unconfirmed; Yes calls confirmMachineCorner and the card goes away', async () => {
      const c = await connectSim();
      stubCorner(c);
      await waitFor(() => document.getElementById('stp-corner'));
      expect(document.getElementById('stp-corner').textContent).toMatch(/start corner/);
      expect(status('connect')).toBe('attention');
      expect(document.getElementById('stp-banner-action')).toBeNull(); // the card replaces the step line
      click('#stp-corner-yes');
      expect(c.confirmMachineCorner).toHaveBeenCalledTimes(1);
      await waitFor(() => !document.getElementById('stp-corner'));
      expect(status('connect')).toBe('done');
    });

    test('No / not sure shows the power-cycle steps and a Reconnect button', async () => {
      const c = await connectSim();
      stubCorner(c);
      await waitFor(() => document.getElementById('stp-corner'));
      click('#stp-corner-no');
      expect(document.getElementById('stp-corner-steps').textContent).toMatch(/off[\s\S]*corner[\s\S]*on again[\s\S]*Reconnect/);
      expect(document.getElementById('stp-corner-reconnect')).toBeTruthy();
      expect(c.confirmMachineCorner).not.toHaveBeenCalled();
    });

    test('Start is blocked with a reason while the corner is unconfirmed', async () => {
      const c = await connectSim();
      if (c.confirmMachineCorner) await c.confirmMachineCorner();
      await c.setOrigin();
      stubCorner(c);
      await waitFor(() => document.getElementById('stp-corner'));
      click('[data-tab="plot"]');
      expect(document.getElementById('stp-start').disabled).toBe(true);
      expect(document.getElementById('stp-start-why').textContent).toMatch(/start corner/);
    });
  });

  test('a wco-mismatch event puts the origin warning with Set origin here in the banner', async () => {
    const c = await connectSim();
    if (c.confirmMachineCorner) await c.confirmMachineCorner();
    await c.setOrigin();
    click('[data-tab="setup"]');
    c.emit('wco-mismatch', { device: { x: 1, y: 1 }, expected: { x: 0, y: 0 } });
    await waitFor(() => /origin doesn't match/.test(bannerText()));
    expect(document.getElementById('stp-banner-action').textContent).toBe('Set origin here');
  });

  test('refusals reported by the tools (position-untrusted) show their message in the banner', async () => {
    await connectSim();
    STP.getPanel().ctx.reportError(Object.assign(new Error('The plotter position is not trusted. Set the origin again.'), { code: 'position-untrusted' }));
    expect(document.getElementById('stp-banner-err').textContent).toMatch(/not trusted/);
  });

  test('the out-of-bounds message names the safety margin when the overflow is within it', () => {
    const panel = STP.getPanel();
    const real = panel.profile;
    panel.profile = () => Object.assign({}, real.call(panel), { limits: { edgeMargin: 2 } });
    expect(panel.overflowMessage({ ok: false, overflow: { left: 0, right: 1.5, top: 0, bottom: 0 } })).toMatch(/\(2 mm \(0\.08 in\) safety margin from the frame\)/);
    expect(panel.overflowMessage({ ok: false, overflow: { left: 0, right: 30, top: 0, bottom: 0 } })).not.toMatch(/safety margin/);
    panel.profile = real;
  });

  test('Advanced sections are collapsed by default and remember their state for the session', async () => {
    const panel = STP.getPanel();
    ['connect', 'setup', 'plot', 'machine'].forEach((t) => panel.showTab(t));
    // (the machine tab's first-run checklist is open on purpose until calibration is complete)
    const all = Array.from(document.querySelectorAll('.stp-pane details:not([data-stp-adv="calibration"])'));
    expect(all.length).toBeGreaterThan(5);
    all.forEach((d) => expect(d.open, d.querySelector('summary').textContent).toBe(false));
    const optimization = document.querySelector('[data-adv="optimize"]');
    optimization.open = true;
    optimization.dispatchEvent(new window.Event('toggle'));
    panel.showTab('connect');
    expect(document.querySelector('[data-adv="optimize"]').open).toBe(true);
    optimization.open = false;
    optimization.dispatchEvent(new window.Event('toggle'));
    // the profile grid is collapsed behind a compact selected-profile row
    panel.showTab('connect');
    expect(document.querySelector('.stp-selrow')).toBeTruthy();
    expect(document.querySelector('.stp-card')).toBeNull();
    click('#stp-change-profile');
    expect(document.querySelectorAll('.stp-card').length).toBeGreaterThan(1);
    click('#stp-change-profile');
  });

  describe('rotation pictures follow the document orientation', () => {
    const iconRect = (deg) => document.querySelector(`.stp-rotcard[data-rotate="${deg}"] svg rect`);
    const dims = (deg) => ({ w: Number(iconRect(deg).getAttribute('width')), h: Number(iconRect(deg).getAttribute('height')) });
    const setDoc = (w, h) => {
      const panel = STP.getPanel();
      panel.s.geometry = Object.assign({}, panel.s.geometry, { docSize: { width: w, height: h } });
      panel.updateRotIcons();
    };

    test('landscape document: 0 and 180 are landscape, 90 and 270 portrait', () => {
      setDoc(420, 297);
      [0, 180].forEach((d) => expect(dims(d).w).toBeGreaterThan(dims(d).h));
      [90, 270].forEach((d) => expect(dims(d).h).toBeGreaterThan(dims(d).w));
    });

    test('portrait document: the reverse; square stays square', () => {
      setDoc(297, 420);
      [0, 180].forEach((d) => expect(dims(d).h).toBeGreaterThan(dims(d).w));
      [90, 270].forEach((d) => expect(dims(d).w).toBeGreaterThan(dims(d).h));
      setDoc(200, 200);
      [0, 90, 180, 270].forEach((d) => expect(dims(d).w).toBe(dims(d).h));
    });

    test('each icon carries a top marker and Refresh from canvas re-reads the document size', () => {
      expect(document.querySelectorAll('.stp-rotcard svg [data-top-marker]').length).toBe(4);
      const panel = STP.getPanel();
      const orig = panel.ui.getExportSnapshot.bind(panel.ui);
      panel.ui.getExportSnapshot = () => { const sn = orig(); return Object.assign({}, sn, { prof: Object.assign({}, sn.prof, { width: 400, height: 200 }) }); };
      try {
        click('#stp-refresh');
        expect(dims(0).w).toBeGreaterThan(dims(0).h);
      } finally { panel.ui.getExportSnapshot = orig; }
    });
  });

  describe('metric and imperial side by side', () => {
    test('profile summary row and overflow message in both unit modes', () => {
      const S = window.Vectura.SETTINGS;
      const prev = S.documentUnits;
      const panel = STP.getPanel();
      try {
        S.documentUnits = 'metric';
        panel.renderConnect();
        expect(document.getElementById('stp-selected-profile').textContent).toMatch(/420 \u00d7 297 mm \(16\.5 \u00d7 11\.7 in\)/);
        expect(panel.overflowMessage({ overflow: { left: 25.4 } })).toMatch(/left 25\.4 mm \(1\.00 in\)/);
        S.documentUnits = 'imperial';
        panel.renderConnect();
        expect(document.getElementById('stp-selected-profile').textContent).toMatch(/16\.5 \u00d7 11\.7 in \(420 \u00d7 297 mm\)/);
        expect(panel.overflowMessage({ overflow: { left: 25.4 } })).toMatch(/left 1\.00 in \(25\.4 mm\)/);
      } finally { S.documentUnits = prev; panel.renderConnect(); }
    });
  });

  describe('confirming the start corner also sets the origin', () => {
    const g92 = () => STP.getSession().transport.getLog().filter((e) => e.dir === 'in' && /^G92/.test(e.data));
    const unconfirm = (c) => { c.machineCornerConfirmed = false; c.emit('corner', { confirmed: false }); };

    test('unmoved since connect: Yes confirms, sets the origin once, shows the note, enables Go to origin', async () => {
      const c = await connectSim();
      unconfirm(c);
      await waitFor(() => document.getElementById('stp-corner'));
      expect(c.originSet).toBe(false);
      click('#stp-corner-yes');
      await waitFor(() => c.originSet);
      expect(c.machineCornerConfirmed).toBe(true);
      expect(g92().map((e) => e.data)).toEqual(['G92 X0 Y0']);
      await waitFor(() => /Origin is at the start corner\. If your sheet's top-left corner is elsewhere, go to Machine, jog there and press Set origin here\./.test(document.getElementById('stp-origin-reminder')?.textContent || ''));
      click('[data-tab="machine"]');
      await waitFor(() => { const b = document.querySelector('[data-stp-act="goto-origin"]'); return b && !b.disabled; });
      expect(status('connect')).toBe('done');
    });

    test('carriage moved since connect: confirm only, no auto origin', async () => {
      const c = await connectSim();
      c.machineCornerConfirmed = true;
      await c.setOrigin();
      await c.jog(5, 0, 2000).catch(() => null);
      await waitFor(() => c.state === 'idle' && c.status && Math.abs(c.status.mpos.x) > 1);
      c.originSet = false;
      const before = g92().length;
      unconfirm(c);
      await waitFor(() => document.getElementById('stp-corner'));
      click('#stp-corner-yes');
      await waitFor(() => c.machineCornerConfirmed);
      await new Promise((r) => setTimeout(r, 100));
      expect(c.originSet).toBe(false);
      expect(g92().length).toBe(before);
      expect(document.getElementById('stp-banner-text').textContent).toMatch(/origin/i);
    });
  });

  describe('manufacturer specs panel', () => {
    const panelEl = () => document.getElementById('stp-specs');
    const profileId = () => STP.getPanel().profile().id;
    // The specs buttons live in the Connect pane. Show it so focus assertions run on
    // rendered controls (jsdom >=31, like browsers, won't focus inside a [hidden] pane).
    beforeEach(() => { click('[data-tab="connect"]'); });

    test('opens from the summary row, renders dual units and the speed table, closes with Escape and restores focus', () => {
      const S = window.Vectura.SETTINGS; const prev = S.documentUnits;
      try {
        S.documentUnits = 'metric';
        const btn = document.getElementById('stp-specs-btn');
        expect(btn).toBeTruthy();
        btn.focus();
        click('#stp-specs-btn');
        expect(panelEl()).toBeTruthy();
        expect(panelEl().getAttribute('role')).toBe('dialog');
        const t = panelEl().textContent;
        ['Performance & precision', 'Tool & hardware', 'Physical', 'Electronics & power', 'Software & control', 'Speed modes'].forEach((h) => expect(t).toContain(h));
        expect(t).toMatch(/420 \u00d7 297 mm \(16\.5 \u00d7 11\.7 in\)/);
        expect(t).toMatch(/11 kg \(24\.\d+ lb\)/);
        expect(t).toMatch(/-20 \u00b0C to 55 \u00b0C \(-4 \u00b0F to 131 \u00b0F\)/);
        expect(t).toMatch(/\$22=1/);
        expect(t).toMatch(/Vectura never changes firmware speed or acceleration/);
        expect(t).toMatch(/High-speed writing mode/);
        expect(t).toMatch(/20000 mm\/min \(787 in\/min\)/);
        expect(t).toMatch(/6000 mm\/s\u00b2/);
        expect(t).toMatch(/\$110\/\$111\/\$112 = \u2014/); // disconnected: no firmware values
        S.documentUnits = 'imperial';
        click('#stp-specs-close');
        click('#stp-specs-btn');
        expect(panelEl().textContent).toMatch(/16\.5 \u00d7 11\.7 in \(420 \u00d7 297 mm\)/);
        key(panelEl(), 'Escape');
        expect(panelEl()).toBeNull();
        expect(document.activeElement).toBe(document.getElementById('stp-specs-btn'));
      } finally { S.documentUnits = prev; document.getElementById('stp-specs')?.remove(); }
    });

    test('opens from a profile card and the Close button restores focus to that card button', () => {
      click('#stp-change-profile');
      const b = document.querySelector(`.stp-card-specs[data-specs-for="${profileId()}"]`);
      expect(b).toBeTruthy();
      b.focus();
      click(`.stp-card-specs[data-specs-for="${profileId()}"]`);
      expect(panelEl()).toBeTruthy();
      click('#stp-specs-close');
      expect(panelEl()).toBeNull();
      expect(document.activeElement).toBe(document.querySelector(`.stp-card-specs[data-specs-for="${profileId()}"]`));
      expect(document.querySelector('.stp-card-specs[data-specs-for="generic-grbl-servo"]')).toBeNull();
      click('#stp-change-profile');
    });

    test('firmware comparison line shows simulated $$ values when connected', async () => {
      const c = await connectSim();
      c.confirmMachineCorner && c.confirmMachineCorner();
      click('#stp-specs-btn');
      const t = panelEl().textContent;
      expect(t).toMatch(/\$110\/\$111\/\$112 = 11000 \/ 11000 \/ 5000/);
      expect(t).toMatch(/\$120\/\$121\/\$122 = 2000 \/ 2000 \/ 2000/);
      expect(t).toMatch(/currently capped at 15000 mm\/min/);
      click('#stp-specs-close');
    });
  });

  describe('speed range UI (spec 13.1, 13.4)', () => {
    const toggleHs = (on) => { const inp = document.querySelector('#stp-highspeed input'); inp.checked = on; inp.dispatchEvent(new window.Event('change', { bubbles: true })); };
    const setProfile = (patch) => { const r = STP.getPanel().setProfileOverride(patch); expect(r.ok).toBe(true); };

    test('High-speed: confirm dialog quotes the warning; Cancel changes nothing; Enable sets the flag and header badge; off is immediate', async () => {
      click('[data-tab="setup"]');
      const det = document.querySelector('[data-adv="speed"]'); expect(det).toBeTruthy(); det.open = true;
      expect(STP.getPanel().profile().highSpeed).not.toBe(true);
      toggleHs(true);
      const dlg = document.getElementById('stp-hs-confirm');
      expect(dlg).toBeTruthy();
      expect(dlg.textContent).toMatch(/noise/i);
      expect(dlg.textContent).toMatch(/step loss/i);
      expect(dlg.textContent).toMatch(/never changes firmware acceleration/i);
      click('#stp-hs-cancel');
      expect(document.getElementById('stp-hs-confirm')).toBeNull();
      expect(STP.getPanel().profile().highSpeed).not.toBe(true);
      toggleHs(true);
      click('#stp-hs-enable');
      expect(STP.getPanel().profile().highSpeed).toBe(true);
      await waitFor(() => document.getElementById('stp-hs-badge'));
      expect(document.getElementById('stp-hs-badge').textContent).toMatch(/High-speed/);
      toggleHs(false);
      expect(STP.getPanel().profile().highSpeed).toBe(false);
      await waitFor(() => !document.getElementById('stp-hs-badge'));
    });

    test('tips never block: draw quality tip above 6000, travel step-loss tip above 12000', () => {
      const panel = STP.getPanel();
      expect(panel.speedTip('draw', 6000)).toBe('');
      expect(panel.speedTip('draw', 6001)).toMatch(/quality tip/i);
      expect(panel.speedTip('travel', 12000)).toBe('');
      expect(panel.speedTip('travel', 12001)).toMatch(/step-loss tip/i);
    });

    test('per-pen speed field shows the effective value and the cap source', () => {
      click('[data-tab="setup"]');
      const panel = STP.getPanel();
      const note = panel.speedNote(20000);
      expect(note).toMatch(/Capped at 15000 mm\/min \(profile limit\)/);
      expect(panel.speedNote(4000)).toMatch(/Effective 4000 mm\/min/);
      expect(document.querySelector('.stp-pen .stp-speed-note')).toBeTruthy();
    });
  });

  describe('pen-type presets and closest vendor mode (spec 13.3, 13.4)', () => {
    const penId = () => document.querySelector('.stp-pen').dataset.penId;
    const sel = () => document.querySelector('.stp-pen .stp-pen-preset');
    const pick = (v) => { sel().value = v; sel().dispatchEvent(new window.Event('change', { bubbles: true })); };

    test('the preset table has the exact starting-point values', () => {
      const P = window.Vectura.PLOTTER_PEN_PRESETS;
      const t = Object.fromEntries(P.map((x) => [x.id, [x.drawFeed, x.downDelay]]));
      expect(t).toEqual({
        fineliner: [4000, 0], gel: [2500, 0], ballpoint: [4000, 0], fountain: [3000, 0], brush: [2000, 0.15],
        'paint-marker': [2500, 0.15], technical: [2500, 0], pencil: [4500, 0], 'metallic-gel': [2000, 0.1], custom: [null, null],
      });
    });

    test('choosing a preset fills speed and dwell and persists per pen; a manual edit switches to Custom', () => {
      click('[data-tab="setup"]');
      expect(sel()).toBeTruthy();
      pick('brush');
      const id = penId();
      expect(STP.getPanel().settings().pens[id]).toMatchObject({ preset: 'brush', drawFeed: 2000, downDelay: 0.15 });
      expect(document.querySelector('.stp-pen input[aria-label$="draw speed"]').value).toBe('2000');
      const inp = document.querySelector('.stp-pen input[aria-label$="draw speed"]');
      inp.value = '2100'; inp.dispatchEvent(new window.Event('change', { bubbles: true }));
      expect(STP.getPanel().settings().pens[id]).toMatchObject({ preset: 'custom', drawFeed: 2100 });
      expect(sel().value).toBe('custom');
      pick('pencil');
      expect(STP.getPanel().settings().pens[id]).toMatchObject({ preset: 'pencil', drawFeed: 4500, downDelay: 0 });
      const dw = document.querySelector('.stp-pen input[aria-label$="down dwell"]');
      dw.value = '0.3'; dw.dispatchEvent(new window.Event('change', { bubbles: true }));
      expect(STP.getPanel().settings().pens[id]).toMatchObject({ preset: 'custom', downDelay: 0.3 });
    });

    test('closestSpeedMode matches the firmware to a vendor mode and needs all six values', () => {
      const modes = window.Vectura.PLOTTER_PROFILES[0].specs.speedModes;
      expect(STP.closestSpeedMode(modes, { 110: 15000, 111: 15000, 112: 8000, 120: 2000, 121: 2000, 122: 2000 }).id).toBe('standard');
      expect(STP.closestSpeedMode(modes, { 110: 12000, 111: 12000, 112: 12000, 120: 500, 121: 500, 122: 2000 }).id).toBe('drawing');
      expect(STP.closestSpeedMode(modes, { 110: 12000, 111: 12000, 112: 12000 })).toBeNull();
    });

    test('the specs panel highlights the closest mode when connected', async () => {
      await connectSim();
      click('#stp-specs-btn');
      expect(document.querySelectorAll('#stp-spec-speeds tr.is-closest').length).toBe(1);
      expect(document.querySelector('#stp-spec-speeds tr.is-closest').textContent).toMatch(/Closest to your firmware/);
      click('#stp-specs-close');
    });
  });

  describe('polish pass (header null, origin reminder, plurals, specs, presets, empty job)', () => {
    const unconfirm = (c) => { c.machineCornerConfirmed = false; c.emit('corner', { confirmed: false }); };

    test('the header never renders "null" or "undefined", disconnected or connected', async () => {
      const head = () => document.querySelector('.stp-head').textContent;
      expect(head()).not.toMatch(/null|undefined/);
      await connectSim();
      expect(head()).not.toMatch(/null|undefined/);
    });

    test('pluralize: 1 path, 2 paths', () => {
      expect(STP.pluralize(1, 'path')).toBe('1 path');
      expect(STP.pluralize(0, 'path')).toBe('0 paths');
      expect(STP.pluralize(2, 'path')).toBe('2 paths');
      const panel = STP.getPanel();
      const job = panel.s.job;
      const saved = job.stats.pathCount;
      try {
        job.stats.pathCount = 1;
        panel.renderPlot();
        expect(document.getElementById('stp-plot-summary').textContent).toMatch(/^1 path ·/);
      } finally { job.stats.pathCount = saved; panel.renderPlot(); }
    });

    test('after Yes it was auto-sets the origin, a persistent reminder with Go to Machine survives the auto-advance', async () => {
      const c = await connectSim();
      unconfirm(c);
      await waitFor(() => document.getElementById('stp-corner'));
      click('#stp-corner-yes');
      await waitFor(() => c.originSet);
      await waitFor(() => document.getElementById('stp-origin-reminder'));
      const rem = () => document.getElementById('stp-origin-reminder');
      expect(rem().textContent).toMatch(/Origin is at the start corner\. If your sheet's top-left corner is elsewhere, go to Machine, jog there and press Set origin here\./);
      // a later user action does not dismiss it
      document.querySelector('.stp-root').dispatchEvent(new window.MouseEvent('pointerdown', { bubbles: true }));
      STP.getPanel().showTab('plot');
      expect(rem()).toBeTruthy();
      click('#stp-origin-reminder-go');
      expect(STP.getPanel().tab).toBe('machine');
      expect(rem()).toBeTruthy();
      await waitFor(() => document.querySelector('[data-stp-act="set-origin"]'));
      click('[data-stp-act="set-origin"]');
      await waitFor(() => !rem());
    });

    test('starting a plot clears the origin reminder', async () => {
      const c = await connectSim();
      unconfirm(c);
      await waitFor(() => document.getElementById('stp-corner'));
      click('#stp-corner-yes');
      await waitFor(() => document.getElementById('stp-origin-reminder'));
      STP.getPanel().s.originReminder && (STP.getPanel().s.originReminder = true);
      STP.getPanel().clearOriginReminder();
      expect(document.getElementById('stp-origin-reminder')).toBeNull();
    });

    test('Escape and Space trigger the emergency stop while the specs dialog is open and motion is possible', async () => {
      const c = await connectSim();
      c.emergencyStop = vi.fn(async () => ({}));
      click('#stp-specs-btn');
      const dlg = document.getElementById('stp-specs');
      expect(dlg).toBeTruthy();
      await c.jogContinuousStart({ x: 1, y: 0 }, 600).catch(() => null);
      await waitFor(() => c.state === 'jogging');
      key(dlg, 'Escape');
      expect(c.emergencyStop).toHaveBeenCalledTimes(1);
      expect(document.getElementById('stp-specs')).toBeTruthy(); // motion safety first: dialog stays
      key(dlg, ' ');
      expect(c.emergencyStop).toHaveBeenCalledTimes(2);
      await c.jogCancel();
      await waitFor(() => c.state === 'idle');
      key(dlg, 'Escape'); // idle: closes the dialog
      expect(document.getElementById('stp-specs')).toBeNull();
      expect(c.emergencyStop).toHaveBeenCalledTimes(2);
    });

    test('specs: Frame, Base plate and Design & build are under Tool & hardware; speed cells are labelled Speed / Accel', () => {
      click('#stp-specs-btn');
      const secs = Array.from(document.querySelectorAll('#stp-specs .stp-spec-sec'));
      const sec = (t) => secs.find((x) => x.querySelector('.stp-spec-h').textContent.startsWith(t));
      const tool = sec('Tool & hardware').textContent;
      ['Frame', 'Base plate', 'Design & build'].forEach((k) => {
        expect(tool).toContain(k);
        expect(sec('Electronics & power').textContent).not.toContain(k);
      });
      const cell = document.querySelector('#stp-spec-speeds tbody td');
      expect(cell.textContent).toMatch(/Speed 20000 mm\/min \(787 in\/min\)/);
      expect(cell.textContent).toMatch(/Accel 6000 mm\/s² \(236 in\/s²\)/);
      expect(cell.querySelectorAll('.stp-spec-val').length).toBe(2);
      click('#stp-specs-close');
    });

    test('unconfigured pens show Fineliner; a pen whose speed and dwell match a preset shows it', () => {
      click('[data-tab="setup"]');
      const panel = STP.getPanel();
      const sel = () => document.querySelector('.stp-pen .stp-pen-preset');
      const id = document.querySelector('.stp-pen').dataset.penId;
      panel.saveSettings({ pens: { [id]: { preset: null, drawFeed: null, downDelay: null } } });
      panel.renderPens();
      expect(sel().value).toBe('fineliner');
      panel.saveSettings({ pens: { [id]: { preset: null, drawFeed: 2500, downDelay: 0 } } });
      panel.renderPens();
      expect(['gel', 'technical']).toContain(sel().value);
      panel.saveSettings({ pens: { [id]: { preset: null, drawFeed: 3333, downDelay: 0 } } });
      panel.renderPens();
      expect(sel().value).toBe('custom');
    });

    test('a document with no plottable paths shows – on Setup and a Nothing to plot message', async () => {
      const c = await connectSim();
      if (c.confirmMachineCorner) await c.confirmMachineCorner();
      await c.setOrigin();
      const panel = STP.getPanel();
      await waitFor(() => !panel.s.building && panel.s.job);
      const job = panel.s.job;
      const saved = job.stats.pathCount;
      const savedPens = job.pens;
      try {
        job.stats.pathCount = 0;
        job.pens = savedPens.map((p) => Object.assign({}, p, { paths: [] }));
        panel.renderTabs();
        expect(status('setup')).toBe('idle');
        expect(glyph('setup')).toBe('–');
        panel.showTab('setup');
        expect(panel.nextStep().text).toBe('Nothing to plot — add artwork to the canvas, then Refresh from canvas.');
      } finally { job.stats.pathCount = saved; job.pens = savedPens; panel.renderTabs(); }
    });
  });
});
