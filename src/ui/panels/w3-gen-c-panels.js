/* w3-gen-c: Code layer panel (editor, example picker, declared parameter sliders, status and errors). */
(() => {
  const G = typeof window !== 'undefined' ? window : globalThis;
  const Vectura = (G.Vectura = G.Vectura || {});
  const UI = (Vectura.UI = Vectura.UI || {});
  const W3GenC = (UI.W3GenC = UI.W3GenC || {});

  const mk = (tag, cls, text) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = text;
    return el;
  };

  const STATUS_TEXT = {
    running: 'Running in the sandbox...',
    ok: 'Done.',
    capped: 'Done, but the output was cut off.',
    empty: 'Write a sketch to draw.',
    noworker: 'Web Workers are not available here.',
  };

  // hooks: { edit() snapshots history once per edit session, live() regenerates, rebuild() rebuilds the panel }.
  W3GenC.mountCodeSketch = (target, layer, hooks) => {
    const CS = Vectura.CodeSketch;
    const cfg = Vectura.CODE_SKETCH_CONFIG;
    if (!CS || !cfg) return null;
    const params = layer.params;
    if (!params.sketchParams || typeof params.sketchParams !== 'object') params.sketchParams = {};

    const root = mk('div', 'w3gc-code mb-4');
    root.setAttribute('data-w3gc', 'code-sketch');

    // Example picker
    const pickRow = mk('div', 'flex items-center gap-2 mb-2');
    pickRow.appendChild(mk('label', 'control-label mb-0', 'Example'));
    const pick = mk('select', 'w3gc-example flex-1 bg-vectura-bg border border-vectura-border p-1 text-xs');
    pick.setAttribute('aria-label', 'Load an example sketch');
    const blank = mk('option', '', 'Choose...');
    blank.value = '';
    pick.appendChild(blank);
    cfg.examples.forEach((ex) => { const o = mk('option', '', ex.label); o.value = ex.id; pick.appendChild(o); });
    pickRow.appendChild(pick);
    root.appendChild(pickRow);

    // Editor
    const area = mk('textarea', 'w3gc-editor value-input w-full bg-vectura-bg border border-vectura-border p-2 text-xs');
    area.rows = 16;
    area.spellcheck = false;
    area.setAttribute('autocapitalize', 'off');
    area.setAttribute('autocomplete', 'off');
    area.setAttribute('aria-label', 'Sketch source code');
    area.setAttribute('wrap', 'off');
    area.style.cssText = 'height:190px;min-height:120px;resize:vertical;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;line-height:1.45;tab-size:2;white-space:pre;overflow:auto;';
    area.value = params.source == null ? '' : String(params.source);
    root.appendChild(area);

    const status = mk('div', 'w3gc-status text-[10px] mt-1');
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    root.appendChild(status);

    const paramBox = mk('div', 'w3gc-params mt-2');
    root.appendChild(paramBox);
    const logBox = mk('pre', 'w3gc-log text-[10px] text-vectura-muted mt-2');
    logBox.style.cssText = 'white-space:pre-wrap;max-height:90px;overflow:auto;margin:0;';
    root.appendChild(logBox);

    const help = mk('details', 'text-[10px] text-vectura-muted mt-2');
    help.appendChild(mk('summary', 'cursor-pointer', 'Sketch commands'));
    help.appendChild(mk('div', 'mt-1', 'Millimetres, y grows down, origin at the top-left of the margin. Variables width, height, seed. param(name, value, {min, max, step, label}) adds a slider.'));
    help.appendChild(mk('div', 'mt-1', 'Draw: line, rect, ellipse, circle, triangle, quad, arc, bezier, polygon, beginShape, vertex, endShape(CLOSE). Move: translate, rotate, scale, push, pop. Random: random, noise, randomSeed, noiseSeed.'));
    help.appendChild(mk('div', 'mt-1', 'Turtle (degrees, heading 0 is up): forward, back, left, right, penUp, penDown, goto, jump, home, save, restore.'));
    root.appendChild(help);

    const selectLine = (line) => {
      const lines = area.value.split('\n');
      if (!(line >= 1 && line <= lines.length)) return;
      let start = 0;
      for (let i = 0; i < line - 1; i++) start += lines[i].length + 1;
      area.focus();
      area.setSelectionRange(start, start + lines[line - 1].length);
    };

    let paramSig = '';
    const renderParams = (declared) => {
      const sig = JSON.stringify(declared.map((d) => [d.name, d.type, d.min, d.max, d.step, d.label]));
      if (sig === paramSig) return;
      paramSig = sig;
      paramBox.replaceChildren();
      if (!declared.length) return;
      paramBox.appendChild(mk('div', 'control-section-hint', 'Sketch parameters'));
      declared.forEach((d) => {
        const row = mk('div', 'w3gc-param flex items-center gap-2 mb-1');
        row.setAttribute('data-param', d.name);
        const label = mk('label', 'text-[11px] text-vectura-muted', d.label);
        label.style.minWidth = '84px';
        row.appendChild(label);
        const cur = params.sketchParams[d.name];
        if (d.type === 'checkbox') {
          const box = mk('input');
          box.type = 'checkbox';
          box.checked = cur == null ? !!d.value : !!cur;
          box.setAttribute('aria-label', d.label);
          box.onchange = () => { hooks.edit(); params.sketchParams = { ...params.sketchParams, [d.name]: box.checked }; hooks.live(); };
          row.appendChild(box);
        } else {
          const range = mk('input', 'flex-1');
          range.type = 'range';
          range.min = d.min; range.max = d.max; range.step = d.step === 'any' ? (d.max - d.min) / 200 : d.step;
          const val = Number.isFinite(Number(cur)) && cur != null && cur !== '' ? Number(cur) : d.value;
          range.value = val;
          range.setAttribute('aria-label', d.label);
          const out = mk('span', 'text-[10px] text-vectura-muted', String(+val.toFixed(3)));
          out.style.minWidth = '42px';
          out.style.textAlign = 'right';
          let pushed = false;
          range.oninput = () => {
            if (!pushed) { hooks.edit(); pushed = true; }
            const n = Number(range.value);
            out.textContent = String(+n.toFixed(3));
            params.sketchParams = { ...params.sketchParams, [d.name]: n };
            hooks.live();
          };
          range.onchange = () => { pushed = false; };
          row.append(range, out);
        }
        paramBox.appendChild(row);
      });
    };

    const renderStatus = () => {
      const r = CS.report(params) || { state: 'empty', declared: [], logs: [] };
      status.replaceChildren();
      status.className = 'w3gc-status text-[10px] mt-1';
      if (r.error) {
        status.classList.add('w3gc-error');
        status.style.color = 'var(--vectura-danger, #f87171)';
        const where = r.error.line ? `Line ${r.error.line}: ` : '';
        const msg = mk('span', '', `${where}${r.error.message}`);
        status.appendChild(msg);
        if (r.error.line) {
          const jump = mk('button', 'text-vectura-accent ml-2 underline', 'Go to line');
          jump.type = 'button';
          jump.onclick = () => selectLine(r.error.line);
          status.appendChild(jump);
        }
        if (r.showingLastGood) status.appendChild(mk('div', 'text-vectura-muted', 'Showing the last good result.'));
      } else {
        status.style.color = '';
        const bits = [STATUS_TEXT[r.state] || ''];
        if (r.notice && r.state !== 'noworker') bits.push(r.notice);
        if (r.stats && (r.state === 'ok' || r.state === 'capped')) bits.push(`${r.stats.paths} paths, ${r.stats.points} points, ${r.stats.ms} ms.`);
        status.textContent = bits.filter(Boolean).join(' ');
      }
      status.setAttribute('data-state', r.state || 'empty');
      renderParams(r.declared || []);
      const logs = r.logs || [];
      logBox.textContent = logs.join('\n');
      logBox.style.display = logs.length ? '' : 'none';
    };

    // Editing
    let pushed = false;
    const setSource = (next) => {
      if (params.source === next) return;
      if (!pushed) { hooks.edit(); pushed = true; }
      params.source = next;
      hooks.live();
    };
    area.addEventListener('input', () => setSource(area.value));
    area.addEventListener('change', () => { pushed = false; });
    area.addEventListener('blur', () => { pushed = false; });
    area.addEventListener('keydown', (e) => {
      if (e.key !== 'Tab' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      const { selectionStart: a, selectionEnd: b } = area;
      area.value = `${area.value.slice(0, a)}  ${area.value.slice(b)}`;
      area.setSelectionRange(a + 2, a + 2);
      setSource(area.value);
    });
    pick.onchange = () => {
      const ex = cfg.examples.find((e) => e.id === pick.value);
      pick.value = '';
      if (!ex) return;
      hooks.edit();
      params.source = ex.source;
      params.sketchParams = {};
      area.value = ex.source;
      paramSig = '';
      hooks.live();
    };

    const off = CS.subscribe((p) => {
      if (!root.isConnected) { off(); return; }
      if (p === params) renderStatus();
    });
    renderStatus();
    target.appendChild(root);
    return root;
  };
})();
