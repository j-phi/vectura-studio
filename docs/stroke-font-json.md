# Stroke font JSON format

Vectura imports and exports single-line (single-stroke) fonts as plain JSON. Drop a `.json` file on the Text panel, or use **Import JSON font** under the font picker. **Export face** saves the current single-stroke face (a bundled face, an imported face or the built-in Vectura face) in the same format, so you can edit it and bring it back.

Imported faces appear in the picker under **Imported**. The font data is stored on the text layer (`customFontData`), so a saved project opens correctly on a machine that never imported the file.

## Schema (version 1)

```json
{
  "format": "vectura-stroke-font",
  "version": 1,
  "id": "my-face",
  "label": "My Face",
  "yAxis": "down",
  "metrics": { "capHeight": 14, "baseline": 14, "xHeight": 8, "descender": 5, "mono": 10 },
  "glyphs": {
    " ": { "advance": 6, "strokes": [] },
    "A": { "advance": 12, "strokes": [[[1.5, 14], [6, 0], [10.5, 14]], [[3.2, 8.7], [8.8, 8.7]]] },
    "O": { "advance": 12.5, "strokes": [[[6, 0], [11, 7], [6, 14], [1, 7], [6, 0]]], "curves": [1] }
  },
  "alias": { "-": "orn-dash" }
}
```

| Field | Required | Meaning |
|---|---|---|
| `format` | no | Must be `"vectura-stroke-font"` when present. |
| `version` | no | `1`. A newer version is refused. |
| `id`, `label` | no | Used to name the face. The face id becomes `ss-user-<id>`. Importing the same id again replaces the face. |
| `yAxis` | no | `"down"` (default, y grows toward the descender, like the bundled faces) or `"up"` (typical font-editor grids). |
| `metrics.capHeight` | yes | Cap height in your grid units. The whole font is scaled so this becomes 14 internal units. |
| `metrics.baseline` | no | The y value of the baseline in your grid. Default: `capHeight` for `"down"`, `0` for `"up"`. |
| `metrics.xHeight` | no | Lowercase height above the baseline. Default 6/14 of the cap height. |
| `metrics.descender` | no | Depth of the descender below the baseline. Default 5/14 of the cap height. |
| `metrics.mono` | no | Advance used by the Monospace toggle. Default: the median glyph advance. |
| `glyphs` | yes | Map from a character to a glyph. A key longer than one character is a named glyph that only an `alias` can reach. |
| `glyph.advance` | yes | Advance width in grid units (zero or more). |
| `glyph.strokes` | yes | List of polylines, each a list of `[x, y]` points (at least two). Use `[]` for blank glyphs such as space. Each stroke is one pen pass. |
| `glyph.curves` | no | One `0`/`1` flag per stroke. `1` means the points are samples of a smooth curve, and the text layer draws that stroke as native cubic beziers instead of straight chords. Sample curves densely (about 0.5 grid units apart). |
| `alias` | no | Maps a character to another glyph key (for example keyboard shortcuts to ornaments). |

x runs left to right with the pen origin at x = 0 and the advance measured from it.

## Limits and errors

Files over 2 MB, more than 2048 glyphs, more than 64 strokes or 4000 points in a glyph, or coordinates beyond 10000 in magnitude are refused. Every problem is reported in plain language with the glyph, stroke and point it concerns (the first eight are shown). A refused file never changes the current font.

## Notes

- Strokes are drawn exactly as authored. Do not use dense straight polylines to fake curves; flag them with `curves` so they render as smooth beziers.
- Bold, Italic, Monospace and Vertical Align work on imported faces like on bundled ones.
