# Wave 2 - ink-b lane (pen and paper catalogue)

## Built
- Pen catalogue (`Vectura.PEN_CATALOGUE`, 20 product families): Sakura Pigma Micron, Staedtler Pigment Liner 308, uni PIN, Pilot G2 / Juice / Hi-Tec-C, Uni-ball Signo UM-153 (white / gold / silver) and Signo DX, Sakura Gelly Roll Classic (incl. white) / Metallic / Moonlight / Stardust, Uni Posca PC-1MR to PC-5M, Sharpie Extra Fine / Ultra Fine / Fine, Stabilo Point 88, Pentel Sign Pen S520, Pentel Hybrid Dual Metallic, generic foil / metallic markers, graphite pencils 2H-6B (mechanical 0.3-0.9 mm and Staedtler Mars Lumograph).
- Each family names one existing pen model; sizes either reference a model size (nominal and laid width come from the model) or carry their own width flagged `estimated`. Colours reference the model's colours by name unless they bring a hex. Every entry has a source note.
- Colour codes only where confirmed: Micron (Jackson's Art stock list: 49 black, 36 blue, 19 red, 29 green, 12 brown, 22 burgundy, 24 purple, 21 rose, 05 orange, 03 yellow, 32 fresh green, 138 royal blue, 117 sepia) and Staedtler black (-9). No Posca, Gelly Roll, Pilot or other codes are given.
- Pen picker gains a Catalogue tab: search, brand / family / width-band filters, a card per family with size and colour selects, "Add to document" (adds a pen to the document list, deduped, layers untouched) and "Add to My pens" (the pen library).
- Brand papers (`Vectura.PAPER_CATALOGUE`, 10 sheets): Strathmore Bristol Smooth and 400 Drawing, Canson XL Marker, Clairefontaine Pollen, Arches Hot / Cold Press, Bienfang Graphics 360, kraft, black, newsprint. Each maps to a built-in paper type; a "Brands..." button in the Paper panel applies a sheet and saves it to My papers (re-applying reuses the entry).

## Files touched
New: src/config/pen-catalogue.js, src/core/pen-catalogue.js, src/ui/panels/pen-catalogue-panel.js, src/config/paper-catalogue.js, src/ui/panels/paper-catalogue-menu.js, tests/unit/pen-models/pen-catalogue.test.js, tests/integration/pen-catalogue-picker.test.js, tests/integration/paper-catalogue.test.js.
Shared (small, additive, `w2-ink-b` blocks): index.html (5 script tags), src/ui/panels/pen-picker-popover.js (third tab, template, setTab), src/ui/panels/paper-panel.js (one install call), src/ui/skin/components.css (appended block). Updated test: pen-picker-popover tab count 2 -> 3.

## CHANGELOG
- Added a pen catalogue (real products mapped onto pen models) with a Catalogue tab in the pen picker, and brand papers in the Paper panel.

## README
- Pens: Catalogue tab in the pen picker (search, brand / family / width filters, Add to document, Add to My pens). Paper: Brands... menu applies named sheets and saves them to My papers.

## Help guide
- Pen picker > Catalogue: filter by brand, family or width, pick a size and colour, then Add to document (it joins the document pens; assign it to layers as usual) or Add to My pens. Estimated widths are marked. Paper > Brands...: applies a named sheet and saves it to My papers.
- No new shortcuts.

## Known gaps
- Gradient paper (two-stop linear / radial) not built: it needs a new project-paper field with validation and undo, a gradient path in the renderer's sheet fill, a Paper panel control and a "preview only" guarantee in export. Not a small addition.
- No graphite or pencil model: pencils are the Pigma Micron model plus dry, translucent ink overrides per grade (all estimated).
- Hi-Tec-C, Juice and Signo DX borrow the EnerGel / Pilot G2 models (estimated). Colour hexes are our approximations of names.
- Only Micron and Staedtler-black codes are included; other makers' colour numbers need a manufacturer list before they can be added.
- Chisel / brush Posca tips (PC-8K 8 mm, PC-17K 15 mm, PCF-350 brush) are not modelled (width and pressure models).
- Paper brand tweaks (colour, absorbency) are estimates, not measured; no thumbnails of the brand sheets in the menu.
- Filters are not remembered between openings of the picker.

## PRH ideas
- Fuzz the catalogue picker with 100+ families (list virtualization) and with hostile pen-library contents.
- Measure real laid widths for the estimated families (Hi-Tec-C, Juice, pencils) and promote them out of "estimated".
