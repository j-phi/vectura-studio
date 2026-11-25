/**
 * Mirror migration, UI side (layer-effects 3B): opening an old document through the real file-open path
 * toasts what happened, kept containers carry the Legacy mirror tag, the group menu offers
 * "Convert to group effect", and the conversion is one undoable step.
 */
const fs = require('fs');
const path = require('path');
const { bootPresetCorpusApp } = require('../helpers/preset-corpus');

const FIX = path.resolve(__dirname, '../fixtures/mirror-migration');
const fixture = (name) => JSON.parse(fs.readFileSync(path.join(FIX, `${name}.json`), 'utf8'));

describe('Mirror migration UI', () => {
  let ctx;
  beforeAll(async () => { ctx = await bootPresetCorpusApp(); }, 60000);
  afterAll(() => { ctx?.cleanup(); });

  const openFixture = async (name) => {
    ctx.reset();
    const doc = JSON.parse(await ctx.saveProject());
    doc.state.engine = fixture(name);
    await ctx.openProject(JSON.stringify(doc));
  };
  const toasts = () => [...ctx.window.document.querySelectorAll('[role="status"], [role="alert"], .vx-toast, .toast')]
    .map((n) => n.textContent.trim());
  const items = (layer) => ctx.window.Vectura.UI.Menus.LayerContext._itemsFor(ctx.app.ui, layer);

  test('an all-converted document toasts the count and shows no legacy tag', async () => {
    await openFixture('chain-3-deep');
    expect(toasts().some((t) => t.includes('Converted 1 mirror group to a group effect.'))).toBe(true);
    ctx.app.ui.renderLayers();
    expect(ctx.window.document.querySelector('.l6-legacy')).toBeNull();
  });

  test('a kept container shows the tag and a Convert item; converting is one undo step', async () => {
    await openFixture('branching-noncommuting');
    const msgs = toasts();
    expect(msgs.some((t) => t.includes('Converted 1 mirror group to a group effect.')
      && t.includes('1 nested mirror kept as a legacy group because its result would change.'))).toBe(true);

    const { app, window } = ctx;
    app.ui.renderLayers();
    const tag = window.document.querySelector('.l6-legacy[data-legacy-mirror="m1"]');
    expect(tag && tag.textContent).toBe('Legacy mirror');

    const m1 = app.engine.layers.find((l) => l.id === 'm1');
    const convert = items(m1).find((i) => i.key === 'convert-legacy-mirror');
    expect(convert && convert.label).toBe('Convert to group effect');
    // A group effect has no such item.
    expect(items(app.engine.layers.find((l) => l.id === 'm2')).some((i) => i.key === 'convert-legacy-mirror')).toBe(false);

    const histBefore = app.history.length;
    window.document.querySelector('[data-legacy-convert="m1"]').click(); // the row button, same path as the menu item
    const after = app.engine.layers.find((l) => l.id === 'm1');
    expect([after.groupType, after.modifier, after.effects.map((e) => e.type)]).toEqual(['group', null, ['mirror']]);
    expect(app.history.length).toBe(histBefore + 1);
    expect(toasts().some((t) => t.includes('Converted. The result changed because nested mirrors now run inside out.'))).toBe(true);
    app.ui.renderLayers();
    expect(window.document.querySelector('.l6-legacy')).toBeNull();

    app.undo();
    const undone = app.engine.layers.find((l) => l.id === 'm1');
    expect([undone.groupType, undone.containerRole, undone.legacyMirror]).toEqual(['modifier', 'modifier', true]);
    expect(undone.effects).toEqual([]);
  });
});
