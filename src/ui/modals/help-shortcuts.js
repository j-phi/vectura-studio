/**
 * Vectura help-shortcuts modal (Phase 3 extraction).
 *
 * Exposes window.Vectura.UI.Modals.HelpShortcuts — the multi-tab Help Guide
 * modal triggered by the View > Help button, the F1 shortcut, and the `?`
 * shortcut.
 *
 * Methods installed onto UI.prototype:
 *   - buildHelpContent
 *   - _applyHelpPlatform
 *   - openHelp
 *
 * DI bag: {} (no IIFE-local dependencies — body is fully static markup).
 *
 * The modal composes the `this.openModal` / `this.closeModal` primitives
 * provided by `src/ui/overlays/modal.js`.
 *
 * Compile gate at tests/unit/modals/help-shortcuts-compile.test.js.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = G.Vectura = G.Vectura || {};
  const UI = Vectura.UI = Vectura.UI || {};
  const Modals = UI.Modals = UI.Modals || {};

  let DEPS = null;

  const requireDeps = (name) => {
    if (!DEPS) {
      throw new Error(
        `HelpShortcuts.${name} invoked before HelpShortcuts.bind(deps) — load order broken`,
      );
    }
    return DEPS;
  };

  function buildHelpContent() {
    requireDeps('buildHelpContent');
    const k = (...labels) => labels.map(l => `<kbd>${l}</kbd>`).join('<span style="opacity:.4;padding:0 2px">+</span>');
    const CMD  = `<kbd data-mac="⌘" data-win="Ctrl">⌘</kbd>`;
    const OPT  = `<kbd data-mac="⌥" data-win="Alt">⌥</kbd>`;
    const SHF  = `<kbd data-mac="⇧" data-win="Shift">⇧</kbd>`;
    const mouse = txt => `<span class="help-mouse">${txt}</span>`;
    const sep = `<span class="help-plus" aria-hidden="true">+</span>`;

    const row = (keys, desc, note = '') =>
      `<tr class="help-row">
        <td class="help-row-keys">${keys}</td>
        <td class="help-row-desc">${desc}</td>
        ${note ? `<td class="help-row-note">${note}</td>` : '<td></td>'}
      </tr>`;

    const section = (label, rows) =>
      `<tr class="help-section-row"><td colspan="3" class="help-section-hdr">${label}</td></tr>${rows}`;

    const callout = (html, type = 'info') =>
      `<div class="help-callout help-callout--${type}">${html}</div>`;

    const accordion = (label, body, open = false) =>
      `<details class="help-accordion"${open ? ' open' : ''}>
        <summary class="help-accordion-summary">${label}</summary>
        <div class="help-accordion-body">${body}</div>
      </details>`;

    const algoRow = (name, cat, desc) =>
      `<tr>
        <td class="help-algo-name">${name}</td>
        <td><span class="help-badge help-badge--${cat}">${cat}</span></td>
        <td class="help-algo-desc">${desc}</td>
      </tr>`;

    /* -- Quick Start -- */
    const quickStart = `
      <div class="help-qs-grid">
        <div class="help-qs-card">
          <div class="help-qs-keys">${CMD}${k('Z')}</div>
          <div><div class="help-qs-label">Undo</div></div>
        </div>
        <div class="help-qs-card">
          <div class="help-qs-keys">${mouse('double-click')}</div>
          <div><div class="help-qs-label">Generate layer</div><div class="help-qs-sublabel">on the canvas</div></div>
        </div>
        <div class="help-qs-card">
          <div class="help-qs-keys">${k('Space')}</div>
          <div><div class="help-qs-label">Pan canvas</div><div class="help-qs-sublabel">hold for hand tool</div></div>
        </div>
        <div class="help-qs-card">
          <div class="help-qs-keys">${CMD}${k('0')}</div>
          <div><div class="help-qs-label">Reset view</div></div>
        </div>
        <div class="help-qs-card">
          <div class="help-qs-keys">${k('Delete')}</div>
          <div><div class="help-qs-label">Remove layer</div></div>
        </div>
        <div class="help-qs-card">
          <div class="help-qs-keys">${CMD}${SHF}${k('E')}</div>
          <div><div class="help-qs-label">Export SVG</div></div>
        </div>
        <div class="help-qs-card">
          <div class="help-qs-keys">${k('?')}</div>
          <div><div class="help-qs-label">Shortcuts</div></div>
        </div>
        <div class="help-qs-card">
          <div class="help-qs-keys">${CMD}${k('S')}</div>
          <div><div class="help-qs-label">Save</div></div>
        </div>
      </div>
      <div class="help-steps-label">Your first design</div>
      <ol class="help-steps">
        <li class="help-step"><span class="help-step-body"><strong>Pick an algorithm</strong> — use the toolbar dropdown or press a shortcut key to switch types.</span></li>
        <li class="help-step"><span class="help-step-body"><strong>Double-click the canvas</strong> to generate a new layer at that point. Each click adds a layer.</span></li>
        <li class="help-step"><span class="help-step-body"><strong>Tune parameters</strong> in the right panel. Scrub sliders or double-click a value to type it in directly.</span></li>
        <li class="help-step"><span class="help-step-body"><strong>Add effects</strong> — open the Effects tab or the Effect menu to add Ripple, Jitter, Twist, Taper, Clip, Noise displace or Mirror to a layer or group, or enable Mask on a parent to clip children.</span></li>
        <li class="help-step"><span class="help-step-body"><strong>Export</strong> with ${CMD}${SHF}${k('E')} — choose optimize, crop, and sort options for clean, plotter-ready SVG output.</span></li>
      </ol>
      ${callout('<strong>Command palette.</strong> Press ' + SHF + sep + CMD + sep + k('P') + ' to search everything the menus can do. Type a few letters of a command, algorithm or preset ("hatch", "export", "new layer flow"); matching letters are highlighted. Use Up and Down to move, Enter to run, Esc to close. Commands that are unavailable right now are dimmed and say why, and recently used commands appear first. "New layer: ..." adds a layer, "Switch layer to: ..." changes the current layer\'s algorithm, and "Preset: ..." applies a preset to the current layer.')}
      ${callout('<strong>Recover unsaved changes.</strong> If Vectura closes before you save, a banner at the top offers to bring back your last autosaved work. Recover opens it as an unsaved document, so save it to keep it. Discard deletes it. Snapshots over 32 MB are not kept.')}
      ${callout('Press and hold (mouse or touch) any toolbar button marked <b>▸</b> to reveal extra algorithm and tool options. Double-click a parameter value to edit it inline; double-click a control to reset it to its default (on touch: tap the value chip, or hold the label).')}`;

    /* -- 3D Scene (an accordion inside the Algorithms tab) -- */
    const scene3dBody = `
      <div class="help-prose" id="help-scene3d" data-help-section="scene3d">
        <p>A <strong>3D Scene</strong> layer holds objects (box, sphere, torus, solid, imported mesh), lights and
        a camera. Each object has its own <strong>Style</strong> tab. The scene Style editor sets the defaults for
        objects that have no style of their own.</p>
        <p>The <strong>sun widget</strong> on the canvas aims the light: drag it to move the sun. A <strong>solid</strong>
        sun with full rays is in front of the scene (on the viewer's side); a <strong>hollow, dashed</strong> sun
        tagged <em>behind</em> is behind it. A sun at the centre points straight at the camera, and the further it
        sits from the centre the more side-on the light is. A dragged sun stays on the side it started on; drag it out
        past the rim and back to send it round to the other side.</p>
        <p><strong>Type</strong> sets what the fill is made of: Hatch, Crosshatch, Contour, Spiral, Stipple or
        Wireframe. <strong>Fill Style</strong> sets the law that spaces the marks by tone. The styles come in
        families, and each family keeps its variants as sub-controls:</p>
        <ul class="help-callout-list">
          <li><strong>Ladder</strong> &mdash; rungs of fixed spacing that step with the tone, or a continuous field.</li>
          <li><strong>Width Ribbon</strong> &mdash; strokes that change width: by tone, by calligraphic nib angle, or along isophotes.</li>
          <li><strong>Bundle</strong> and <strong>Wave</strong> &mdash; groups of parallel passes, and wavy rulings with a set wavelength and crest phase.</li>
          <li><strong>Pattern laws</strong> &mdash; Turing Stripe, Maze Fill and Voronoi Web draw their own marks and have no ruling angle.</li>
          <li><strong>Three-pen styles</strong> &mdash; draw the fine, medium and broad tone tiers as separate passes.</li>
        </ul>
        <p><strong>Shading</strong> (scene Tone section, 0 to 100) sets how dark the shading gets: the darkest tone and
        the mid-tones, never the paper or the highlight. It is not <strong>Density</strong>, which sets how many lines are
        drawn and so the plot time. 50 is the standard look, 0 is light, and 100 is as dark as lines can go without
        overlapping. Ladder fills follow it, and so do Duty Cycle, End Shorten, Mezzotint Region and the mark styles when
        marks are locked to the surface. Older scenes on the legacy light model keep their fixed shading.</p>
        <p>A control that does nothing for the current shape or Fill Style stays visible but greyed. Hover the
        <strong>(i)</strong> badge to see why.</p>
        <p><strong>Lock marks to surface</strong> (Hatch, Crosshatch, Contour, Spiral, Stipple, Mezzotint and the
        fixed-pitch styles) draws the marks on the object itself, so they stay put while you turn the camera. New
        objects start with the row <strong>On</strong>; a scene saved before it existed stays off until you switch it on,
        and one undo step puts it back. The row is greyed, with the reason beside the <strong>(i)</strong> badge, when
        the style cannot lock: the object receives a cast shadow, an area light, Wrap set to Flat, Tone bands, Tier
        pens, an x-ray object, a light-driven or treated highlight, Fade by depth, a per-face style, a carved
        (boolean) solid, or a Fill Style or shape that has no locked version yet. Under the row, <em>Fast drag</em>
        means every fill in the scene is locked and turning the camera is a cheap re-frame; <em>Full redraw while
        dragging</em> means at least one fill is not locked, so the scene redraws in full. After an edit to a locked
        fill, the previous drawing stays for a moment while the new marks bake; export and save are always exact.</p>
        <p><strong>Seed</strong> (Transform section) and <strong>RANDOMIZE</strong> change every random choice in the
        fill: jitter, dither, stripe phase. A fill with no random choice does not change. A document saved before
        the Seed was wired keeps its old look until you edit the Seed.</p>
        <p>The Scene's own <strong>Transform</strong> (Pos X/Y, Scale X/Y, Rotation) moves, scales and turns the whole
        finished drawing about the centre of the page, like any other layer. A single object, light or the ground is
        placed from the Scene panel or the canvas handles, so its Transform rows are hidden.</p>
        <p><strong>The ground.</strong> Select the ground (click it, or its row in the layer list) and it shows handles
        on the canvas: drag a <em>corner</em> to resize it in proportion (hold Shift to resize each side alone), an
        <em>edge</em> diamond to change its width or depth, and the purple <em>Y arrow</em> to raise or lower the floor
        (Alt drags finely, and it snaps to 0). The centre gizmo stays inside the view, so the controls remain within reach
        when the floor's corners are off screen. Once the ground is selected, dragging its body also moves its height.
        Esc cancels a drag, and each drag is one undo step. Objects stay where they are; press D (Drop to ground) to
        rest them on the new floor. The <strong>Height (Y)</strong> slider in the ground panel sets the same height.</p>
        <p><strong>Takes shadow.</strong> Each object has a <strong>Takes shadow</strong> row (Follow scene, On or Off) and
        the ground has an On / Off one. Off stops that surface receiving cast shadows. An object whose Cast shadow is Off
        casts none on the ground or on other objects. The Light panel's <em>Key light</em> line says whether the light is
        in front of or behind the subject.</p>
        <p><strong>Wrap origin.</strong> With the Etf Kang fill (Direction field: "Follows the object (Kang)"), the rings are anchored
        to the object and turn with it. The <strong>Wrap origin</strong> XY pad sets where they are centred: it is a
        top-down view of the object, the middle is the top pole and the edge circle is the equator. Drag the knob or use
        the arrow keys to move the ring centre, and double-click to recentre it on the top.</p>
        <p><strong>Shadow look</strong> is the Fill Style row in the Shadow section. It picks the texture drawn inside cast
        shadows. It offers the sub-controls of each family that look different on a flat footprint.</p>
        <p><strong>Artistic controls</strong> are all off until you move them:</p>
        <ul class="help-callout-list">
          <li><strong>Tone shaping</strong> &mdash; Gamma and Contrast bend the tone before any Fill Style reads it. <strong>Fade by depth</strong> lightens far surfaces.</li>
          <li><strong>Wave</strong> &mdash; Wavelength, Crest phase. <strong>Width Ribbon</strong> &mdash; Nib angle and contrast, Taper length, Tip width, Softness. <strong>Turing Stripe</strong> &mdash; Stripe align, Maturity, Stripe scale.</li>
          <li><strong>Chain walls / Chain edges</strong> &mdash; join Maze walls or Voronoi edges into long polylines. The picture stays the same and the pen lifts far less.</li>
          <li><strong>Alt angle</strong> &mdash; angle of the Alt fill lines in a highlight. A second layer crosses at the Cross angle.</li>
        </ul>
        <p><strong>Pen routing.</strong> An object draws with one pen by default. <strong>Tone bands</strong> (2 to 4)
        split any Fill Style by the tone under each mark, light to dark. Band 1 to N draw with the pens you pick in
        the <em>Band pen</em> rows. The rows start on pens 1 to N of the palette. The three-pen styles do the same
        with <strong>Tier pens</strong>. Each pen exports as its own pen group in the SVG, so the plotter changes
        pens between bands. <strong>Layers &rarr; Assign pen</strong> sets the single pen of an object.</p>
        <p><strong>Turning a heavy scene.</strong> While a Scene is selected and slow to draw, the editor quietly draws it
        at every 5&deg; of turn in the background (up to a memory limit, so a very heavy scene gets fewer angles). Once those
        are ready, dragging the orbit pad or the yaw handle snaps to the nearest 5&deg; picture and stays smooth, and letting go
        keeps that exact angle. The drag turns the scene around the vertical axis: moving the pointer more than 5&deg; of
        tilt up or down leaves the baked angles for that drag (use the pitch handle or the panel to tilt). Any other
        edit draws the angles again. Every 5&deg; is ready even for a very heavy scene; if you let go on one that was kept in a
        compact form, it shows at once and sharpens to the exact drawing a moment later.</p>
        <p><strong>Hidden edges.</strong> Dashed occluded edges of a wireframe come from <em>Object &rarr; Edge Styles
        &rarr; Hidden &rarr; Occluded</em>. The old <em>Show hidden</em> switch was folded into it.</p>
        <p><strong>Adding things.</strong> <strong>Insert</strong> in the menu bar adds a 3D Scene, Object, Light,
        Boolean group or Import 3D Model. In the scene bar, <strong>Add</strong> opens a menu of lights, ground and
        shapes; use the arrow keys and Enter to pick. Switching any layer to <strong>3D Scene</strong> builds the same
        scene tree as Add Layer.</p>
        <p><strong>Camera.</strong> The Scene tab has a <strong>Camera</strong> section: Projection, focal length or
        distance, Zoom, Yaw, Pitch, Roll and Reset view. The orbit control moves the same Yaw and Pitch. Its label
        reads <em>Orbit view</em> when a drag turns the camera and <em>Rotate object</em> when it turns the selected object.</p>
        <p><strong>Shadows.</strong> <strong>Cast shadow</strong> and <strong>Receive shadow</strong> (Auto, On, Off)
        sit together in the Object tab and the Shadow flyout. <strong>Objects receive shadows</strong> in the scene
        sets the default. On flat faces, object shadows show with Hatch and Crosshatch fills only.</p>
        <p><strong>Boolean groups.</strong> Union, Subtract and Intersect each draw their own result. Solid and Hole
        roles matter only for Subtract, and the larger shape is Solid by default. <strong>Swap</strong> flips the
        two. A hint appears when the shapes don't overlap yet. A group Style applies to the fused shape.</p>
        <p><strong>Selecting.</strong> Objects are named by shape (Sphere 1, Box 2). <strong>Escape</strong> clears the
        selected object, light or ground; press it again to clear the scene. Click outside the scene to clear
        everything. <strong>Alt-drag</strong> orbits the view while an object is selected. Box faces can be pushed and
        pulled in Direct Selection too. In the top menus use the arrow keys, Home, End, Tab and Escape.</p>
        <p><strong>Passes.</strong> The scene draws its line families (fill, outline, creases and interior, cast shadow,
        ground) from top to bottom. Give each pass its own pen, limit it to light, shadow or a tone band, show hidden
        lines dashed, drag to reorder (or use Arrow Up and Arrow Down on a focused grip), or use the eye to bypass. Pick
        a <strong>Style</strong> (Etching, Blueprint, Clean outline, Light and shadow, Shadows only) to load a
        ready-made stack. Deleting a pass removes that family from the drawing; use the eye to hide it for now.</p>
        <p><strong>Pass options.</strong> <em>Hatch</em> splits a fill pass into the primary ruling or the crossing hatch.
        <em>Cut</em> sets where light turns to shadow for a Light or Shadow tone. <em>Shading</em> lets objects shade each
        other, so one object&rsquo;s shadow reads as shadow on the next. <em>Level hatching</em> is a new Style. <em>Echo</em>
        draws 1 to 4 offset copies of the pass and <em>Jitter</em> adds a slow hand-drawn drift. Editing a pass never
        recomputes the scene.</p>
        <p><strong>Drag limits.</strong> In the Layers panel you can drag an object into another scene. A light or the
        ground can't leave its scene: the row turns red and the status bar says why. A scene keeps one Ground.</p>
        <p><strong>Sheet, Legend and Reading map.</strong> <em>Sheet</em> shows the scene as plan, front, side and iso views,
        or as a turntable of 2 to 12 views, on one sheet at one scale. <em>Legend</em> adds a framed key with an ink ramp, a
        scale bar and the camera and light angles. <em>Reading map</em> cuts the hatching into bands by what the surface is
        doing (light, height, depth, slope, curvature, thickness, face direction). Give each band its own pen, thin the lines
        with a dither or random density, or blend two pens.</p>
        <p><strong>Shared hatch.</strong> Draw the faces and the cast shadow with one set of hatch lines. Angle and Spacing
        set the lines. For each class (lit faces, mid-tone faces, faces turned from the light, cast shadow) choose how many
        of the lines it keeps: every line, every 2nd, every 3rd and so on. An angle offset turns one class away from the
        shared family, and a pen gives it its own ink. If a hint says the spacing was raised, move Spacing up.</p>
      </div>`;

    /* -- Image Trace, Influence maps, Live/Generate (accordions inside the Algorithms tab) -- */
    const imageTraceBody = `
      <div class="help-prose" id="help-image-trace" data-help-section="image-trace">
        <p>Choose a picture, then pick a style from the thumbnails (each is drawn from your picture). Add up to three
        styles with <strong>Add style</strong>; give each a tonal mask (for example Contour for all tones plus Hatch in
        Shadow) and a pen. Line spacing never goes below 1.45 times the pen width. The ink chip shows metres of ink and
        turns amber over 40 m and red over 80 m.</p>
        <p><strong>Flow</strong> draws evenly spaced lines that follow the shapes in the picture (or a fixed angle) and
        bunch up where it is dark. <strong>Dots</strong> places a dither pattern of small circles.
        <strong>Stipple</strong> scatters dots, denser where it is dark. <strong>Scribble</strong> connects stipple points
        into one continuous squiggly line. If a style stops early, a message names the control to raise or lower.</p>
        <p><strong>More styles.</strong> <em>Continuous Line</em> draws the whole picture as a single stroke; raise Tour
        Effort for a tidier line and Shadow Passes for darker shadows. <em>Burin Engraving</em> bends parallel lines with
        the picture&rsquo;s relief and thickens shadows with extra strands. <em>Spiral</em>, <em>Radial</em>,
        <em>Truchet</em> and <em>Hilbert</em> follow tone with their own geometry. <em>Wandering Pen</em> is a pen that
        eats the darkness (Ink Amount, with maze, curly, swirl and edge modes), <em>Letter Mosaic</em> sets single-stroke
        letters, busiest where it is darkest, and <em>Worm Stipple</em> uses dots in light tones and worms in dark tones.
        <em>Optical mix</em> hatches in the sheet&rsquo;s pens at spread screen angles so the colors mix optically.</p>
        <p><strong>Flow and Topography.</strong> Flow draws evenly spaced lines in the direction field you pick; Bend Along
        Edges pulls them toward the picture&rsquo;s edges. Topography draws contour lines of travel time spreading from a
        source point; dark areas slow the wave so lines bunch up. Raise Background Cutoff to drop light backgrounds and
        Smallest Island to drop specks. If a message appears, raise the named control.</p>
        <p><strong>Smart Trace</strong> turns a logo or line drawing into editable bezier vectors: <em>Shapes</em> makes
        color-quantized filled shapes (one pen per color, holes kept) and <em>Centerline</em> makes single-line strokes.
        Colors, Threshold, Speckle Filter, Corner Threshold, Smoothing and Prune Length shape the result; a low-resolution
        draft appears instantly while the full trace runs in the background.</p>
        <p><strong>Weave and Dotscreen.</strong> In Weave pick Style &#9656; Engraved Ribbon, raise Width Passes for heavier
        lines, and use Relief to bow lines with the picture. In Dotscreen turn on Glyph Mode and make Max Size above 1 so
        arms overlap into a woven lattice.</p>
        <p><strong>Ink Separation</strong> splits the picture into inks. Each ink uses the next pen in your pen list, so add
        2 pens for Duotone and 4 for CMYK (Cyan, Magenta, Yellow, Black). Turn on <strong>Registration Marks</strong> to print
        four corner marks on every pen; line them up when you swap pens. Turn on <strong>Next layer only fills what is
        left</strong> to make each style subtract the darkness it drew; lower a style&rsquo;s Usage to leave more for the
        styles after it.</p>
        <p><strong>Point network</strong> scatters points that are dense in the dark parts of the picture and joins them.
        Voronoi draws the walls between neighbors, Delaunay the triangle mesh, Spanning branches a tree, and Single route one
        long wandering line. Lower Link Limit to cut long links into short twigs. Loop Round Each Point draws a tiny circle at
        every point. <strong>Halftone gradient</strong> draws a screen-print fade: pick Dots, Lines or Bands, Linear or
        Radial, and one or two inks. With two inks the second ink fills what the first leaves; choose its pen with Second Ink
        Pen. Lines and Bands run along Screen Angle, so use 90 degrees with a left-to-right fade for stripes of changing
        width. If a message appears, raise the control it names.</p>
        <p><strong>Tone Tiles</strong> cuts the picture into tiles and hatches each with a gap that follows its tone; light
        tiles stay empty. Pick Tile Shape (Stones, Triangles, Recursive rectangles, Tone regions, or Quadtree outline only).
        Raise Tile Size if a message appears. <strong>Contour Portrait</strong> draws offset lines inside the outline of the
        subject; lower Background Cutoff if nothing shows, and lower Lines Break Above Tone to open the shadows.
        <strong>Tick Hatch</strong> draws short curled ticks that follow the folds of the picture; raise Row Spacing if a
        message appears.</p>
        <p><strong>Compensate Pen Coverage</strong> spaces the lines for the width your pen really lays on your paper. Tune
        it first in Pen Studio (see Pen &#9656; Ink sets and pen catalog).</p>
        <p><strong>Paint Regions</strong> splits the picture into areas. Tone bands makes three: light, mid and shadow
        tones; move the two edge sliders to change them. Region map picture reads a picture painted in flat colors (up to
        six) and gives each color a region, sorted from dark to light. Style number N in the list draws region N, so add
        one style per region. Each region keeps its own pen and settings, and lines stop at the region edge.
        <strong>Paper Tone</strong> flips the tone automatically on dark or colored paper so light ink draws the bright
        parts. Choose Never flip or Always flip to override.</p>
        <p><strong>Reaction texture</strong> grows a maze, coral, spots or ridge pattern across the picture. Dark parts get
        thick pattern and light parts get thin pattern or stay blank. Pattern Scale sets how wide the pattern is.
        Iterations sets how far it has grown. Tone Strength sets how much the picture changes the pattern. A hint tells you
        when the pattern computes in the background. If a message appears, change the control it names.</p>
        <p><strong>Depth Contours</strong> draws a relief map of the picture. Choose a 16-bit PNG depth map (white is near)
        with Depth Map; with none, it follows the photo brightness. Sea Level leaves the low background blank, and the
        coastline is its own line. Raise Smallest Island to drop specks. Photo Relief mixes the photo darkness into the
        depth, and Relief Limit flattens the top. Shadow Contours add extra lines in the darks. Set Second-pen Every Nth and
        a pen to draw every Nth contour and the coastline with a second pen. <strong>Dither Marks</strong> fills the picture
        with one mark per cell: Ordered threshold and Error diffusion mark or skip each cell; Tone-sized halftone makes the
        mark bigger in the darks. Pick a mark (circle, square, dot, line, x, plus). Marks plot row by row.</p>
        <p><strong>Flow</strong> draws evenly spaced lines along a direction field. Pick Direction Field (Image edges,
        Flowing noise, Circles, Rays, Straight, Waves or Petal rings). Raise Bend Along Edges to pull any field toward the
        edges of the picture. Seeds sets where lines start. <strong>Superformula Marks</strong> draws one flower, star or
        blob per cell; dark areas get bigger marks. Raise Cell Size if a message appears.</p>
      </div>`;
    const influenceBody = `
      <div class="help-prose" id="help-influence" data-help-section="influence">
        <p>Open <strong>Influence maps</strong> (bottom right of the canvas), choose a channel, press <strong>Paint
        influence</strong> and drag on the canvas. Angle paints the direction of your stroke. Flowfield uses Angle and
        Density. <strong>Esc</strong> leaves paint mode. <strong>Show map</strong> keeps the overlay visible; it is never
        exported. The painted map is saved in the document.</p>
      </div>`;
    const liveBody = `
      <div class="help-prose" id="help-live" data-help-section="live">
        <p>Heavy algorithms (Scene 3D, Hyphae, Boids, Raster Plane, Image Weave, Topoform, Flowfield, Shape Pack) have a
        <strong>Live</strong> on/off switch at the top of their controls. Turn it off to batch several edits; the layer shows
        <em>Pending changes</em> until you press <strong>Generate</strong> or the <kbd>G</kbd> key. Turning Live back on
        draws once. With Live off and nothing queued, the panel says <em>Paused until Generate</em>.</p>
        <p>A small arrow beside a control that has moved off its default resets just that control (one undo step);
        <strong>Reset to Defaults</strong> keeps locked controls. When an algorithm is exact math (Spirograph),
        the seed and dice are greyed with the note that the seed has no effect. A chip over the canvas reads
        <em>Draft preview</em>, <em>Refining</em> or <em>Ready</em> while a heavy layer settles.</p>
      </div>`;

    const paramInfoBody = `
      <div class="help-prose" id="help-param-info" data-help-section="param-info">
        <p>Every algorithm parameter has a small <strong>i</strong> button. Hover it for a short explanation, with a
        before and after picture where one helps. Tap or click it for the full details.</p>
      </div>`;

    const guidedFillBody = `
      <div class="help-prose" id="help-guided-fill" data-help-section="guided-fill">
        <p>Pick <strong>Guided</strong> in the Paint Bucket, choose a Guide layer, and click a closed shape. Lines follow
        the base Angle and bend toward the guide curves within Reach. Paint Density with the Influence brush to tighten
        lines. Styles are Engraving, Curved crosshatch and Woodgrain. <strong>Pen down</strong> (Hatch and Guided fills)
        joins rows into one stroke, with optional rounded turns, outline and inset. <strong>Index contours</strong>: set
        Index Every Nth and an Index Pen on Topo or the Contour tone style to draw every Nth contour with a second pen.</p>
        <p><strong>Fade.</strong> Switch Fade on in the Paint Bucket, then drag the teal arrow on the canvas. Density goes from
        Fade start to Fade end along it; Fade bias moves the middle.</p>
        <p><strong>2D fills.</strong> Concentric, Rays, Hilbert curve, Archimedean chords and Octagram spiral grow from a
        center. Drag the green crosshair to move it, even outside the shape. Switch on Same center for all shapes to give
        every shape one center and one hatch grid. Wave (capped) lowers the amplitude so lines never touch; turn on Let lines
        cross to use the full amplitude.</p>
        <p><strong>Tone from fill color.</strong> Set it to On, then set Shape grey (0 is black). Lighter shapes get wider
        spacing, up to 10x; a very light shape stays empty. <strong>Layered flow hatch:</strong> choose Layers (1 to 4). Each
        layer draws only where the tone reaches its threshold. Angle offset turns the layer against the local flow. Layer pen
        0 uses the fill pen; 1 and up pick that pen from the Pens list.</p>
      </div>`;

    /* w3 algorithm help (wave 3) */
    const w3GeneratorsBody = `
      <div class="help-prose" id="help-w3-generators" data-help-section="w3-generators">
        <p><strong>Plants &amp; L-Systems.</strong> Pick a Grammar and raise Iterations to grow it. Angle Jitter and Length
        Jitter make each plant different (change Variation for a new one). Length Decay shortens twigs, Wind Bend leans the
        tips. Trunk Passes draws the trunk as several parallel lines and thins them toward the tips (Taper by Depth). For your
        own grammar choose Custom, set the Axiom, and write one rule per line, for example <code>X = 0.5: F[+X]</code>. A hint
        appears if the drawing hits a limit; lower Iterations.</p>
        <p><strong>Isometric Voxel Field.</strong> Pick an Occupancy Rule: Noise Heightfield, Radial Tower or Nested Rooms.
        Grid Size and Max Height set the block count. Erosion Holes cuts gaps; Band Shift slides height bands sideways. In
        Hatch Mode, Per Face gives each face its own angle and pen; Shared Screen Hatch draws one line set and lets each face
        show every 1st, 2nd or 3rd line by tone. Each face group (Top, Left, Right, Shadow) has a Fill Style. Choose Dots, Wave, Maze or another
        library style, and that group shows the controls of the style, such as Dot Size, Dot Pattern or Wave Frequency. Light Direction and Light Height aim the cast shadow. Two dials on the canvas do the same by hand when you select the layer: drag the sun on the light dial (lower-right) to aim the light, and click the arrows on the turn dial (lower-left) to turn the whole field in 90 degree steps (Turn Field). A library Fill Style also gets its own spacing slider (for example Shadow Dot Spacing); until you move it, the group follows Hatch Spacing. If a hint says the grid
        was trimmed or the spacing raised, move the slider it names.</p>
        <p><strong>Reaction Diffusion.</strong> Pick a Pattern and a Container, then set Iterations: the growth is the same
        each time, so a low number shows an early frame and a high number a late one. Resolution sets how fine the pattern is
        (a feature is about 16 cells wide, so raise Resolution for thinner lines). Contour Level moves the drawn line in or
        out of the pattern and does not run the growth again. Large runs compute in the background; a hint tells you while a
        preview shows.</p>
        <p><strong>Conformal Grid.</strong> Pick a Complex Map. Bipolar draws circles and arcs round two foci; Elliptic draws
        confocal ellipses; Log-Polar draws spirals when Spiral Twist is not zero; Power and Inverse bend a square grid. Ring
        Lines and Arc Lines set the density, and Focus Density crowds rings toward the foci. Switch Draw to Field Dashes for
        short dashes that follow the field. Clip To a disc or the page. If a hint says dashes were thinned, lower Dash Rows or
        Dash Columns.</p>
        <p><strong>Moire Perspective Tunnel.</strong> Set Moire Mode to Perspective Tunnel. Slices and Far End Size shape the
        tunnel; move the vanishing point with Vanishing Point X/Y. Each wall gets its own pen and hatch angle (First Wall
        Angle, Angle per Wall); Misregistration shifts each wall a little so the pens do not line up. Bend Amount warps the
        tunnel. Raise Hatch Spacing if a hint says it was widened.</p>
      </div>`;
    /* w4 algorithm help (wave 4) */
    const w4GeneratorsBody = `
      <div class="help-prose" id="help-w4-generators" data-help-section="w4-generators">
        <p><strong>Weave</strong> has a Wave Shape menu (Sine, Triangle, Sawtooth, Square, Small Loops) and a Layout menu
        (Rows or Spiral). Spiral draws one line that winds out from the centre you set. Second Perpendicular Set adds a
        second set of rows across the first. Set Continuity to Single to join the row ends into one line.</p>
        <p><strong>Deeper controls.</strong> Thirteen generators have more controls: Aperiodic Tiles, Truchet
        Tiles, Stitch, Cellular Mosaic, Differential Growth, Plants &amp; L-Systems, Reaction Diffusion, Moire Curtain,
        Radial Rays, Marbling, Conformal Grid, Isometric Voxel Field and Scale Tessellation. Every new control starts at the old look, so old files draw as before. Each has two or three
        new presets.</p>
        <p><strong>Aperiodic Tiles</strong> can draw much more than outlines. Turn on Star Strapwork for Islamic-style star
        patterns and set Contact Angle to change the star family. Use Clip Shape, Lens and Warp to compose a medallion or a
        distorted field. Hatch Tiles and Tile Shapes pick out one tile shape for a two-tone look.</p>
        <p><strong>Stitch.</strong> Step Layers stacks extra passes at Step + 1, Step + 2 for nested envelopes. Thread Bow
        curves the threads. Drop Threads, Density Falloff and Thread Jitter make the weave irregular.</p>
        <p><strong>Cellular Mosaic.</strong> Cell Style sets how each cell is drawn: nested contours, hatching, circles, or
        spokes. Cell Stretch makes all cells longer along Stretch Angle. Contours by Size gives large cells more rings, and
        Cell Dropout leaves random gaps. Clip Shape cuts the mosaic to a circle or a hexagon.
        <strong>Differential Growth.</strong> Start Lobes and Start X/Y shape and place the seed curve. Anisotropy combs the
        folds along one axis. Outline Passes draws the result as a ribbon of parallel lines.</p>
        <p><strong>Plants &amp; L-Systems.</strong> Gravity bends the branch tips down or up. Turn Bias makes the plant lean.
        Pruning removes random side branches. Leaves puts a dot or a leaf at each tip. Radial Symmetry repeats the plant
        around a centre. <strong>Reaction Diffusion.</strong> Feed / Kill Gradient changes the pattern across the container.
        Anisotropy aligns the growth into stripes along an angle. Contour Levels adds nested outlines.</p>
        <p><strong>Moire, Radial Rays, Marbling, Conformal Grid.</strong> Moire: set Warp Waveform and
        Warp Falloff to shape the warp; use Clip Shape Circle for a lens. Radial Rays: Length Lobes turns the burst into a flower; Ray Shape
        Wedge draws spikes. Marbling: Symmetry with Offset X makes a bookmatched pair; Tray Clip cuts the work to a round
        tray. Conformal Grid: the Joukowski map draws flow round an airfoil; Line Style draws dashed or dotted grids.</p>
        <p><strong>Spiral</strong> now includes the old Squiggle Spiral. Its Shape section sets Circle, Square or Rose, and its
        Squiggle section sets the wave. Its presets are in the Squiggle Spiral group. <strong>Scale Tessellation:</strong> Fan Direction turns all fans; Size Jitter and Turn Jitter give each scale
        its own size and tilt. <strong>Isometric Voxel Field:</strong> Footprint Shape trims the field; Terrace Step snaps
        heights into terraces; Cross-Hatch adds a second pass on shadow faces.</p>
      </div>`;
    const codeLayerBody = `
      <div class="help-prose" id="help-code-layer" data-help-section="code-layer">
        <p>Write a sketch in the editor. Turtle: <code>forward(20); right(90);</code>. Drawing: <code>line</code>,
        <code>rect</code>, <code>ellipse</code>, <code>beginShape</code> / <code>vertex</code> / <code>endShape(CLOSE)</code>.
        <code>param('size', 40, {min: 5, max: 100})</code> adds a slider. <code>random()</code> and <code>noise()</code>
        follow the layer Seed. Units are millimeters from the top-left of the margin.</p>
        <p>The sketch runs in a sandbox: it cannot reach the network or the page. If the sketch is too slow, raise Time Limit;
        if output is cut off, raise Path Cap or Point Cap. An error keeps the last good drawing and shows the line number.</p>
      </div>`;

    /* -- Algorithms -- */
    const algorithms = `
      <table class="help-algo-table">
        <thead>
          <tr><th>Algorithm</th><th>Category</th><th>Description</th></tr>
        </thead>
        <tbody>
          ${algoRow('Flowfield',    'particle',    'Particles traverse a Noise Rack vector field — stacked noise layers drive angle or curl for organic, fluid-like textures.')}
          ${algoRow('Boids',        'particle',    'Flocking simulation using Separation, Alignment, and Cohesion rules — complex emergent movement trails.')}
          ${algoRow('Harmonograph', 'math',        'Damped multi-pendulum curves combining decaying sine waves on the X and Y axes. A Motion Rack of drag-assigned temporal LFOs (sine/triangle/saw/square/sample-hold/random) is baked into the figure, and Lateral (damped) or Pintograph (non-decaying loop) machine types shape the motion. Close Lines trims loose tails back to self-intersections. The Virtual Plotter previews the figure, and Play traces the pen over it 0→100% on a loop.')}
          ${algoRow('Attractor',    'math',        'Strange Attractors (Lorenz, Aizawa) — chaotic systems where trajectories orbit a fractal state set.')}
          ${algoRow('Spiral',       'math',        'Archimedean spiral distorted by noise — vinyl-like grooves or organic coil patterns. Line Spacing and Arc sampling set an even pitch. Shape (Circle, Square, Rose) and the Squiggle section add a picture-driven wave; this is the old Squiggle Spiral, and its presets are in the Squiggle Spiral group. If a Too many points hint appears, raise Pitch or lower Squiggle Detail.')}
          ${algoRow('Wavetable',    'field',       'Terrain-like elevations by modulating line structures with one or more stacked noise sources. Envelope options: staircase (quantize), spacing laws, thickness passes, line jitter, a single-bump envelope, a polar fan and a dropout ramp.')}
          ${algoRow('Topo',         'field',       'Contour lines extracted from a Noise Rack height field — multiple stacked layers drive the mapping modes. Level Spread and Level Offset choose which part of the field the lines cover, and Clip Shape Circle cuts a disc. Add a Point Waves layer to the stack for ripples: each source has its own position, wavelength, phase and amplitude, and Source Layout, Attenuation and Waveform shape them. Multiply two Point Waves layers for a lattice.')}
          ${algoRow('Grid',         'field',       'Rectilinear mesh deformed by a Noise Rack field — warp vertices or displace rows/cols for glitch effects.')}
          ${algoRow('Rainfall',     'field',       'Falling rain traces with droplet shapes, wind influence, and silhouette masking.')}
          ${algoRow('Terrain',      'field',       'Heightfield rendered as scanlines under orthographic, isometric, or perspective projection with ridges, valleys, and coastlines.')}
          ${algoRow('Phylla',       'botanical',   'Points arranged by the golden angle in a spiral, with Noise Rack fields adding controlled organic drift.')}
          ${algoRow('Rings',        'botanical',   'Concentric tree rings with organic variation — uneven spacing, drift, bark texture, knots, scars, and rays.')}
          ${algoRow('Petalis',      'botanical',   'Layered radial petals with an embedded Petal Designer for direct profile drawing, live shading, and per-modifier Noise Rack stacks.')}
          ${algoRow('Hyphae',       'botanical',   'Organic branching growth (like fungi or roots) — sources grow segments and fork based on probability.')}
          ${algoRow('ShapePack',    'structural',  'Non-overlapping circles or polygons — supports perspective warping for angular composition.')}
          ${algoRow('Stitch',       'math',        'String art: straight threads join points on two guide curves (line pair, circle, two arcs, circle + line, polygon edges). Step 2 on a circle draws a cardioid; raise Thread Skip for open weaves; Repeats rotate copies about the center.')}
          ${algoRow('Moire Curtain','field',       'Stack 2 to 4 line or circle fields and warp each with Warp Amplitude, Frequency and the noise stack. Phase per Field shifts each field so they beat against each other, and each field plots with the next pen. Set Moire Mode to Perspective Tunnel for four hatched walls, each in its own pen and angle (see the Moire Perspective Tunnel section below).')}
          ${algoRow('Truchet Tiles','structural',  'Square, hex and triangle lattices of arc tiles that join into continuous tracks. Pick a tile set (quarter, nested, diagonal, woven), turn on Tube Mode for over-under gaps, and place tiles by random, stripes, radial, wave or Noise Rack fields. Split Depth subdivides tiles.')}
          ${algoRow('Aperiodic Tiles','structural','Penrose rhombs, Penrose kites and darts, and Ammann-Beenker tilings, drawn with outlines (each edge once), connected arc tracks or inset outlines. Raise Generations to fill the page.')}
          ${algoRow('Differential Growth','field', 'A loop or line that grows and folds like coral inside a circle, rectangle or page margin. Growth Iterations is how long it grows; Spacing is the gap between nodes; Repulsion, Alignment and Curl Bias shape the folds. If a Node budget hint appears, raise Max Nodes or Spacing. Turn Live off to tweak sliders, then press Generate (or G).')}
          ${algoRow('Cellular Mosaic','structural', 'Size-graded, relaxed Voronoi cells drawn with nested contours, a gap and rounded corners. Size Field chooses where cells are small (Radial, Linear, Noise from the Noise Rack, or Uniform); Size Ratio is how much bigger the largest cell is than the smallest. The Noise section and Add noise show only when Size Field is Noise; noise added earlier stays saved but is locked until you set Size Field back to Noise.')}
          ${algoRow('Marbling',     'field',       'Ink drops deformed by an editable list of gestures: add a Drop first, then Rake, Comb or Swirl. Gestures run top to bottom; reorder or delete any of them, or use Undo Last Gesture. If the point message appears, raise Resample Step or remove gestures.')}
          ${algoRow('Radial Rays',  'math',        'Staggered hairline spokes in rings around a hole. Hole Radius sets the empty center, Rings and Spokes set density, Tilt squashes the burst, Arch Mode limits the sweep, Wave bends the rays, Halo adds ragged outer rays and Instances stacks copies.')}
          ${algoRow('Scale Tessellation','structural','Overlapping fish-scale and wave-fan tiles, or a hex string-art fan. Tile Size and Row Stagger set the lattice; Occlusion Order decides which row hides its neighbor; Erosion drops tiles along a direction, roughened by the Noise Rack; Pen Cycle rotates strokes through up to four pens.')}
          ${algoRow('Smart Trace',  'structural',  'Turns a logo or line drawing into editable bezier vectors, as color-quantized filled shapes or single-line centerline strokes. Runs in a background worker with an instant draft.')}
          ${algoRow('Image Trace',  'structural',  'Turns a picture into pen strokes with Hatch, Cross-hatch, Waves, Contour, Flow, Dots, Stipple and Scribble. Stack up to three styles, each with a tonal mask and its own pen.')}
          ${algoRow('Plants &amp; L-Systems','botanical','Grows trees, shrubs, grass, ferns and recursive curves from a turtle grammar, or from your own rules. See the Plants &amp; L-Systems section below.')}
          ${algoRow('Isometric Voxel Field','structural','Isometric block fields with hidden faces removed, per-face or shared hatching and a cast shadow. See the Isometric Voxel Field section below.')}
          ${algoRow('Reaction Diffusion','field', 'Gray-Scott growth (coral, maze, spots, cells) from seeds in a container; the output is the contour line. See the Reaction Diffusion section below.')}
          ${algoRow('Topoform',     'math',        'A 3D primitive (sphere, torus, cube, cone and more, or an STL) drawn as contours, wireframe, triangle mesh or ring lines (the old Noise Torus is now a Topoform torus in Ring Lines mode; the Noise Torus presets live under Topoform). Modifiers deform the mesh first: add Noise Displace, Lobes, Twist, Bend, Taper or Transform, reorder them with the arrows, switch them off or remove them. Noise Displace uses the Displace Noise stack.')}
          ${algoRow('Conformal Grid','math',       'A line grid bent by a complex map (bipolar, elliptic, log-polar, power, inverse), drawn as lines or field dashes. See the Conformal Grid section below.')}
          ${algoRow('Code',         'structural',  'Write a p5-style or turtle sketch. It runs in a sandbox with no network or page access. See the Code layer section below.')}
          ${algoRow('SVG Distort',  'structural',  'Imports external SVG, converts fills to hatch/waveline/contour fills, then applies Noise Rack point displacement.')}
        </tbody>
      </table>
      ${callout('<strong>Noise Rack</strong> — many algorithms share a universal noise stacking system. Open the Noise Rack panel to layer multiple algorithms (Perlin, Simplex, Voronoi, Curl…) and control exactly how they modulate the generation. Click the drag bar of a noise row (or focus it and press Enter or Space) to collapse or expand that noise; drag the bar to reorder.')}
      ${accordion('3D Scene', scene3dBody)}
      ${accordion('Image Trace', imageTraceBody)}
      ${accordion('Influence maps', influenceBody)}
      ${accordion('Paint Bucket fills, guided fill and index contours', guidedFillBody)}
      ${accordion('Live and Generate', liveBody)}
      ${accordion('Parameter info', paramInfoBody)}
      ${accordion('New generators (Plants, Voxel, Reaction Diffusion, Conformal, Moire tunnel)', w3GeneratorsBody)}
      ${accordion('Wave 4 generator controls (Weave, Aperiodic, Mosaic, Moire and more)', w4GeneratorsBody)}
      ${accordion('Code layer', codeLayerBody)}`;

    /* -- Tools -- */
    const tools = `
      <table class="help-kbd-table">
        <tbody>
          ${section('Selection &amp; Drawing',
            row(k('V'),       'Selection tool') +
            row(k('A'),       'Direct Select') +
            row(k('Q'),       'Lasso') +
            row(k('P'),       'Pen tool',             'press again to cycle subtools') +
            row(k('F'),       'Fill') +
            row(SHF + k('F'), 'Erase Fill') +
            row(k('B'),       'Pen Paint brush',      'drag to repen lines · [ ] resize · Alt-click picks a pen · 1-9 switch pens') +
            row(k('W'),       'Pen menu',             'hold, move to a pen, release (any tool)') +
            row(k('C'),       'Scissor',              'press again to cycle modes')
          )}
          ${section('Shapes',
            row(k('M'),       'Rectangle',            'Shift = square · Alt = from center') +
            row(k('L'),       'Oval',                 'Shift = circle · Alt = from center') +
            row(k('Y'),       'Polygon',              '↑ ↓ changes sides while dragging')
          )}
          ${section('Anchors',
            row(k('+'),       'Add anchor point') +
            row(k('−'),  'Delete anchor point') +
            row(SHF + k('C'), 'Anchor point tool')
          )}
          ${section('View',
            row(k('Space'),   'Hand tool',            'hold for temporary pan') +
            row(SHF + OPT + k('L'), 'Lights Off',     'glow-in-the-dark inks emit · view only')
          )}
        </tbody>
      </table>`;

    /* -- Canvas -- */
    const navRows = `
      <table class="help-kbd-table">
        <tbody>
          ${row(mouse('Scroll wheel'),              'Zoom in / out')}
          ${row(SHF + sep + mouse('drag'),          'Pan canvas')}
          ${row(CMD + k('0'),                       'Reset view')}
          ${row(CMD + k('='),                       'Zoom in')}
          ${row(CMD + k('−'),                  'Zoom out')}
        </tbody>
      </table>`;
    const selRows = `
      <table class="help-kbd-table">
        <tbody>
          ${row(mouse('drag on canvas'),            'Marquee multi-select')}
          ${row(mouse('drag corner handle'),        'Resize selection')}
          ${row(mouse('drag edge handle'),          'Resize one axis',      'Shift keeps proportions')}
          ${row(mouse('top-right handle'),          'Rotate',               'Shift snaps to 45°')}
          ${row(OPT + sep + mouse('drag'),          'Duplicate selection',  'Esc cancels the copy')}
          ${row(mouse('corner widget'),             'Round corners',        'Direct Select = one corner')}
          ${row(OPT + sep + mouse('click widget'),  'Cycle corner style',   'Round → Inverted Round → Chamfer')}
          ${row(k('↑ / ↓'),                         'Corner style while dragging a widget')}
          ${row(mouse('double-click widget'),       'Corners dialog',       'Style + radius')}
          ${row(mouse('drag near an object'),       'Snap to smart guides', 'Magenta guides + dX/dY chips')}
          ${row(mouse('right-click canvas'),        'Context menu',         'Duplicate · Group · Simplify · Flip · Transform')}
          ${row(k('↑↓←→'),     'Nudge position',       'Shift = 10 ×')}
        </tbody>
      </table>`;
    const touchRows = `
      <table class="help-kbd-table">
        <tbody>
          ${row(mouse('1 finger'),   'Tap selects; drag moves a selected object', 'See the Touch tab')}
          ${row(mouse('2 fingers'),  'Pan / pinch-zoom')}
          ${row(mouse('2-finger tap'),  'Undo')}
          ${row(mouse('3-finger tap'),  'Redo')}
          ${row(mouse('hold canvas'),   'Select the object and open the canvas menu', 'Select, Direct Selection and Hand tools')}
        </tbody>
      </table>`;
    const contextBarBody = `
      <div class="help-prose" id="help-context-bar" data-help-section="context-bar">
        <p>When you select an object, a small <strong>Contextual Task Bar</strong> floats
        just below it with the actions that make sense right now &mdash; edit the path,
        change the pen, adjust stroke weight, group or align a multi-selection, isolate a
        group, or edit text. With nothing
        selected, the bar shows an <strong>Add Layer</strong> dropdown (matching the sidebar
        menu) alongside Draw.</p>
        <p>Some actions open an inline <em>sub-mode</em> inside the bar: <strong>Stroke
        weight</strong> (slider + document-unit field, with &ldquo;Open Stroke
        Options&rdquo; for the full popover) and <strong>Simplify</strong> (live preview
        with an Auto-Smooth pass and a points/percent badge). Press <kbd>Esc</kbd> or
        <em>Back</em>/<em>Done</em> to leave a sub-mode.</p>
        <p>Selecting a live <strong>rectangle or polygon</strong> adds a shape-properties
        popover for corner radius and side count. The trailing <strong>&hellip;</strong>
        menu lets you show the docked panel, pin, reset, or hide the bar. Turn the whole
        bar on or off under <em>Document Setup &rarr; Guides &amp; Display</em>.</p>
        <p>Double-clicking into a group shows an <strong>isolation breadcrumb</strong>
        across the top of the canvas: click any ancestor crumb to step out one level, the
        back arrow to exit one level, or <em>Document</em> to leave isolation entirely.</p>
      </div>`;
    const toolsAndTransformBody = `
      <div class="help-prose" id="help-tools-transform" data-help-section="tools-transform">
        <p>The <strong>All Tools</strong> drawer opens from the <strong>&hellip;</strong> button
        at the bottom of the tool rail. It lists every tool grouped by category
        (Select, Draw, Shapes, Type, Modify, Navigate); click one to switch to it, and hover an
        entry to see which rail slot it lives in. A <strong>grid / list</strong> toggle at the top
        remembers your choice.</p>
        <p>The <strong>Transform</strong> section shows editable <strong>X / Y / W / H</strong>
        for shape and text selections &mdash; type a value to move or resize precisely. The
        <em>link</em> toggle keeps width and height proportional. <strong>Flip Horizontal</strong>
        and <strong>Flip Vertical</strong> buttons sit beside rotate. With the Direct-Selection
        tool and a single anchor selected, X / Y edit that anchor&rsquo;s position instead.</p>
        <p>In the <strong>Text</strong> panel, hovering a font in the picker previews it live on
        the canvas before you commit, and the size field offers a preset dropdown of common
        sizes.</p>
        <p><strong>Single-stroke faces</strong> draw each letter with one pen pass, so they plot cleanly at small sizes.
        Pick one under Font &#9656; Single-stroke (Sans, Small Caps, Serif, Comic Block, Architectural Hand, Cursive, OCR
        and Geometric Dingbats). <strong>B</strong> duplicates every stroke at an offset (Bold Offset, 0 = one pen width)
        so the text plots as real bold. <strong>I</strong> slants the strokes (Italic Angle; negative backslants).
        <strong>M</strong> gives every character the same width. Vertical Align chooses which line of the text (top, cap
        middle, full-height center, baseline, bottom) sits on the anchor point.</p>
        <p><strong>Fonts and frames.</strong> <em>Import JSON font</em> loads a single-line font from a file (format in
        docs/stroke-font-json.md); <em>Export face</em> saves the current one. Box-drawing characters (the U+2500 range) and
        shapes such as squares, triangles and arrows work in any single-stroke face and join edge to edge. Accented letters
        such as &eacute; are built from the base letter automatically. Turn on <strong>Signature</strong> to pin the text to
        a corner of the sheet at its natural size; <strong>Knock Out</strong> clears other layers&rsquo; lines behind it by
        the Padding amount, and the signature plots after the rest of its pen.</p>
        <p><strong>Start, Freehand, Shapes and Link File.</strong> On an empty sheet pick <em>Draw</em>, <em>Write</em>,
        <em>Import</em> or <em>Start from algorithm</em>; the pill under the sheet names the gesture for the tool you chose.
        <!-- w3-start-algo --><em>Start from algorithm</em> opens the Add Layer algorithm list and adds the one you pick with
        its usual settings (Escape cancels; one undo removes it).<!-- end w3-start-algo --> In the Pen group choose
        <strong>Freehand</strong> to draw: Smoothing 0 follows your hand closely, 100% uses the fewest curves, and ending a
        stroke near its start closes the shape (turn Auto-close off to keep it open). Hold the Shape button and pick Spiral,
        Spirograph or Lissajous, then drag a box; edit the parameters in the layer controls.
        <strong>File &#9656; Link File&hellip;</strong> follows an .svg or .json path file: save it in your other tool and
        Vectura updates within a second, keeping your pen, color, stroke width and position. If a save is unreadable the
        last good version stays and the chip explains. In browsers that cannot watch files, press Reload after saving.
        File &#9656; Import also reads JSON path files.</p>
        <p><strong>Pick strokes.</strong> Choose Edit &#9656; Select Strokes. Click a stroke, Shift-click to add or remove one,
        or drag a box around several. Press <em>Separate to new layer</em> to move them into a layer of their own; the pen
        and position stay the same. Undo puts them back. <kbd>Esc</kbd> clears the picks. Generated layers (for example
        Wavetable) cannot be split this way, because they redraw from their settings.</p>
        <p><strong>Broad Nib.</strong> Turn on Broad Nib to letter for a parallel pen. Set Nib Width and Nib Angle (about 40
        degrees suits italic hands). The canvas shows each stroke as the flat nib draws it: full width across the nib edge
        and a hairline along it. The plot itself is the single line. Size Follows Nib sets the cap height to seven nib widths.
        A real nib cannot turn with the text, so do not rotate a broad-nib layer; change the nib angle instead.
        Textura (Gothic), Blackletter and Rotunda are single-stroke faces drawn for a flat nib. Turn on Broad Nib, keep the
        angle at 40 degrees and turn on Size Follows Nib: capitals are then seven nib widths tall, the stems come out thick
        and the diamonds and hairlines appear. Without Broad Nib they plot as a plain single line.</p>
      </div>`;
    const snapshotBody = `
      <div class="help-prose" id="help-snapshots" data-help-section="snapshots">
        <p>Open <strong>View &#9656; Snapshot Sequence</strong>. Change the document, press <strong>Capture</strong>, change
        it again, capture again, then <strong>Play</strong>. Set the seconds between cards, the easing and Loop. Numbers
        and the page color blend between frames; strings, selects, pens and sheet size switch at the midpoint. Stop (or
        <kbd>Esc</kbd>) puts your document back exactly as it was. <strong>Export SVG</strong> makes a looping animated SVG
        you can share. The sequence is saved inside the .vectura file.</p>
      </div>`;
    const w4ViewBody = `
      <div class="help-prose" id="help-w4-view" data-help-section="w4-view">
        <p><strong>Gallery.</strong> Open View &#9656; Gallery. Press <em>Open an editable copy</em> on a project. It opens as
        a new, unsaved project named &ldquo;&lt;title&gt; copy&rdquo;. Change anything: the original in the gallery stays as
        it is.</p>
        <p><strong>Generator Field Guide.</strong> Open View &#9656; Generator Field Guide. Type to search. Use the menus to
        show only generators, only effects or one stability level. Press <em>Add layer</em> to start a layer from a
        generator. <kbd>Esc</kbd> closes the guide.</p>
        <p><strong>Ink build-up heat map</strong> (View menu, or Send to Plotter &#9656; Simulate plot &#9656; Ink heat map)
        shows how many passes cross each part of the sheet. Grey is one pass. Purple is six or more. Use it to spot places
        where wet ink may pool or paper may wear. It is a view only: it is never saved and never exported. If the drawing
        has too many line segments, lower the Density or Resolution slider.</p>
      </div>`;
    const mockupBody = `
      <div class="help-prose" id="help-mockup" data-help-section="mockup">
        <p>Open <strong>View &#9656; Mockup Studio</strong>. Pick a scene and a backdrop. Drag the sun over the picture to
        move the key light. Change the mat color (framed print), wall color or paper curl. Press <strong>Export
        PNG</strong> to save the image. <kbd>Esc</kbd> closes the studio. Mockup settings are not saved in the file.</p>
      </div>`;
    const canvas = `
      ${accordion('Navigation', navRows, true)}
      ${accordion('Selection &amp; Transform', selRows, true)}
      ${accordion('Contextual Task Bar', contextBarBody, true)}
      ${accordion('All Tools &amp; Numeric Transform', toolsAndTransformBody, true)}
      ${accordion('Snapshot Sequence', snapshotBody)}
      ${accordion('Mockup Studio', mockupBody)}
      ${accordion('Gallery, Field Guide and Ink heat map', w4ViewBody)}
      ${accordion('Touch &amp; Trackpad', touchRows)}`;

    /* -- Layers -- */
    const layerSelectRows = `
      <table class="help-kbd-table">
        <tbody>
          ${row(CMD + k('A'),                                   'Select all')}
          ${row(mouse('click'),                                 'Select layer (or whole group / morph)')}
          ${row(mouse('double-click'),                          'Edit a child inside a group or morph')}
          ${row(k('Esc'),                                       'Exit group / morph editing')}
          ${row(CMD + sep + mouse('click'),                     'Toggle selection')}
          ${row(SHF + sep + mouse('click'),                     'Range select')}
        </tbody>
      </table>`;
    const layerOrgRows = `
      <table class="help-kbd-table">
        <tbody>
          ${row(CMD + k('G'),         'Group')}
          ${row(CMD + SHF + k('G'),   'Ungroup')}
          ${row(CMD + k('E'),         'Expand to sublayers')}
          ${row(CMD + k('D'),         'Duplicate')}
          ${row(CMD + k('C') + ' / ' + CMD + k('X') + ' / ' + CMD + k('V'), 'Copy, cut, paste layers', 'Pastes in place')}
          ${row(OPT + sep + mouse('drag'), 'Duplicate by dragging')}
          ${row(SHF + sep + mouse('drag'), 'Make clipping mask (drop onto target)')}
          ${row(k('Delete'),          'Remove')}
        </tbody>
      </table>`;
    const layerStackRows = `
      <table class="help-kbd-table">
        <tbody>
          ${row(CMD + k('['),         'Send Backward')}
          ${row(CMD + k(']'),         'Bring Forward')}
          ${row(CMD + SHF + k('['),   'Send to Back')}
          ${row(CMD + SHF + k(']'),   'Bring to Front')}
        </tbody>
      </table>`;
    const wallpaperRows = `
      <table class="help-kbd-table">
        <tbody>
          ${row(CMD + k('←'), 'Cycle wallpaper group within current lattice (back)')}
          ${row(CMD + k('→'), 'Cycle wallpaper group within current lattice (forward)')}
        </tbody>
      </table>`;
    const effectsBody = `
      <div class="help-prose" id="help-effects" data-help-section="effects">
        <p><strong>Layer Effects</strong> change how a layer or group is drawn without touching its algorithm. Select a layer
        or group and open the <strong>Effects</strong> tab next to <strong>Algorithm</strong> (or use the <strong>Effect</strong>
        menu): add <em>Ripple</em>, <em>Noise displace</em>, <em>Jitter</em>, <em>Twist</em>, <em>Taper</em>, <em>Clip</em>,
        <em>Vortex</em>, <em>Polar wrap</em>, <em>Dash chop</em>, <em>Shatter</em>, <em>Split</em>, <em>Warp</em>, <em>Lens</em>, <em>Roughen</em>, <em>Line filter</em>, <em>Image overlay</em>, <em>Line style</em>, <em>Ribbon</em>, <em>Follow path</em>, <em>Duplicator</em> or <em>Mirror</em>. Effects run from the top of the list to the bottom, so order matters; for example, effects above a
        Mirror are mirrored and effects below it may not be. Each Mirror effect holds one mirror. To add another, choose Effect &gt; Mirror again.</p>
        <p>Each card has an <strong>eye</strong> to compare with and without it, a <strong>lock</strong>, a menu, and its own
        controls. Ripple, Noise displace, Jitter, Twist and Taper also have <strong>Strength</strong> and a <strong>Falloff</strong>
        (Edges, Vertical, Radial, Band or Noise) that you can shape with handles on the canvas. Every Falloff except Radial
        has a <strong>Rotation</strong> dial, and a rotate handle on the canvas (Shift snaps 15 degrees). The effect on a
        <strong>group</strong> applies to everything inside it. Effects are saved with the file, stay when you switch
        algorithm or apply a preset, and export to SVG.</p>
        <p>The Layers panel shows an <strong>fx</strong> badge and an Effects row for any layer with effects.
        <strong>Option/Alt-drag</strong> an Effects row, or one effect, onto another layer or group to copy it; a plain drag
        moves it. On touch, drag and choose Move or Copy. <strong>Effect &#9656; Hide all effects</strong> shows the base
        geometry until you turn it back on (the &ldquo;Effects hidden&rdquo; chip on the canvas does the same), and export
        warns while they are hidden.</p>
        <p><strong>Expand effects</strong> bakes the active effects into plain, editable shapes and splits a multi-line algorithm into a group of line layers (a single line or shape stays one layer). Expanding a layer that has effects keeps the effects live on the new group, so the drawing does not change. The Effects row has Expand, Duplicate and Clear buttons. <strong>Scale effects&hellip;</strong>
        and the Transform &ldquo;Scale effects&rdquo; checkbox decide whether an effect&rsquo;s millimeter sizes grow with a
        resized layer. <strong>Mirror group</strong> wraps the selected layers in a group with a Mirror effect. Older files that
        used a Mirror modifier open as a group with a Mirror effect; a few that cannot convert exactly show as a
        <em>legacy mirror</em> row with <strong>Convert to group effect</strong>.</p>
        <p><strong>Vortex</strong> twists art around a center: drag the ring to set the radius, the dot to move the center.
        <strong>Polar wrap</strong> bends the art around a circle: its width becomes the angle and its height becomes the
        radius. <strong>Dash chop</strong> cuts strokes into dashes with run and gap ranges; the pen weights decide which
        pens the noise field hands dashes to, and if the path budget message appears, raise Min run or Min gap.
        <strong>Mirror &#9656; Radial &#9656; N-fold</strong> repeats the whole art in 2 to 36 folds; turn on Reflect each
        wedge for mirrored twins.</p>
        <p><strong>Shatter</strong> breaks art into pieces: drag the impact dot on the canvas, set Pieces, and use Falloff so
        pieces near the impact move more. <strong>Split</strong> cuts a checkerboard, columns or rows and moves the pieces
        apart (Offset and Direction; Alternate sends neighbors opposite ways). <strong>Warp</strong> bends art in an Arc,
        Bulge, Flag or Wave style with Bend, and <strong>Lens</strong> expands or contracts art inside a circle (drag the
        center or the ring). If a piece-limit message appears, lower Pieces (Shatter) or Columns / Rows (Split).
        <strong>Roughen</strong> adds noise along the lines: Size is how far points stray, Detail is points per mm, Smooth
        gives curves and Corner gives sharp edges. <strong>Line filter</strong> shows part of the drawing in plot order
        (scrub Offset) or thins it with Every Nth. <strong>Image overlay</strong> wiggles lines where a picture is dark;
        if a note says Frequency was capped, use a thinner pen or a lower Frequency.</p>
        <p><strong>Line style</strong>: pick a Style. Size and Period set the wave; Dashed fades the dashes toward both ends
        (Fade to 0 makes them vanish); Offset draws parallel copies. <strong>Ribbon</strong>: pick a Profile and Width, then a
        Fill. A pen has one width, so Lines, Zigzag and Hatch build the width from pen strokes. If a point-limit message
        appears, raise Period (Line style) or lower Passes / raise Spacing (Ribbon).</p>
        <p><strong>Follow path</strong>: Repeat puts copies along the guide; Bend wraps the drawing onto it. Pick Layer as the
        guide to follow a path you drew, then choose the layer in the list. Use Start and End to use part of the guide.
        <strong>Duplicator</strong>: each copy is the one before it, moved, turned and scaled by one more step. Turn plus Move
        makes spirals. Pen step cycles the pens. Random sliders and Seed add hand-made variation.</p>
        <p><strong>Kaleidoscope</strong>: pick Mirror, Rotate or Pinwheel and a Segments count. Drag the wedge edge on the
        canvas to turn it and the dot to move the centre. Squeeze it all in bends the whole drawing into each wedge. Weld
        seams joins lines across seams so each line plots once. If a point-limit message appears, lower Segments.
        <strong>Sculpt</strong>: choose a brush, then press Gesture mode and drag on the canvas. Each drag is one stroke.
        Undo stroke removes the last one; Clear strokes removes all. Hold Shift to swirl the other way.
        <kbd>Esc</kbd> leaves Gesture mode.</p>
        <p>Effects do not move fills (they keep their base positions), and 3D Scenes do not take effects yet. On very dense
        layers an effect can take a second to recompute; dragging a slider shows a coarser preview until you let go.</p>
      </div>`;
    const effectsRows = `
      <table class="help-kbd-table">
        <tbody>
          ${row(SHF + OPT + k('E'),                       'Apply last effect', 'Effect menu')}
          ${row(OPT + k('↑ / ↓'),                         'Move the focused effect up or down')}
          ${row(k('⌫'),                                   'Delete the focused effect', 'Or the selected layers')}
          ${row(OPT + sep + mouse('drag'),                'Copy effects, or one effect, to another layer')}
          ${row(mouse('drag'),                            'Move effects, or reorder')}
          ${row(SHF + k('F10'),                           'Open the menu for the focused row or card', 'Or the Menu key')}
          ${row(mouse('right-click'),                     'Layer, effect, fx badge, group and empty-space menus')}
          ${row(CMD + k('C') + ' / ' + CMD + k('X') + ' / ' + CMD + k('V'), 'Copy, cut, paste layers')}
          ${row(CMD + k('D') + ' ' + CMD + k('G') + ' ' + CMD + SHF + k('G') + ' ' + CMD + k('E') + ' ' + CMD + k('Z') + ' ' + CMD + SHF + k('Z'), 'Duplicate, group, ungroup, expand, undo, redo')}
        </tbody>
      </table>
      ${callout('Right-clicking an unselected row selects it first. <strong>Known issues:</strong> on Windows, Shift+Alt can switch the keyboard layout, which affects Shift+Alt+E; after an Alt-drag drop the Alt key-up is ignored so Firefox does not open its menu bar. Layer copy, cut and paste never fire while you type in a field or edit canvas text.')}`;
    const layers = `
      ${accordion('Selecting Layers', layerSelectRows, true)}
      ${accordion('Layer Effects', effectsBody, true)}
      ${accordion('Effect shortcuts', effectsRows, true)}
      ${accordion('Organizing Layers', layerOrgRows, true)}
      ${accordion('Stack Order', layerStackRows)}
      ${accordion('Wallpaper Modifier', wallpaperRows)}
      ${callout('Enable <strong>Mask</strong> on a parent layer to clip all nested children inside its silhouette. <strong>Single-click</strong> a group or Morph to select it as one object; <strong>double-click</strong> to step inside and edit one unlocked child (the Morph re-blends live); switch to the <strong>direct-select</strong> tool to reshape that end’s points or bevel; <strong>Esc</strong> steps back out.')}`;

    /* -- Pen -- */
    const penDrawRows = `
      <table class="help-kbd-table">
        <tbody>
          ${row(k('Enter'),             'Commit path')}
          ${row(mouse('double-click'),  'Close path near start')}
          ${row(k('Backspace'),         'Remove last point')}
          ${row(k('Esc'),              'Cancel draft')}
        </tbody>
      </table>`;
    const penModRows = `
      <table class="help-kbd-table">
        <tbody>
          ${row(SHF,  'Constrain angle / handles')}
          ${row(OPT,  'Break/freeze handles',   'also draws shape from center')}
          ${row(CMD,  'Temporary selection while drawing')}
        </tbody>
      </table>`;
    const petalRows = `
      <table class="help-kbd-table">
        <tbody>
          ${row(k('A') + ' ' + k('P') + ' ' + k('+') + ' ' + k('−'), 'Anchor tools')}
          ${row(mouse('middle-click drag'),  'Pan designer canvas')}
          ${row(mouse('scroll wheel'),       'Zoom both petals simultaneously')}
        </tbody>
      </table>`;
    const paperRows = `
      <table class="help-kbd-table">
        <tbody>
          ${row(mouse('click') + ' swatch', 'Pick a paper (Pen / Paper tab ▸ Paper)', 'one undo step')}
          ${row(mouse('click') + ' Color', 'Any paper color; keeps the paper type')}
          ${row('Texture / Ink bleed', 'Surface tooth and how far ink wicks into the sheet')}
          ${row('Scale', 'Grain size: 100 % is the real sheet (25–300 %; also a photo paper\'s tile)', 'one undo step per drag')}
          ${row('Set as default', 'New documents start on this paper')}
          ${row('Use default', 'Apply your default paper to this document')}
          ${row('+ Save as custom…', 'Save this paper to My papers (this browser)')}
          ${row('⋯ on a custom swatch', 'Rename, delete or export that paper', 'Shift+F10')}
          ${row('⋯ beside Save as custom', 'Export all my papers / import a papers file')}
          ${row('Advanced', 'Fine-tune a custom paper (grain, tooth, fibres, bleed…)', 'one undo step per drag')}
          ${row('Texture… ▸ Upload image', 'Make a paper from a photo/scan (set its dpi or width in mm)')}
          ${row('Texture… ▸ Search online', 'Openverse, ambientCG, Wikimedia (Pexels/Unsplash with your key)')}
        </tbody>
      </table>
      ${callout('Paper is saved in the <strong>.vectura</strong> file. Texture and bleed are sized in real millimeters, so a small sheet shows coarser grain than a large one at fit-to-screen. They are a <strong>preview only</strong>: the SVG export stays plotter-clean (no paper, no texture). <strong>None</strong> is a plain sheet in the theme color. The default paper can also be set in <strong>Document Setup ▸ Paper &amp; Selection</strong>.')}
      ${callout('<strong>My papers</strong> are saved in this browser. A document on a custom paper stores the paper inside the file, so it opens the same anywhere; if the paper is not in your library the panel offers <strong>Save to my papers</strong>. Export/Import moves your papers between browsers as a <strong>.json</strong> file.')}
      ${callout('<strong>Photo papers</strong> are de-lit, made seamless and sized in real millimeters; the paper Color tints them. The texture credit (author, licence, source) stays with the paper. If a site blocks direct downloads, use <strong>Open source page</strong> and upload the file.')}`;
    const penModelRows = `
      <table class="help-kbd-table">
        <tbody>
          ${row(mouse('click') + ' model chip', 'Pick a pen model (Pen / Paper tab ▸ Pens, under each pen)', 'one undo step')}
          ${row('Size', 'Pick the model\'s size: sets the pen width to the width it really lays down')}
          ${row(mouse('click') + ' ink drop', 'Ink settings: Bleed, Edge roughness, Opacity, Blobs &amp; pools, Skips, Width jitter', 'one undo step per drag')}
          ${row('Reset to model defaults', 'Remove this pen\'s ink overrides')}
          ${row('Special inks', 'Metallic, neon, glow-in-the-dark, glitter, opaque white on any pen (Ink settings, New Pen)', 'one undo step')}
          ${row('Effect strength / Flake density', 'Tune the special ink (shown while one is set)')}
          ${row(SHF + OPT + k('L'), 'View ▸ Lights Off: the sheet goes dark, glow inks emit', 'click the chip to restore')}
          ${row('Pens ⋯', 'Pen Studio…, Export pens, Import pens… (.json), My pens…')}
          ${row('Save to My pens', 'Keep a pen in this browser; My pens are listed first in the model picker')}
        </tbody>
      </table>
      ${callout('A pen is a plain color + diameter pen unless you give it a <strong>model</strong> (Micron, Sharpie, Uni-ball Signo, Gelly Roll, Sign Pen, fountain pen, …). The preview then draws the pen\'s real look: edge bleed, blobs at pen-down, pools at corners, gel skips, opacity. On a realistic paper plain pens bleed at the edges too. Typing a width marks the size <strong>custom</strong>. Everything is a <strong>preview only</strong>: the SVG plots the pen width in the pen color.')}
      ${callout('<strong>Special inks</strong> catch the light: metallic and glitter flakes stay fixed to the stroke while their glints move as you pan and zoom. <strong>Lights Off</strong> is a view only (never saved). <strong>Pen files</strong> (.json) carry color, width, model, size, special ink and ink settings; imported pens are added as new pens.')}`;
    const penStudioRows = `
      <table class="help-kbd-table">
        <tbody>
          ${row('Pens ⋯ ▸ Pen Studio…', 'Open Pen Studio (also the footer button of the pen picker)', 'Esc closes a dialog first, then the Studio')}
          ${row('Pen boxes', 'Group the pens you own: pin, collapse, export a box, add a pen, new box, Import box…; click a selected pen again to rename it')}
          ${row('Sizes', 'Click to add or remove a size you own; the outlined size is the one tested')}
          ${row('Paper', 'Pick a paper to test on, or switch to All papers for a matrix; a faint note means the ink barely shows')}
          ${row('Sliders', 'Tune Bleed, Pen-down blob, Overlap, Skips, Starvation and Coverage on dark; a change stays a draft (UNSAVED) until you Save changes, Save as new pen or Discard')}
          ${row('Complement', 'Pick a paired ink (chips, Randomize, Lines 3 to 7, weave mode) and see both woven together')}
          ${row('Use in document', 'Apply the tested pen and size to the document pen, or add it as a new pen', 'one undo step')}
        </tbody>
      </table>
      ${callout('<strong>Pen Studio</strong> is a workshop: nothing you do there changes the document until you press <strong>Use in document</strong>. Boxes, sizes and tuned pens are stored in this browser. Pen files are schema v2; older versions of Vectura cannot read them.')}`;
    const inkSetsBody = `
      <div class="help-prose" id="help-ink-sets" data-help-section="ink-sets">
        <p><strong>Ink sets.</strong> Open Pen / Paper &#9656; Ink set. A set names five roles: Key (darks), Shadow, Accent,
        Tint and Paper (a paper-colored highlight pen). The Pens stepper chooses how many pens the sheet uses: with 3 pens
        the Tint role is drawn by Accent, with 1 pen everything is Key. <em>Apply</em> adds the pens the set needs and
        leaves your inks alone; <em>Apply and recolor</em> also changes the colors of the pens in use. <em>Save as set&hellip;</em>
        keeps the current inks in My ink sets, which you can export and import from the &hellip; menu.</p>
        <p><strong>Pen catalog.</strong> In the pen picker open the <em>Catalog</em> tab: filter by brand, family or width,
        pick a size and color, then <em>Add to document</em> (it joins the document pens; assign it to layers as usual) or
        <em>Add to My pens</em>. Estimated widths are marked. <strong>Paper &#9656; Brands&hellip;</strong> applies a named
        sheet and saves it to My papers.</p>
        <p><strong>Pen coverage.</strong> A pen lays a line wider than its nib, so dark tones fill in and clog. In Pen Studio
        pick a pen and paper, then <em>Tone strip test</em>. Plot the strip. In the top row, find the first patch where the
        lines merge into solid ink, then <em>Tune coverage</em> and choose that patch number. Turn on Compensate Pen Coverage
        in an Image Trace layer to space its lines for the real width. Tuning belongs to the pen and paper, not to the
        document.</p>
        <p><strong>Opacity along stroke.</strong> Stroke options &#9656; Opacity along stroke. Linear fades each stroke from
        Low to High, Middle peak is faint at both ends, Wave repeats. The ink preview shows it. The SVG carries it on each
        path as <code>data-vectura-opacity</code> so a machine driver can map it to pen depth. Plain pens on plain paper show
        no preview.</p>
        <p><strong>Gradient paper.</strong> Pen / Paper &#9656; Gradient: pick Linear or Radial or a preset. Switch on Edit on
        sheet, then drag the square handles to move the gradient and the round stops to move colors. Click the line to add a
        stop. Double-click a stop to remove it. Change a stop color with its color box. Flat removes the gradient. The
        gradient is a preview; SVG and G-code export contain ink only.</p>
      </div>`;
    const pen = `
      ${accordion('Paper (Pen / Paper tab)', paperRows, true)}
      ${accordion('Pen models &amp; ink', penModelRows, true)}
      ${accordion('Ink sets, pen catalog, coverage and gradient paper', inkSetsBody)}
      ${accordion('Pen Studio', penStudioRows)}
      ${accordion('Path Drawing', penDrawRows, true)}
      ${accordion('Modifier Keys', penModRows, true)}
      ${accordion('Petal Designer', petalRows)}`;

    /* -- File and Export -- */
    const fileExport = `
      <table class="help-kbd-table">
        <tbody>
          ${section('File',
            row(CMD + SHF + k('H'), 'Start Page', 'Back to the Start Page; again to return to the canvas') +
            row(CMD + k('N'),       'New canvas', 'Asks first when the canvas has unsaved changes') +
            row(CMD + k('O'),       'Open project', 'Pick or drop several .vectura files to open them all; each becomes a Start Page plate') +
            row(CMD + OPT + k('1–8'), 'Open a recent project', 'File ▸ Open Recent lists them') +
            row(CMD + k('S'),       'Save', 'Writes over the opened file in Chrome and Edge; downloads in other browsers') +
            row(CMD + SHF + k('S'), 'Save As…', 'Chrome and Edge only: pick a new file and keep working in it') +
            row(CMD + k('S'),       'Save preset (config panel focused, after editing a preset)') +
            row(CMD + k('I'),       'Import SVG') +
            row(CMD + SHF + k('E'), 'Export SVG') +
            row(CMD + k('K'),       'Document Setup')
          )}
          ${section('Start Page',
            row(k('Esc'),                'Leave the Start Page', 'Back to the canvas, when one is open; an open popover closes first') +
            row(mouse('drag'),           'Rotate a 3D piece', 'On the Portfolio band and on plates; Still stops the sway') +
            row(k('Arrow keys'),         'Turn a focused 3D piece', 'Shift turns it further')
          )}
          ${section('Start Page · Arrange plates',
            row(OPT + k('↑ / ↓'),   'Move the focused plate up or down', 'While arranging the Plates section; Esc or Done returns focus to Arrange')
          )}
          ${section('Send to Plotter · Machine tab',
            row(k('Arrow keys'),    'Jog the pen', 'Shift = 10x the step, Alt = 0.1x') +
            row(k('PageUp') + ' / ' + k('PageDown'), 'Pen up / pen down') +
            row(k('Esc'),           'Stop a running plot', 'Safe stop: feed hold, reset, pen raised')
          )}
          ${section('Isometric Voxel Field dials',
            row(mouse('click'),     'Turn the field a quarter turn', 'Select one Isometric Voxel Field layer with the Select tool, then click the arrow left (counter-clockwise) or right (clockwise) of the turn dial in the lower-left corner') +
            row(mouse('drag'),      'Snap the field to 0, 90, 180 or 270 degrees', 'Drag around the turn dial ring') +
            row(mouse('drag'),      'Aim the layer light', 'Drag the sun on the light dial in the lower-right corner; 5 degree steps, hold Shift for 1 degree') +
            row(k('Esc'),           'Cancel a dial drag', 'The value returns and no undo step is left')
          )}
          ${section('Commands &amp; generation',
            row(SHF + sep + CMD + sep + k('P'), 'Command palette', 'Press again, or Esc, to close. Inside: Up / Down move, PageUp / PageDown move by 8, Enter runs') +
            row(k('G'),             'Generate', 'A heavy algorithm with Live switched off, when focus is not in a text field') +
            row(k('Esc'),           'Leave Paint influence mode', 'Also cancels a stroke in progress') +
            row(k('Esc') + ' / ' + k('Space'), 'Stop Snapshot Sequence playback', 'View ▸ Snapshot Sequence') +
            row(OPT + k('← / →'),   'Move the focused snapshot card earlier or later', 'In the Snapshot Sequence strip') +
            row(k('Esc'),           'Close the plot simulation', 'Space plays or pauses it only when no plotter is connected') +
            row(k('↑ / ↓'),         'Move a focused Scene 3D pass', 'On the pass grip')
          )}
          ${section('Help',
            row(k('F1'),            'Help Guide') +
            row(k('?'),             'Keyboard shortcuts')
          )}
        </tbody>
      </table>
      ${callout('The <strong>Start Page</strong> holds New canvas, Open and your recent projects. Open it from <em>File ▸ Start Page…</em>, with the shortcut, or by clicking the wordmark at the top left; the canvas you were on stays alive underneath. Use <em>Settings ▸ Backup</em> on the Start Page to export your Start Page settings to a file and import them on another device; works and recents are not included. Turn <em>Show Start Page on launch</em> off here or in <em>Document Setup ▸ History &amp; Preferences</em> (that also turns on <em>Save preferences in cookie</em>, so the choice is remembered). Some browsers keep <b>Cmd/Ctrl+N</b> and <b>Shift+Cmd/Ctrl+H</b> for themselves while Vectura runs in a tab; the File menu has the same actions. With <strong>Developer Mode</strong> on (Document Setup ▸ Contributor / Presets), <em>Edit Start Page plates…</em> opens the Start Page on the shipped example plates for editing; <em>Export defaults…</em> (word, title, layout, colorway and manual colors) writes them back to <code>src/config/start-page-picks.js</code>.')}
      ${callout('<strong>Help ▸ About Vectura Studio</strong> shows the version (the one on GitHub <code>main</code>), the developer and a link to the GitHub repository. <em>Copy version info</em> copies a one-line version string for bug reports.')}
      ${callout(`
        <strong>Export SVG</strong> includes four optimization passes you can mix and match:
        <ul class="help-callout-list">
          <li><strong>Line Simplify</strong> — reduce anchor count while preserving shape.</li>
          <li><strong>Line Sort</strong> — reorder paths to minimize pen travel distance.</li>
          <li><strong>Multipass</strong> — repeat strokes for heavier ink deposit.</li>
          <li><strong>Remove Hidden Geometry</strong> — strip masked-out paths from output.</li>
        </ul>
        A live preview shows pen-order color coding before you download.
      `)}
      ${callout('<strong>Device Output&hellip;</strong> (File menu) writes files for your plotter: pick a machine type and model, check the &ldquo;What to verify&rdquo; note, then export. G-code is written for generic GRBL, servo-Z and UUNATEK 3.0 machines; AxiDraw and NextDraw get an SVG plus a Python script that only previews until you run it with <code>--plot</code>. Nothing is sent to a machine. Fix any red safety check before exporting: the button stays off until you do. <kbd>Esc</kbd> closes the wizard.')}
      ${callout('<strong>Drying schedule</strong> (Send to Plotter &#9656; Setup, or Device Output &#9656; Advanced) keeps wet ink from smearing. Set how many wet strokes one area may hold and how long a stroke takes to dry. The plot reorders strokes and waits with the pen up when it must. The time estimate and the simulation include the waits. <strong>Plot Preparation</strong> (File menu) joins touching paths, removes duplicates and exports plain SVG 1.1. Protect a layer to keep its paths exactly as drawn. <kbd>Esc</kbd> closes the panel.')}
      ${callout('<strong>Resume, Dry run and Plot log</strong> (Send to Plotter). If a plot stops, the Stopped card shows where: the path number and how many millimeters along it. Choose the path and a back-up distance (default 5 mm) and press Resume; the pen restarts that far back so no gap is left. Dry run traces the outline of the artwork with the pen up, then goes home. The Plot log lists your last 200 plots with how each ended; add a note, or press Open to load the artwork as it was plotted.')}
      ${callout('<strong>Plot speed</strong> (Pens panel, Ink settings): give a pen a drawing speed and a moving speed as a share of the machine maximum. The real speed in mm/s shows beside each. Leave a field empty to use the global speed. Use on all pens copies the two values to every pen. The time estimate, the simulation and the G-code follow these speeds. <strong>File &#9656; Alignment Test Sheet</strong> makes a sheet with marks at the corners, side midpoints and centre. Plot it to check that the paper sits square on the bed.')}
      ${callout('<strong>HP-GL:</strong> choose HP-GL plotter in Device Output, pick a model and export. The file uses plotter units of 0.025 mm from the bottom-left corner and selects pens with SP. Check the paper size and P1/P2 points on your plotter first. <strong>EBB (AxiDraw)</strong> in Send to Plotter is untested on hardware: remove the pen, park the carriage at the start corner and confirm it before the first plot.')}
      ${callout('<strong>Simulate plot</strong> (Send to Plotter, Setup or Plot tab) plays the route the plotter will take. Solid lines are drawn strokes, dashed lines are pen-up travel, the ring is the pen. Drag the slider to jump anywhere. Nothing is sent to the plotter. The time estimate accounts for acceleration and corner slow-downs but excludes manual pen changes and homing; the Document Overview shows it as <em>Plotter est.</em>.')}
      ${callout('<strong>Export Animated SVG…</strong> is a separate File action for the Harmonograph — it emits a self-contained, looping <em>draw-on</em> SVG (the strokes draw themselves on repeat) for sharing the figure drawing itself. The canonical Export SVG stays clean and static.')}
      ${callout('<strong>Send to Plotter…</strong> (File menu) streams the document to a UUNATEK 3.0 pen plotter from Chrome or Edge over USB (it needs <code>http://localhost</code> or <code>https</code>, and the vendor app must be closed). First run: Connect (the board restarts, so set the origin after every connect), Axis check, Pen height, Origin &amp; paper, Frame. The Setup tab sets placement and per-pen speed, height, dwell, passes, path order and brush re-dip; try Air plot or the Simulator first. Stop (or Esc) is a safe stop, and a Resume from path is offered afterward. Firmware settings are never written. Full guide: <code>docs/plotter-send.md</code>.')}`;

    /* -- Touch -- */
    const t = (name) => `<strong>${name}</strong>`;
    const touchPageRows = `
      <table class="help-kbd-table">
        <tbody>
          ${row(t('Tap'),                          'Select an object or layer', 'A tap within 22 px of a stroke selects it · a locked layer selects nothing')}
          ${row(t('Drag'),                         'Move the selected object')}
          ${row(t('Pinch') + ' · ' + t('Two-finger drag'), 'Zoom · pan the canvas')}
          ${row(t('Undo / Redo buttons'),          'Undo and redo the last change', 'Two-finger tap = undo · Three-finger tap = redo · Zoom In, Zoom Out and Fit buttons set the view')}
          ${row(t('Done chip') + ' · ' + t('Double-tap'), 'Finish a pen path')}
          ${row(t('Modifier bar'),                 'Multi-select, Constrain, Duplicate and Pan apply to the next gesture', 'Double-tap a modifier to lock it')}
          ${row(t('Hold a layer row') + ' · ' + t('Tap ⋯'), 'Open the layer menu', '&ldquo;Selection menu&hellip;&rdquo; in the context bar')}
          ${row(t('Hold the canvas'),              'Select the object under your finger and open the canvas menu', 'Select, Direct Selection and Hand tools · on empty canvas the menu offers Select All')}
          ${row(t('Hold an icon button'),          'Show its name', 'The name shows while your finger is down and for 1.5 s after')}
          ${row(t('Drag a grip'),                  'Reorder layers and panels')}
          ${row(t('Tap a value chip'),             'Type a value', 'Hold a slider label to open its Reset to default menu')}
          ${row(t('Hold a button marked ▸'),       'Open its sub-menu (on touch, tap it again when it is active)')}
        </tbody>
      </table>`;
    const touch = `
      ${callout('Touch and Apple Pencil input use the same tools as the mouse. The modifier bar replaces the Shift, Option and Cmd keys.')}
      ${touchPageRows}`;

    return `
      <div class="help-wrap">
        <div class="help-toolbar">
          <div class="help-tabs">
            <button class="help-tab-btn" data-tab="quickstart"  type="button">Quick Start</button>
            <button class="help-tab-btn" data-tab="algorithms"  type="button">Algorithms</button>
            <button class="help-tab-btn" data-tab="tools"       type="button">Tools</button>
            <button class="help-tab-btn" data-tab="canvas"      type="button">Canvas</button>
            <button class="help-tab-btn" data-tab="layers"      type="button">Layers</button>
            <button class="help-tab-btn" data-tab="pen"         type="button">Pen</button>
            <button class="help-tab-btn" data-tab="fileexport"  type="button">File &amp; Export</button>
            <button class="help-tab-btn" data-tab="touch"       type="button">Touch</button>
          </div>
          <div class="help-platform-toggle">
            <button class="help-platform-btn" data-platform="mac" type="button">⌘ Mac</button>
            <button class="help-platform-btn" data-platform="win" type="button">Ctrl Win</button>
            <button class="help-platform-btn" data-platform="touch" type="button">Touch</button>
          </div>
        </div>
        <div class="help-panels">
          <div class="help-panel" data-panel="quickstart" >${quickStart}</div>
          <div class="help-panel" data-panel="algorithms" >${algorithms}</div>
          <div class="help-panel" data-panel="tools"      >${tools}</div>
          <div class="help-panel" data-panel="canvas"     >${canvas}</div>
          <div class="help-panel" data-panel="layers"     >${layers}</div>
          <div class="help-panel" data-panel="pen"        >${pen}</div>
          <div class="help-panel" data-panel="fileexport" >${fileExport}</div>
          <div class="help-panel" data-panel="touch"      >${touch}</div>
        </div>
      </div>`;
  }

  function _applyHelpPlatform(root, platform) {
    requireDeps('_applyHelpPlatform');
    // Touch is not a third key set: kbd text stays on the mac/win value.
    let keys = platform;
    if (platform === 'touch') {
      keys = (this && this._helpKeyPlatform)
        || (/Mac|iPod|iPhone|iPad/.test(navigator.platform) ? 'mac' : 'win');
    } else if (this) {
      this._helpKeyPlatform = platform;
    }
    root.querySelectorAll('[data-mac]').forEach(el => {
      el.textContent = keys === 'mac' ? el.dataset.mac : el.dataset.win;
    });
    root.querySelectorAll('.help-platform-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.platform === platform);
    });
  }

  function openHelp(focusShortcuts = false) {
    requireDeps('openHelp');
    const body = this.buildHelpContent();
    this.openModal({ title: 'Help Guide', body, cardClass: 'modal-card--help' });
    const wrap = this.modal.bodyEl.querySelector('.help-wrap');
    if (!wrap) return;

    const isMac = /Mac|iPod|iPhone|iPad/.test(navigator.platform);
    if (!this._helpPlatform) {
      // TUX-052: body.touch-ui (never maxTouchPoints) picks the Touch page by default.
      const touchUi = !!(document.body && document.body.classList.contains('touch-ui'));
      this._helpKeyPlatform = isMac ? 'mac' : 'win';
      this._helpPlatform = touchUi ? 'touch' : this._helpKeyPlatform;
    }
    this._applyHelpPlatform(wrap, this._helpPlatform);

    wrap.querySelectorAll('.help-platform-btn').forEach(btn => {
      btn.onclick = () => {
        this._helpPlatform = btn.dataset.platform;
        this._applyHelpPlatform(wrap, this._helpPlatform);
        if (this._helpPlatform === 'touch') switchTab('touch');
      };
    });

    const switchTab = (id) => {
      wrap.querySelectorAll('.help-tab-btn').forEach(b =>
        b.classList.toggle('active', b.dataset.tab === id));
      wrap.querySelectorAll('.help-panel').forEach(p => {
        p.hidden = p.dataset.panel !== id;
      });
      this._lastHelpTab = id;
    };

    wrap.querySelectorAll('.help-tab-btn').forEach(btn => {
      btn.onclick = () => switchTab(btn.dataset.tab);
    });

    const initial = focusShortcuts ? 'tools'
      : (this._helpPlatform === 'touch' && !this._lastHelpTab ? 'touch' : (this._lastHelpTab || 'quickstart'));
    switchTab(initial);
    // TUX-052: the modal focuses its first control (Quick Start) after open, on a timer. Redirect that
    // initial focus to the active tab so a focus ring never makes an inactive tab look selected.
    const redirect = (e) => {
      const t = e.target;
      if (!t || !t.classList || !t.classList.contains('help-tab-btn') || t.classList.contains('active')) return;
      const activeBtn = wrap.querySelector('.help-tab-btn.active');
      wrap.removeEventListener('focusin', redirect);
      if (activeBtn) activeBtn.focus({ preventScroll: true });
    };
    wrap.addEventListener('focusin', redirect);
    window.setTimeout(() => wrap.removeEventListener('focusin', redirect), 400);
  }

  Modals.HelpShortcuts = {
    /**
     * Inject closure-captured legacy ui.js IIFE locals.
     * @param {object} _deps - reserved (no IIFE-local deps today; argument is
     *   accepted so the bind() shape matches every other Phase 2/3 module).
     */
    bind(_deps) {
      DEPS = _deps || {};
    },
    buildHelpContent,
    _applyHelpPlatform,
    openHelp,
    installOn(proto) {
      proto.buildHelpContent = function() { return buildHelpContent.call(this); };
      proto._applyHelpPlatform = function(root, platform) { return _applyHelpPlatform.call(this, root, platform); };
      proto.openHelp = function(focusShortcuts = false) { return openHelp.call(this, focusShortcuts); };
    },
  };
})();
