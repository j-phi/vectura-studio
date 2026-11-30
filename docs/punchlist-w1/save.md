# w1 save lane: Save writes over the opened file, Save As

## Built
- Open keeps a File System Access handle: File > Open / Cmd+O (`showOpenFilePicker`) with one .vectura file sets `app.documentHandle`; so does reopening a Recent that has a stored handle. Batch opens (plates), drag-drop, the legacy input, Start Page plates/recents without a handle, New Canvas, presets/examples and Recover give no handle (`loadVecturaPayload` and New Canvas null it).
- Save (Cmd/Ctrl+S): with a handle, serializes first, asks `readwrite` permission (`queryPermission`/`requestPermission`), then `Recovery.writeToHandle` (abort on failure). Refused permission falls back to Save As. Failure: persistent error with Retry, document stays dirty, file untouched. No handle: behaves like Save As.
- Save As… (Shift+Cmd/Ctrl+S, new File menu item under Save Project): `showSaveFilePicker` (suggested name = document name, `.vectura`), the chosen handle and file name become the document's. Cancel (AbortError) is silent.
- After a save: clean (clears the autosave snapshot), toast, Recents record (with the handle).
- No API (Safari/Firefox): Save and Save As download as before; Save As is hidden (feature-detected once at boot in `bindFileIoListeners` via `refreshSaveAsAvailability`, no UA sniffing), the command palette omits it (it skips hidden items), and Shift+Cmd/Ctrl+S does Save.
- Never overwrites a file the user did not open or choose this session: handles only come from the pickers or a Recent the user reopened.
- Automation rule: under `navigator.webdriver` the File System Access save path is off unless the URL has `?fsa=on` (a native picker would hang specs); inject a fake picker with `page.addInitScript`.
- Shift+Cmd/Ctrl+S was unbound (grepped `src/ui/shortcuts.js`, the menus and help); no conflict.

## Files touched
`index.html` (Save As menu item), `src/ui/ui-file-io.js` (save/open handle logic, `vecturaFileName`, `refreshSaveAsAvailability`), `src/ui/shortcuts.js`, `src/app/app.js` (New Canvas clears the handle), `tests/integration/save/save-in-place.test.js`.

## CHANGELOG lines
- Save now writes over the file you opened (Chrome and Edge); a new Save As… (Shift+Cmd/Ctrl+S) saves a copy under a new name and continues with it. Save As is hidden where the browser cannot save in place; Save downloads there.

## README lines
- Save / Save As: in Chrome and Edge, Save writes in place to the opened file (asks permission once) and Save As picks a new file; other browsers download the project.

## Help shortcut list
- Save Project: Cmd/Ctrl+S (writes over the opened file in Chrome/Edge; downloads elsewhere).
- Save As…: Shift+Cmd/Ctrl+S (Chrome/Edge only; in other browsers the chord does Save).

## Known gaps
- Recents reopened from a stored handle become the in-place Save target (permission is asked at the first Save).
- A save through a handle does not re-read the file to verify bytes.
