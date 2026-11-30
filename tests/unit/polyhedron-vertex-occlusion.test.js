/**
 * Regression test for audit defect D1 (WU-R1): polyhedron `vertexOcclusionMode`
 * ('Point Fill' → 'Outline Only' / 'Hide Interior') was BROKEN.
 *
 * Before the fix, `buildVertexMarkers` consulted only each vertex's own
 * front-face flag to decide visibility, and the 'occlude' branch merely pushed a
 * screen-space clip mask — it never DROPPED a vertex glyph that sat behind a
 * NEARER opaque front face. So on the convex default buckyball (and on any
 * convex solid) 'outline' and 'occlude' rendered identically, and the control
 * read as dead.
 *
 * The fix wires 'occlude' (label 'Hide Interior') to TRUE face occlusion: a
 * vertex glyph is dropped when its projected (x,y) point falls inside a front
 * face whose camera depth is nearer than the vertex's own depth (with a small
 * edge tolerance so a vertex never occludes itself / its incident faces). The
 * 'outline' branch is untouched, so default output stays byte-identical.
 *
 * Geometric reality (from the design): convex solids have NO vertex hidden
 * behind a nearer face, so 'occlude' is correctly a no-op there. The fix only
 * manifests on a self-occluding configuration. The fixture below applies heavy
 * `twist` + `shard` to an icosahedron and renders ALL faces (surfaceMode:'all'),
 * so the far-side vertices genuinely project behind nearer front faces.
 */
const { loadVecturaRuntime } = require('../helpers/load-vectura-runtime');

describe('Polyhedron — vertexOcclusionMode true face occlusion (audit D1)', () => {
  let runtime;

  beforeAll(async () => {
    runtime = await loadVecturaRuntime();
  });

  afterAll(() => runtime.cleanup());

  const generate = (overrides = {}) => {
    const { AlgorithmRegistry, SeededRNG, SimpleNoise, ALGO_DEFAULTS } = runtime.window.Vectura;
    const base = JSON.parse(JSON.stringify(ALGO_DEFAULTS.polyhedron));
    delete base.label;
    delete base.is3d;
    delete base.preset;
    return AlgorithmRegistry.polyhedron.generate(
      { ...base, ...overrides },
      new SeededRNG(42),
      new SimpleNoise(42),
      { width: 400, height: 400 },
    );
  };

  // A vertex glyph path is tagged with an integer `meta.vertex` index (0..N).
  const countVertexGlyphs = (paths) =>
    paths.filter((p) => p.meta && typeof p.meta.vertex === 'number').length;

  // Geometry signature: path count | total point count | total length.
  const signature = (paths) => {
    let points = 0;
    let length = 0;
    for (const path of paths) {
      points += path.length;
      for (let i = 1; i < path.length; i++) {
        length += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
      }
    }
    return `${paths.length}|${points}|${length.toFixed(4)}`;
  };

  // NAMED self-occluding fixture. Verified (during impl) to put front-mesh
  // vertices behind nearer front faces: a heavily twisted + sharded icosahedron
  // with every face rendered.
  const SELF_OCCLUDING = {
    solidType: 'icosahedron',
    twist: 170,
    shard: 90,
    showVertices: true,
    showFaces: true,
    showEdges: false,
    surfaceMode: 'all',
    faceOpacityMode: 'seeThrough',
  };

  it("'occlude' drops STRICTLY FEWER vertex glyphs than 'outline' on a self-occluding solid", () => {
    const outlineGlyphs = countVertexGlyphs(generate({ ...SELF_OCCLUDING, vertexOcclusionMode: 'outline' }));
    const occludeGlyphs = countVertexGlyphs(generate({ ...SELF_OCCLUDING, vertexOcclusionMode: 'occlude' }));

    // 'outline' keeps every candidate vertex glyph.
    expect(outlineGlyphs).toBeGreaterThan(0);
    // 'occlude' must hide at least one vertex that falls behind a nearer face.
    // (Pre-fix this was EQUAL — the Red failure.)
    expect(occludeGlyphs).toBeLessThan(outlineGlyphs);
  });

  it("default vertexOcclusionMode is 'outline' (occlude is NOT the default)", () => {
    const { ALGO_DEFAULTS } = runtime.window.Vectura;
    expect(ALGO_DEFAULTS.polyhedron.vertexOcclusionMode).toBe('outline');
  });

  it("default-params output is unaffected (omitting the key === passing 'outline')", () => {
    // Default config uses 'outline'; the fix only touches the 'occlude' branch,
    // so the default render is byte-identical to passing 'outline' explicitly.
    const noKey = signature(generate({}));
    const explicitOutline = signature(generate({ vertexOcclusionMode: 'outline' }));
    expect(noKey).toBe(explicitOutline);
  });

  it("baseline-neutral: default 'outline' signature is unchanged by the fix (pinned)", () => {
    // The 'outline' branch is untouched by the D1 wiring. This pins the exact
    // signature of the default polyhedron so any accidental change to the
    // outline path is caught.
    //
    // The TOPOLOGY half of the pin (159 paths | 1294 points) is the original
    // pre-D1 capture and must never move. The total-length half was re-pinned
    // when the buckyball was corrected to build at its true circumradius: the
    // default polyhedron IS a buckyball, so it grew 15.14% and the traced length
    // went 5975.2134 → 6720.8148. (Not 15.14% more length, because the vertex
    // glyphs are fixed-radius dots that do not scale with the solid.) Nothing
    // about the outline path itself changed — the identical path/point counts
    // are the proof. See scene3d-buckyball-radius-migration.test.js.
    const sig = signature(generate({ vertexOcclusionMode: 'outline' }));
    expect(sig.split('|').slice(0, 2).join('|')).toBe('159|1294');
    expect(sig).toBe('159|1294|6720.8148');
  });

  it("the self-occluding fixture preserves outline geometry with the mode omitted", () => {
    const outlines = generate({ ...SELF_OCCLUDING, vertexOcclusionMode: 'outline' });
    expect(JSON.stringify(outlines)).toBe(JSON.stringify(generate(SELF_OCCLUDING)));
    // The shard pattern is deterministic, including with the outline mode omitted.
    expect(signature(outlines)).toBe('160|1540|18393.9659');
  });
});
