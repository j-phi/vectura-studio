/**
 * Parameter info copy for "mirror". See common.js for the entry schema.
 */
(() => {
  const G = (typeof window !== 'undefined' ? window : globalThis);
  const Vectura = (G.Vectura = G.Vectura || {});
  Object.assign((Vectura.PARAM_INFO = Vectura.PARAM_INFO || {}), {
    'mirror.type': {
      title: 'Mirror Type',
      body: `
        <p class="modal-text">
          Mirrors copy and transform your layer's paths in real time. Choose a type that matches the kind of
          symmetry you want. Each Mirror effect holds one mirror. For compound effects, choose Effect &gt; Mirror again to add more.
        </p>
        <div class="modal-section">
          <div class="modal-ill-label">Line</div>
          <p class="modal-text">
            Reflects your artwork across a straight line — like folding a piece of paper. You control the angle
            of the fold and how far the axis is shifted from center. The result is one mirrored copy alongside
            the original. Great for bilateral symmetry (left/right or top/bottom).
          </p>
        </div>
        <div class="modal-section">
          <div class="modal-ill-label">Radial</div>
          <p class="modal-text">
            Spins copies of your artwork around a center point. Three modes are available:
            <br><br>
            <strong>Dihedral (kaleidoscope)</strong> — combines rotation with reflection, like a true kaleidoscope.
            N copies are arranged in a circle, alternating between original and mirrored.
            <br><br>
            <strong>Rotation only</strong> — repeats the original N times around the center with no mirroring.
            Think of a spinning pinwheel or fan blade.
            <br><br>
            <strong>Edge reflections</strong> — reflects along each slice boundary instead of the midpoint,
            producing a different symmetry feel with hard mirror edges between segments.
          </p>
        </div>
        <div class="modal-section">
          <div class="modal-ill-label">Arc</div>
          <p class="modal-text">
            Reflects geometry through a curved boundary — imagine looking at your art in a curved fun-house
            mirror. Points inside the circle get flipped to the outside (or vice versa), creating an inversion
            effect that stretches and compresses shapes in interesting ways. Use Strength to blend between
            the original and reflected position, and Falloff to fade the effect at the arc's edges.
          </p>
        </div>
        <div class="modal-section">
          <div class="modal-ill-label">Wallpaper</div>
          <p class="modal-text">
            Treats your artwork as a small tile and stamps it across the entire canvas — like bathroom
            floor tiles, gift wrap, or a repeating fabric. The <strong>Tile Width</strong> and
            <strong>Tile Height</strong> controls set the size of each repeat unit.
            <br><br>
            The difference from just tiling a copy is <em>symmetry</em>: each group specifies how
            copies are rotated, reflected, or shifted relative to one another, giving the repeat a
            distinctive visual character. There are exactly 17 mathematically distinct ways to do
            this — called wallpaper groups — ranging from a plain copy-paste grid (p1) to a full
            kaleidoscope with 6-fold rotation and 6 mirror axes (p6m).
            <br><br>
            Tap the <strong>(i)</strong> button next to the Group selector for plain-English
            descriptions of all 17 groups.
          </p>
        </div>
      `,
      hidePreview: true,
    },
    'mirror.wallpaperGroup': {
      title: 'Wallpaper Group',
      body: `
        <p class="modal-text">
          Mathematicians have proven there are exactly 17 ways to tile a flat surface with repeating symmetry.
          Each "wallpaper group" is a recipe that says which combination of moves — sliding, rotating,
          and reflecting — are used to fill the canvas. Your drawing is placed in one small tile, and the
          group determines how that tile is copied to cover the whole surface.
        </p>
        <p class="modal-text">
          The groups are organized by their grid shape: <strong>Oblique</strong> (any angle, most flexible),
          <strong>Rectangular</strong> (right-angle grid), <strong>Square</strong> (equal sides, 90° grid),
          and <strong>Hexagonal</strong> (60° grid, triangular or honeycomb base).
        </p>
        <div class="modal-section">
          <div class="modal-ill-label">Oblique grid — no mirrors, free angle</div>
          <p class="modal-text">
            <strong>p1 — Translation only.</strong> The simplest repeat: your tile is copied side-by-side and
            top-to-bottom with no flipping or turning. Like basic gift wrap or plain wallpaper. Every copy
            looks exactly the same and points the same way.
            <br><br>
            <strong>p2 — 180° Rotation.</strong> Each tile is also copied upside down. Think of a fabric
            where the motif alternates between right-side-up and flipped 180°. Still no mirrors — just
            a half-turn.
          </p>
        </div>
        <div class="modal-section">
          <div class="modal-ill-label">Rectangular grid — mirrors and glides</div>
          <p class="modal-text">
            <strong>pm — One mirror stripe.</strong> The tile is reflected left-right across a vertical (or
            horizontal) line, then the pair is tiled. Like a fence where every other plank is a mirror
            image. Creates clean bilateral symmetry in stripes.
            <br><br>
            <strong>pg — Glide reflection.</strong> Like pm, but the reflected copy is also shifted half
            a step before tiling. Think of alternating left and right footprints, or a brick stagger.
            There are no straight mirror lines — only the slide-then-flip combo.
            <br><br>
            <strong>cm — Diagonal mirror on a centered grid.</strong> Combines a mirror with a centered
            (offset-row) rectangular lattice. Creates patterns where diagonal stripes of mirrored pairs
            alternate across the surface.
            <br><br>
            <strong>pmm — Two perpendicular mirrors.</strong> Mirrors run both horizontally and vertically.
            Every tile is reflected in both directions, creating strong four-way symmetry. Like cross-stitch
            or classic quilt blocks — anything placed anywhere gets mirrored to all four quadrants.
            <br><br>
            <strong>pmg — One mirror plus one glide.</strong> One axis has a true mirror, the other has a
            glide reflection. More variety than pmm: some edges are reflected cleanly, others are reflected
            and shifted. Produces patterns with a lively but organized feel.
            <br><br>
            <strong>pgg — Two glide reflections.</strong> Two glide axes at right angles, but no straight
            mirrors at all. The result is an energetic, slightly pinwheel-like rectangular pattern. Commonly
            seen in woven fabric designs.
            <br><br>
            <strong>cmm — Two mirrors on a centered grid.</strong> Two perpendicular mirrors on a rhombic
            (centered) lattice. Rich rectangular symmetry — similar to pmm but the tile grid itself is
            diagonally centered, producing a different visual rhythm.
          </p>
        </div>
        <div class="modal-section">
          <div class="modal-ill-label">Square grid — fourfold rotation</div>
          <p class="modal-text">
            <strong>p4 — Fourfold spin only.</strong> Your tile is rotated at 0°, 90°, 180°, and 270°
            around each grid corner. Like a spinning pinwheel or propeller. No mirrors — just four
            quarter-turns. Works perfectly on a square grid.
            <br><br>
            <strong>p4m — Fourfold rotation plus all mirrors.</strong> The richest square pattern: four
            rotations and four mirror axes (both straight and diagonal). Every possible square symmetry
            is present. Think Islamic geometric tiles, bathroom floor patterns, or detailed mandalas.
            This is one of the most visually striking groups.
            <br><br>
            <strong>p4g — Fourfold rotation plus glide mirrors.</strong> Four rotations with glide
            reflections rather than straight mirrors. Similar to p4m but the mirror edges are offset,
            creating a subtly different "pinwheeling" square pattern. The tile sits at a 45° diagonal
            relative to p4m.
          </p>
        </div>
        <div class="modal-section">
          <div class="modal-ill-label">Hexagonal grid — threefold and sixfold rotation</div>
          <p class="modal-text">
            <strong>p3 — Threefold spin only.</strong> Three 120° rotations on a triangular grid. Your
            tile spins like a three-bladed fan or propeller. No mirrors — pure rotation. Honeycombs and
            triangular tessellations use this underlying structure.
            <br><br>
            <strong>p3m1 — Threefold rotation plus mirrors through the center.</strong> Adds three
            mirror axes that all pass through the rotation center. Creates highly symmetrical hexagonal
            patterns — think detailed snowflake-like designs or Celtic knotwork.
            <br><br>
            <strong>p31m — Threefold rotation plus mirrors through the edges.</strong> Similar to p3m1
            but the mirror axes run through tile edges instead of the rotation center. Slightly less
            symmetric feel — the mirrors don't all converge at one point, giving a different visual rhythm.
            <br><br>
            <strong>p6 — Sixfold spin only.</strong> Six copies at 60° intervals around each vertex —
            like a snowflake or a clock face. No mirrors, just pure 6-fold rotation. Creates elegant
            pinwheel hexagonal patterns.
            <br><br>
            <strong>p6m — Sixfold rotation plus all mirrors.</strong> The most symmetric group of all 17.
            Six rotations plus six mirror axes. Every possible hexagonal symmetry is present — like a
            full kaleidoscope on a hex grid. Think detailed snowflakes, stained glass rosettes, or
            intricate mandala patterns.
          </p>
        </div>
      `,
      hidePreview: true,
    },
    'mirror.replacedSide': {
      title: 'Replaced Side',
      description: 'The side that gets replaced by the reflection. For Line: positive or negative relative to the axis normal. For Arc: outer (beyond radius) or inner (within radius).',
    },
    'mirror.radius': {
      title: 'Arc Radius',
      description: 'Radius of the circular mirror in canvas units. Geometry drawn inside or outside this circle is reflected through it.',
    },
    'mirror.arcStart': {
      title: 'Arc Start',
      description: 'Starting angle (degrees) of the arc guide. Together with Arc End, this defines the visible portion of the mirror circle.',
    },
    'mirror.arcEnd': {
      title: 'Arc End',
      description: 'Ending angle (degrees) of the arc guide. The arc span from Start to End marks where the reflective boundary is drawn.',
    },
    'mirror.strength': {
      title: 'Strength',
      description: 'Blends the reflected copy between its source position (0%) and the full inversion (100%). At 50% the reflection is halfway across the arc.',
    },
    'mirror.falloff': {
      title: 'Falloff',
      description: 'Fades strength toward zero at the arc endpoints, leaving the reflection fullest at the arc midpoint. Higher values create a more pronounced edge fade.',
    },
    'mirror.clipToArc': {
      title: 'Clip to Arc Span',
      description: 'When on, only geometry whose midpoint falls within the Arc Start–End angular window gets reflected. Geometry outside the window is kept but not inverted.',
    },
    'mirror.rotationOffset': {
      title: 'Rotation Offset',
      description: 'Rotates each reflected copy by this many degrees around the inversion circle center after reflecting. Creates pinwheel or spiral-bloom effects.',
    },
    'mirror.copies': {
      title: 'Copies',
      description: 'Fans out N evenly-spaced rotational copies of the reflected geometry around the full circle. Combine with inner→outer for mandala-style inversions.',
    },
  });
})();
