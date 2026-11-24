/*
 * Mirror panel DOM-structure snapshots (layer-effects 1C).
 *
 * The snapshots were recorded on the hand-rolled panel BEFORE it was rebuilt on
 * the shared design-system components (StackRow, TypePicker, PictureToggle,
 * PairedSlider, DialSlider). The rebuilt panel must still match them once the
 * additive generic hooks (vx-* classes, data-vx-* attributes, --vx-* custom
 * properties) are normalised away, so a regression in the Mirror markup fails here.
 *
 * Re-recording (only when the Mirror markup changes on purpose): run against a checkout of the
 * commit whose DOM you want to keep, MIRROR_DOM_ROOT=<checkout> npm run test:vitest -- run <this file> -u.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

const normalise = (html) =>
  html
    .replace(/\bdata-vx-[\w-]+(="[^"]*")?/g, '')
    .replace(/--vx-[\w-]+:\s*[^;"]*;?\s*/g, '')
    .replace(/\s+class="([^"]*)"/g, (_, c) => {
      const kept = c.split(/\s+/).filter((t) => t && !/^vx-/.test(t));
      return kept.length ? ` class="${kept.join(' ')}"` : '';
    })
    .replace(/\s+style=""/g, '')
    // Whitespace is not structure: collapse runs, drop it beside tags and before closing quotes.
    .replace(/;\s+"/g, ';"')
    .replace(/\s+/g, ' ')
    .replace(/\s*(<[^>]+>)\s*/g, '\n$1\n')
    .replace(/\n+/g, '\n')
    .replace(/\s+>/g, '>')
    .trim();

describe('MirrorPanel DOM structure (snapshot of the pre-component markup)', () => {
  let runtime, MirrorPanel, Modifiers, document;

  beforeEach(async () => {
    runtime = await loadVecturaRuntime(process.env.MIRROR_DOM_ROOT ? { rootDir: process.env.MIRROR_DOM_ROOT } : undefined);
    MirrorPanel = runtime.window.Vectura.UI.MirrorPanel;
    Modifiers = runtime.window.Vectura.Modifiers;
    document = runtime.document;
  });
  afterEach(() => runtime?.cleanup());

  const mk = (mirror) => ({
    id: 'L1', name: 'Mirror Group', isGroup: true, containerRole: 'modifier',
    modifier: Modifiers.createModifierState('mirror', { mirrors: [mirror] }),
  });
  const ctx = () => ({
    app: { pushHistory() {} },
    getModifierState: (l) => l.modifier,
    refreshModifierLayer() {},
  });
  const dom = (layer, steps) => {
    const container = document.createElement('div');
    MirrorPanel.build(ctx(), layer, container);
    if (steps) steps(container);
    return normalise(container.innerHTML);
  };
  const stable = (m) => { m.id = 'mirror-1'; return m; };

  test.each([
    ['line', () => stable(Modifiers.createMirrorLine(0))],
    ['radial', () => stable(Modifiers.createRadialMirror(0))],
    ['arc', () => stable(Modifiers.createArcMirror(0))],
  ])('%s editor', (_, make) => {
    expect(dom(mk(make()))).toMatchSnapshot();
  });

  test('wallpaper editor (build mode panel chrome)', () => {
    runtime.window.Vectura.SETTINGS.wallpaperPanelMode = 'build';
    const html = dom(mk(stable(Modifiers.createWallpaperMirror(0))));
    expect(html).toMatchSnapshot();
  });

  test('picker: replace mode marks the current type', () => {
    const layer = mk(stable(Modifiers.createArcMirror(0)));
    expect(dom(layer, (c) => c.querySelector('[data-act="change-type"]').click())).toMatchSnapshot();
  });

  test('picker: new mode', () => {
    const layer = mk(stable(Modifiers.createMirrorLine(0)));
    expect(dom(layer, (c) => c.querySelector('.mp-stack-add').click())).toMatchSnapshot();
  });

  test('stack states: disabled + locked row, multiplier badge', () => {
    const a = stable(Modifiers.createRadialMirror(0));
    a.enabled = false; a.locked = true;
    const b = Modifiers.createRadialMirror(1); b.id = 'mirror-2';
    const c = Modifiers.createRadialMirror(2); c.id = 'mirror-3';
    const layer = {
      id: 'L1', name: 'Mirror Group', isGroup: true, containerRole: 'modifier',
      modifier: Modifiers.createModifierState('mirror', { mirrors: [a, b, c] }),
    };
    expect(dom(layer)).toMatchSnapshot();
  });
});
