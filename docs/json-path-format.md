# JSON path format

A small, hand-writable format for bringing plotter paths into Vectura Studio from scripts and
other tools. Open it with **File > Import SVG or JSON…** (any `.json` file) or link it to keep the
canvas in sync with the file (see the file link in `docs/` and the Help guide).

```json
{
  "units": "mm",
  "width": 200,
  "height": 150,
  "layers": [
    {
      "name": "Outline",
      "color": "#222222",
      "paths": [
        { "points": [[10, 10], [190, 10], [190, 140], [10, 140]], "closed": true },
        { "points": [[20, 75], [60, 40], [100, 75], [140, 110], [180, 75]] }
      ]
    },
    {
      "name": "Dots",
      "color": "crimson",
      "paths": [
        { "points": [[50, 50]] },
        { "points": [[150, 100]] }
      ]
    }
  ]
}
```

## Fields

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `units` | `"mm"`, `"cm"`, `"in"`, `"pt"`, `"px"` | no, default `"mm"` | Unit of every coordinate. `px` is a CSS pixel (96 per inch). |
| `width`, `height` | positive number, in `units` | no | The drawing's box. When present, the box is centered on the page, so empty margins in your drawing are kept. When absent, the bounds of the paths are centered. |
| `layers` | array | yes | One Vectura layer per entry, in drawing order. |
| `layers[].name` | string | no | Layer name. Default `JSON Layer N`. |
| `layers[].color` | string | no | Pen color: hex (`#rgb`, `#rrggbb`), a color name, `rgb()` or `hsl()`. An invalid color is ignored with a warning. |
| `layers[].strokeWidth` | positive number, in `units` | no | Stroke width. |
| `layers[].paths` | array | yes | The paths of the layer. |
| `paths[].points` | array of `[x, y]` | yes | Coordinates with the origin at the top left and y growing downward, like SVG. |
| `paths[].closed` | boolean | no, default `false` | Joins the last point back to the first. Needs 3 or more points. |

## One-point paths are taps

A path with a single point is a pen tap: the plotter touches the pen down at that spot, which makes
a dot. Use it for stippling. (Internally it is a 0.02 mm stroke.)

## Shorthand

A document with a top-level `paths` array and no `layers` is read as a single layer.

## Limits and errors

- Up to 200,000 paths and 2,000,000 points per file. A larger file is refused with a message that names the limit.
- Points are joined with straight lines. To get curves, supply enough points; Vectura does not smooth imported paths (Curves is off for imported layers, you can switch it on in the layer controls).
- A file that does not parse, or has a bad value, is rejected with a message such as `layers[1].paths[3].points[2] must be [x, y] with finite numbers.` Nothing is imported in that case.
- Warnings (an unusable color, an empty path, a 2-point closed path) are shown after a successful import.
