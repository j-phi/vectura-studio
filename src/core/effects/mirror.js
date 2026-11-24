/*
 * Vectura Studio - Mirror as an effect (registers into Vectura.Effects).
 * A thin wrapper over Modifiers.applyModifierToPaths. The effect's anchor is
 * handed to the legacy kernels as synthetic bounds {width: 2*ax, height: 2*ay},
 * because the kernels centre every axis on bounds/2 (exact, no math change).
 */
(() => {
  const Vectura = (window.Vectura = window.Vectura || {});
  const E = Vectura.Effects;
  const CFG = Vectura.EFFECTS_CONFIG || {};
  if (!E || !E.register) return;
  const D = (CFG.defaults || {}).mirror || {};

  const SUBTYPES = [
    { id: 'line', label: 'Line', make: () => Vectura.Modifiers.createMirrorLine(0, { angle: 90 }) },
    { id: 'radial', label: 'Radial', make: () => Vectura.Modifiers.createRadialMirror(0, { count: 6, mode: 'dihedral' }) },
    { id: 'arc', label: 'Arc', make: () => Vectura.Modifiers.createArcMirror(0, { radius: 80, arcStart: -180, arcEnd: 180 }) },
    { id: 'wallpaper', label: 'Wallpaper', make: () => Vectura.Modifiers.createWallpaperMirror(0, { group: 'p4m', tileWidth: 60, tileHeight: 60 }) },
  ];

  const defaults = (subtype) => {
    const sub = SUBTYPES.find((s) => s.id === subtype) || SUBTYPES[0];
    return { ...D, mirrors: [sub.make()] };
  };

  E.register('mirror', {
    label: (CFG.labels || {}).mirror || 'Mirror',
    category: 'mirror',
    menuGroup: 'Mirror',
    subtypes: SUBTYPES.map((s) => ({ id: s.id, label: s.label, defaults: () => defaults(s.id) })),
    defaults,
    schema: [
      {
        key: 'center', label: 'Center', type: 'seg',
        options: [{ value: 'layer', label: 'Layer' }, { value: 'page', label: 'Page' }],
      },
      { key: 'mirrors', label: 'Mirrors', type: 'custom' },
    ],
    envelope: { strength: false, falloff: false, seed: false },
    pointwise: false,
    needsResample: false,
    keepMeta: true,
    apply(paths, p, ctx) {
      const a = (p.center === 'page' ? ctx.pageAnchor : ctx.anchor) || ctx.anchor || { x: 0, y: 0 };
      const bounds = { width: 2 * a.x, height: 2 * a.y };
      return Vectura.Modifiers.applyModifierToPaths(
        paths,
        { type: 'mirror', enabled: true, mirrors: p.mirrors || [] },
        bounds,
      );
    },
    summary(p) {
      const m = (p.mirrors || []).filter((x) => x && x.enabled !== false);
      if (!m.length) return 'no axes';
      const kind = m[0].type || 'line';
      const more = m.length > 1 ? ` +${m.length - 1}` : '';
      return `${kind}${more} · ${p.center === 'page' ? 'page' : 'layer'}`;
    },
  });
})();
