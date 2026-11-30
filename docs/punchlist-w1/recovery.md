# w1 recovery lane: autosave recovery, atomic save, safe export

## Built
- `src/app/recovery.js` (`Vectura.Recovery`): IndexedDB autosave (`vectura-recovery` / `snapshots`, one record per document id), coalesced to one write per 8 s, immediate flush on `visibilitychange: hidden` and `pagehide`, never written while clean, deleted on save / New Canvas / Open / Discard. Cap 32 MB: over it the snapshot is skipped (console note + `onSkip`) and the stale one is dropped. Memory fallback without IndexedDB. A tab owns its snapshot through a Web Lock, so a second tab never offers a live tab's work.
- `src/ui/recovery-offer.js`: non-modal banner "Recover unsaved changes to "Name" from 4 minutes ago?" with Recover / Discard. Sits over the Start Page; ignoring it keeps the snapshot. Recover loads the snapshot as unsaved and hides the Start Page, so Resume and Recover are never both a decision at once. Recovering over a dirty canvas asks first.
- Save: `UI.buildVecturaPayload()` extracted from `saveVecturaFile`; Save serializes to a complete string before building the Blob. Any failure shows a persistent danger toast with Retry ("Your file was not changed").
- `Recovery.writeToHandle(handle, serializeFn)`: atomic File System Access write (serialize first, abort the writable on failure). Not wired to Save, see gaps.
- `Recovery.nextFreeName('a.svg', taken)` -> `a (2).svg`, `Recovery.folderName(project)`: batch-export helpers.
- Automation rule: under `navigator.webdriver` recovery is off unless the URL has `?recovery=on` (same idea as `?startPage=launch`), so existing specs that reload never meet the banner.

## Files touched
New: `src/app/recovery.js`, `src/ui/recovery-offer.js`, tests `tests/unit/recovery/recovery.test.js`, `tests/integration/recovery/recovery-flow.test.js`.
Shared (small, additive): `index.html` (2 script tags before `app.js`), `src/app/app.js` (`markDocumentClean` hook, new `markDocumentDirty`, `pushHistory` notify, attach after `recents.bindMenu()`), `src/main.js` (one offer call), `src/ui/ui-file-io.js` (extract `buildVecturaPayload`, failure path), `src/ui/skin/components.css` (w1-recovery block).

## CHANGELOG lines
- Added autosave recovery: unsaved changes are snapshotted to the browser while you work, and Vectura offers to recover them after a crash or accidental close.
- Save now serializes the whole document before writing and, when it fails, shows a persistent error with Retry and leaves the existing file untouched.

## README lines
- Autosave recovery: while a document has unsaved changes, a snapshot is kept in IndexedDB (at most every 8 s, up to 32 MB). On the next launch you can Recover or Discard it.

## Help guide
"Recover unsaved changes: if Vectura closes before you save, a banner at the top offers to bring back your last autosaved work. Recover opens it as an unsaved document, so save it to keep it. Discard deletes it. Snapshots over 32 MB are not kept." No shortcuts.

## Known gaps
- Save is still an anchor download (no File System Access Save / Save As exists in the app), so `writeToHandle` is tested but unused; wiring Save to overwrite an opened file is a product decision.
- No multi-file export exists, so only the naming helpers shipped.
- Dirty detection comes from `pushHistory`; an undo back to clean is only noticed at the next flush (it then deletes the snapshot).
- Autosave serializes the whole document every 8 s while dirty; heavy documents may want a worker or a longer interval (PRH idea).

## PRH ideas
- Keep 2 generations per document; show a recovery list (several snapshots) in File menu.
- Encrypt nothing, but let a privacy setting disable autosave.
