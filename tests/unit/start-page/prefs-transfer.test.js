/*
 * Unit tests for src/core/start-page/prefs-transfer.js —
 * window.Vectura.StartPagePrefsTransfer (Start Page settings export / import).
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { describe, it, expect, beforeAll } from 'vitest';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

const load = ({ withConfig = true } = {}) => {
  const ctx = vm.createContext({ window: {}, TextEncoder });
  ctx.window.window = ctx.window;
  const run = (file) => vm.runInContext(fs.readFileSync(path.join(ROOT, file), 'utf8'), ctx, { filename: file });
  if (withConfig) run('src/config/start-page.js');
  ctx.window.Vectura = ctx.window.Vectura || {};
  ctx.window.Vectura.APP_VERSION = '9.9.9';
  run('src/core/start-page/prefs-transfer.js');
  return ctx.window.Vectura;
};

const wrap = (startPage, extra = {}) => JSON.stringify({ format: 'vectura-start-page', version: 1, startPage, ...extra });

describe('StartPagePrefsTransfer', () => {
  let V; let T; let SP;
  beforeAll(() => { V = load(); T = V.StartPagePrefsTransfer; SP = V.START_PAGE; });

  it('exposes the contract and is frozen', () => {
    expect(Object.isFrozen(T)).toBe(true);
    expect(T.FORMAT).toBe('vectura-start-page');
    expect(T.VERSION).toBe(1);
    expect(T.MAX_BYTES).toBe(256 * 1024);
  });

  it('round trips: parse(serialize(p)) equals sanitize(p)', () => {
    const p = { coverStyle: 'band', coverScale: 70, name: 'Ada', seed: 'ABC123', visiblePlates: 'all', hover: 'lift' };
    const r = T.parse(T.serialize(p));
    expect(r.ok).toBe(true);
    expect(r.prefs).toEqual(SP.sanitize(p));
    expect(r.notes).toEqual([]);
  });

  it('writes the envelope with app version and timestamp', () => {
    const now = new Date('2026-03-04T05:06:07.000Z');
    const doc = JSON.parse(T.serialize({}, { now }));
    expect(doc.format).toBe('vectura-start-page');
    expect(doc.version).toBe(1);
    expect(doc.app).toBe('9.9.9');
    expect(doc.exportedAt).toBe('2026-03-04T05:06:07.000Z');
    expect(JSON.parse(T.serialize({}, { appVersion: '1.2.3' })).app).toBe('1.2.3');
    expect(T.serialize({})).toContain('\n  "format"');
  });

  it('compact output omits defaults but keeps showOnLaunch and motionStill', () => {
    const doc = JSON.parse(T.serialize({ coverStyle: 'word' }));
    expect(Object.keys(doc.startPage).sort()).toEqual(['coverStyle', 'motionStill', 'showOnLaunch']);
    expect(doc.startPage.showOnLaunch).toBe(true);
    expect(doc.startPage.motionStill).toBe(false);
  });

  it('names the file with the local date', () => {
    expect(T.filename(new Date(2026, 0, 5, 12))).toBe('vectura-start-page-2026-01-05.json');
    expect(T.filename()).toMatch(/^vectura-start-page-\d{4}-\d{2}-\d{2}\.json$/);
  });

  it('rejects bad input with the exact messages', () => {
    const err = (t) => T.parse(t);
    expect(err(42)).toEqual({ ok: false, error: 'This file is too large to be Start Page settings.' });
    expect(err('x'.repeat(T.MAX_BYTES + 1)).error).toBe('This file is too large to be Start Page settings.');
    expect(err('{nope').error).toBe('This file is not valid JSON.');
    expect(err('[]').error).toBe('This is not a Vectura Start Page settings file.');
    expect(err('null').error).toBe('This is not a Vectura Start Page settings file.');
    expect(err(JSON.stringify({ format: 'other', version: 1, startPage: {} })).error).toBe('This is not a Vectura Start Page settings file.');
    for (const v of [0, -1, 1.5, '1', undefined]) {
      expect(err(JSON.stringify({ format: 'vectura-start-page', version: v, startPage: {} })).error).toBe('This is not a Vectura Start Page settings file.');
    }
    expect(err(wrap({}, { version: 2 })).error).toBe('This file was made by a newer version of Vectura Studio. Update the app to import it.');
    for (const s of [undefined, null, [], 'x', 3]) {
      expect(err(JSON.stringify({ format: 'vectura-start-page', version: 1, startPage: s })).error).toBe('This file holds no Start Page settings.');
    }
  });

  it('notes unknown keys once', () => {
    const r = T.parse(wrap({ coverStyle: 'band', zzz: 1, yyy: 2 }));
    expect(r.ok).toBe(true);
    expect(r.notes).toEqual(['Some settings in this file are not used by this version and were skipped.']);
  });

  it('notes out-of-range values once and resets them', () => {
    const r = T.parse(wrap({ coverScale: 999, coverStyle: 'bogus' }));
    expect(r.ok).toBe(true);
    expect(r.prefs.coverStyle).toBe(SP.DEFAULTS.coverStyle);
    expect(r.prefs.coverScale).toBe(100);
    expect(r.notes).toEqual(['Some values were out of range and were reset.']);
  });

  it('does not pollute Object.prototype', () => {
    const r = T.parse('{"format":"vectura-start-page","version":1,"startPage":{"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}},"coverStyle":"band"}}');
    expect(r.ok).toBe(true);
    expect({}.polluted).toBeUndefined();
    expect(r.prefs.polluted).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(r.prefs, 'polluted')).toBe(false);
    expect(Object.getPrototypeOf(r.prefs)).not.toBeNull();
    expect(Object.keys(Object.getPrototypeOf(r.prefs))).toEqual([]);
    expect(r.prefs.coverStyle).toBe('band');
  });

  it('fails cleanly when START_PAGE is missing at call time', () => {
    const T2 = load({ withConfig: false }).StartPagePrefsTransfer;
    expect(T2.parse(wrap({}))).toEqual({ ok: false, error: 'Start Page settings are not available.' });
  });
  it('accepts a time in ms as well as a Date (the UI passes either)', () => {
    const ms = new Date(2026, 0, 5, 12).getTime();
    expect(T.filename(ms)).toBe('vectura-start-page-2026-01-05.json');
    expect(JSON.parse(T.serialize({}, { now: ms })).exportedAt).toBe(new Date(ms).toISOString());
  });

  it('imports a file saved with a UTF-8 BOM', () => {
    const r = T.parse('\uFEFF' + T.serialize({ coverStyle: 'band' }));
    expect(r.ok).toBe(true);
    expect(r.prefs.coverStyle).toBe('band');
  });
});
