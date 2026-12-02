# Wave 0 foundation interfaces

Shared, UI-free core modules. All are IIFEs that register on `window.Vectura` (or `globalThis` in
workers/tests) and are pure and deterministic. Lengths are document millimetres. None of them is loaded by
`index.html` yet; the lead adds the script tags (order below).

```html
<script src="src/config/fields.js"></script>
<script src="src/config/tone.js"></script>
<script src="src/core/fields/field-map.js"></script>
<script src="src/core/tone/tone-map.js"></script>
<script src="src/core/tone/stroke-styles.js"></script>
<script src="src/core/param-schema.js"></script>
<script src="src/core/preview-scheduler.js"></script>
```

Place them after `src/core/rng.js`, `src/core/noise-rack.js` and `src/core/algorithms/image-source-util.js`
(ToneMap needs `Vectura.ImageSource`) and before `src/core/algorithms/index.js`.

Tests load them without a DOM through `tests/helpers/load-foundation-modules.js`.

## F1. `Vectura.FieldMap` (`src/core/fields/field-map.js`, config `Vectura.FIELD_CONFIG`)

A raster over a document rectangle with named channels. Node-sampled: node `(i,j)` is at
`(x0 + i*cell, y0 + j*cell)`. If `widthMm/cell * heightMm/cell` would exceed `maxCells`, the cell grows.

```js
const f = new Vectura.FieldMap({
  widthMm: 210, heightMm: 297, cellSizeMm: 1,
  channels: {
    density: { type: 'scalar', min: 0, max: 1, default: 0 },
    flow: { type: 'angle' }, // stored as (cos, sin): blending never wraps at +/-pi
  },
});
f.stamp('density', 50, 60, { radiusMm: 12, strength: 0.5, falloff: 'smooth', softness: 0.35, mode: 'add', value: 1 });
f.stroke('flow', polyline, { radiusMm: 8, mode: 'set', followStroke: true }); // paints stroke direction
f.sample('density', x, y);          // bilinear, edge-clamped
f.sample('flow', x, y);             // radians; f.sampleStrength('flow', x, y) is 0 where never painted
f.fill('density', 0.2); f.clear();  // clear() resets to channel defaults (angle: unset)
const snap = f.snapshot(); /* ... edit ... */ f.restore(snap); // exact undo
const doc = f.serialize();          // JSON-safe: { v:1, ..., channels:{ name:{ data: base64(RLE) } } }
const g = Vectura.FieldMap.deserialize(doc);
```

- Modes: `add`, `subtract`, `set` (lerp toward `value`), `erase` (lerp toward the channel default). Angle channels treat
  `add`/`set` as blend toward the angle and `erase`/`subtract` as fade out.
- Angle channels are directional, not nematic: a direction theta and theta+pi are opposite vectors and cancel when
  blended or sampled between nodes. Fold lines (axial data) to a half-turn before painting if that is what you mean.
- Falloffs: `linear`, `smooth`, `sharp`, `constant`. `softness` (0..1) feathers the outer band of the radius.
- Serialization is quantized (scalars to 8 bits over `[min,max]`, angle components to int8), sorted by channel name,
  so identical fields give identical bytes. `deserialize` throws on a newer `v`. Bump `FIELD_CONFIG.version` and
  branch in `deserialize` for any future format change.

## F2. `Vectura.ToneMap` and `Vectura.ToneStyles` (`src/core/tone/*`, config `Vectura.TONE_CONFIG`)

```js
const tone = Vectura.ToneMap.fromImageData(imageData, {
  x0: 0, y0: 0, widthMm: 200, heightMm: 150, cellSizeMm: 0.5,
  brightness: 0, contrast: 0.2, gamma: 1.2, blackPoint: 0.05, whitePoint: 0.95, blurMm: 1,
  invert: false, autoInvert: true, paperLuminance: 0.05, // dark paper flips coverage
});
const fromField = Vectura.ToneMap.fromField(fieldMap, 'density'); // channel [min,max] -> coverage 0..1
tone.sample(xMm, yMm);                    // coverage 0..1 (1 = full ink)
tone.withAdjustments({ gamma: 2 });       // re-derived from the source luminance (not stacked)

const paths = Vectura.ToneStyles.generate('hatch', tone, { angleDeg: 45, spacingMm: 0.6, penWidthMm: 0.3 }, rng);
Vectura.ToneStyles.register('crosshatch', { label: 'Crosshatch', defaults: {}, generate(toneMap, params, rng) { return paths; } });
Vectura.ToneStyles.list(); Vectura.ToneStyles.get('hatch'); Vectura.ToneStyles.minGapMm(penWidthMm);
```

- Adjustment order (luminance domain, 1 = white): brightness, contrast, levels, gamma (`L^(1/gamma)`, as
  `ImageSource.adjust`), blur, then coverage `= 1 - L`, `invert`, auto-invert.
- Paths are arrays of `{x, y}` with a `.meta` object, the normal engine format (`meta.algorithm = 'tone-hatch'`).
- `hatch`: candidate lines at one fixed pitch, clamped to `>= minGapPenFactor (1.5) x penWidthMm`; each is drawn only
  where coverage exceeds its radical-inverse threshold, so local spacing is about `pitch / coverage`. No two parallel
  lines are ever closer than the clamped pitch. Other styles should respect `ToneStyles.minGapMm()` too.
  Work is capped by `TONE_CONFIG.hatch.maxLines` and `maxSamples` (overridable per call): pitch is enlarged to fit the
  line cap (never below the pen clamp) and the sampling step to fit the total sample budget. Runs extend half a step
  past their first and last "on" sample, so single-sample runs are kept.

## F3. `Vectura.ParamSchema` (`src/core/param-schema.js`)

```js
const schema = Vectura.ParamSchema.create([
  { id: 'spacing', type: 'range', default: 2, min: 0.5, max: 10, step: 0.1, randomRange: [1, 5] },
  { id: 'jitter', type: 'range', default: 0, min: 0, max: 1, step: 0.01, seedRelevant: (p) => p.jitter > 0 },
  { id: 'style', type: 'select', default: 'a', options: [{ value: 'a' }, { value: 'b' }] },
  { id: 'extra', type: 'range', default: 1, min: 0, max: 9, showIf: (p) => p.style === 'b' },
  { id: 'seed', type: 'range', role: 'seed', default: 1, min: 0, max: 9999 },
]);
schema.defaults();  schema.clamp(params);  schema.validate(params); // { ok, errors:[{id,message}], params }
schema.randomize(params, { locks, scope, rng });  // new object; locked + hidden ids and the seed are untouched
schema.rerollSeed(params, { locks, rng });
schema.seedAffectsOutput(params);                  // { affects, ids }, for a "seed has no effect" notice
```

- Types: `range`, `angle`, `checkbox`, `select`, `rangeDual` (`minKey`/`maxKey`), anything else passes through.
- Locks use the existing padlock shape (`{ [id]: true }`; with `scope`, `locks[scope][id]`, like
  `params.pendulumParamLocks[pendulumId]`) or a function `(id) => boolean`.
- Randomization matches `RandomizationUtils` (10% inset of the range unless `randomRange`/`randomMin`/`randomMax`
  is given, step snapping). It does not replace it; new algorithms opt in.
- `randomize` and `rerollSeed` use `Math.random` unless `random` or an `rng` (with `nextFloat`) is passed; pass one
  for reproducible results.

## F4. `Vectura.PreviewScheduler` (`src/core/preview-scheduler.js`)

```js
const sched = Vectura.PreviewScheduler.create({ adapter: 'microtask' }); // or 'idle', or 'worker' + { worker }
const h = sched.request('layer-3', {
  delayMs: 40,                       // optional debounce
  draft: (ctx) => quickPreview(),    // optional: fast pass first
  run: (ctx) => fullPreview(),       // ctx.isStale() lets long jobs bail out
  onDraft: apply, onResult: apply, onError: report,
});
const { status, result } = await h.promise; // 'applied' | 'stale' | 'cancelled' | 'error'; never rejects
h.cancel(); sched.cancel('layer-3'); sched.cancelAll(); sched.destroy();
```

- A newer request for the same key supersedes the old one: its callbacks never fire and its promise resolves `stale`.
  Different keys are independent.
- Worker adapter protocol: to worker `{type:'job', id, key, stage:'draft'|'full', payload}` and `{type:'cancel', id, key}`;
  from worker `{type:'result', id, stage, result}` or `{type:'error', id, message}`. Replies for non-current ids and
  drafts arriving after the full result are dropped. Pass `createWorker` + `terminateOnSupersede: true` to terminate
  and lazily recreate the worker on supersession (the ComposeClient behaviour). The worker is shared by all keys,
  so terminating it also settles every other started in-flight job on it as `stale` (and clears `isBusy`); callers
  re-request if they still want those. Chosen over a worker per key for simplicity and bounded thread count.
- A throwing `onDraft`/`onResult` settles the job as `error` (and calls `onError`); a throwing `onError` is swallowed.
- `timers`, `idle` and `microtask` options inject scheduling primitives for tests.

## F5. `Vectura.InkMix` — ink roles and the pen-count fallback (`src/core/ink-mix.js`, w2-ink-a)

An ink set names five roles in order: Key, Shadow, Accent, Tint, Paper (`Vectura.INK_SETS.ROLES`). Pen i of the
sheet carries role i. Choosing n pens (1 to 5) uses the first n roles; a role without its own pen falls back along
`INK_SETS.FALLBACK` (Tint -> Accent -> Shadow -> Key; Paper -> Tint -> ...), so any n gives a coherent sheet.

```js
const M = Vectura.InkMix;
M.resolveRole('tint', 3);                         // 'accent'  (the role that supplies Tint at 3 pens)
M.penIndexForRole('tint', 3);                     // 2
M.resolvePenId('tint', { pens, count: 3 });       // id of pens[2]; defaults: pens = SETTINGS.pens, count = sheetCount()
M.resolvePen('key');                              // pen object (pens[0] when nothing else matches)
M.sheetCount() / M.setSheetCount(n);              // SETTINGS.inkMix.count, else min(pens, 5); not saved with the document
M.screenAngles(n, base);                          // pen i at base + 180 * i / n degrees
```

- A generator or tone style requests a role instead of a pen index: set `path.meta.role = 'accent'` on its paths
  (or `entry.role` on an Image Trace stack entry). Image Trace resolves it to `meta.penId` at generation time, so a
  palette change (pen colors) repaints without regenerating geometry, and a pen-count change regenerates.
- `INK_SETS.UI` holds the panel copy; `Vectura.InkLibrary` (`src/core/ink-library.js`) is the "My ink sets"
  `UserLibraryStore` (key `vectura.inkSets`), separate from any document.
- Applying a set (`UI.InkSetPanel.applySet`) adds the pens the count needs and never recolors existing pens unless
  `recolor: true`.
