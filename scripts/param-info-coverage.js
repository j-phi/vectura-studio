#!/usr/bin/env node
/*
 * Parameter-info coverage.
 *
 *   npm run param-info:coverage                  # table for every algorithm
 *   npm run param-info:coverage -- --algo conformal
 *   npm run param-info:coverage -- --json
 *
 * Loads the app runtime (jsdom), enumerates every user-facing parameter, resolves its
 * info key with Vectura.UI.resolveInfoKey (def.infoKey, else '<type>.<id|key>'), and checks
 * the merged copy table (src/config/param-info/*.js). A param is COVERED when its entry has
 * a non-empty title and description AND a boolean `illustrate`. It is ILLUSTRATED when
 * illustrate === true. Entries are grouped by the param-info file that owns the key prefix
 * (global.*, common.*, view3d.* live in common.js; every other prefix is its own file).
 *
 * Param sources:
 *   1. CONTROL_DEFS[type]            (src/ui/controls-registry.js, including late-appended defs)
 *   2. Noise Rack defs               (Vectura._UINoiseDefs.*_NOISE_DEFS, IMAGE_EFFECT_DEFS,
 *                                     COMMON_CONTROLS; derived key 'noise.<key>' unless explicit)
 *   3. falloffBlock defs (wavetable) and the Text panel SCRUBS registry (scraped).
 *   4. Inline defs and literal data-info keys scraped from the panel sources
 *      (algo-config-panel.js, noise-rack-panel.js, ui-petal-designer.js): the harmonograph
 *      pendulum list, the petalis shading list and the like, which are built inside
 *      render functions and are not reachable at runtime.
 *
 * EXCLUDED (not parameters): def.type in EXCLUDED_TYPES below, defs flagged uiHidden, defs
 * with no id/key, and the 'expanded' pseudo-type. The list is exported for the test.
 */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const PARAM_INFO_DIR = path.join(ROOT, 'src', 'config', 'param-info');

// Structural widgets, section headers, buttons, import buttons, pickers and list hosts.
const EXCLUDED_TYPES = [
  'section', 'sectionHint', 'collapsibleGroup', 'collapsibleGroupEnd',          // layout
  'noiseList', 'noisePreview', 'pendulumList', 'harmonographPlotter',            // list/stack hosts
  'petalModifierList', 'modifierList', 'falloffBlock', 'petalProfileGallery',
  'petalDesigner', 'petalDesignerInline',
  'svgImportButton', 'actionButton', 'button',                                   // buttons / imports
  'patternSelect', 'patternDesignerInline', 'patternSubPens',                    // pattern pickers
  'imageTraceRegionMap', 'imageTraceStack', 'codeSketch',                        // bespoke widgets
];

const SOURCE_FILES = [
  'src/ui/panels/algo-config-panel.js',
  'src/ui/panels/noise-rack-panel.js',
  'src/ui/ui-petal-designer.js',
  'src/ui/modals/info-modals.js',   // static global.* buttons (attachStaticInfoButtons)
];

const FULL_STACK = { includeRenderer: true, includeUi: true, includeApp: true, includeMain: false, useIndexHtml: true };

// Key prefix -> param-info file (everything else maps to a file of the same name).
const FILE_OF_PREFIX = { global: 'common', common: 'common', view3d: 'common' };

const isParamDef = (def) => def && typeof def === 'object'
  && !EXCLUDED_TYPES.includes(def.type) && !def.uiHidden && (def.id || def.key);

const listGroups = () => fs.readdirSync(PARAM_INFO_DIR).filter((f) => f.endsWith('.js')).map((f) => f.replace(/\.js$/, ''));

/** Collect Map<key, {key, group, sources:Set}> from a loaded Vectura window. */
const enumerateParams = (window) => {
  const V = window.Vectura;
  const resolve = V.UI.resolveInfoKey;
  const params = new Map();
  const add = (key, source) => {
    if (!key) return;
    const prefix = key.split('.')[0];
    const group = FILE_OF_PREFIX[prefix] || prefix;
    if (!params.has(key)) params.set(key, { key, group, sources: new Set() });
    params.get(key).sources.add(source);
  };
  Object.entries(V.UI.CONTROL_DEFS || {}).forEach(([type, defs]) => {
    if (type === 'expanded' || !Array.isArray(defs)) return;
    defs.forEach((def) => { if (isParamDef(def)) add(resolve(type, def), `controls:${type}`); });
  });
  Object.entries(V._UINoiseDefs || {}).forEach(([name, defs]) => {
    if (!Array.isArray(defs)) return;
    const owner = name === 'COMMON_CONTROLS' ? 'common' : 'noise';
    defs.forEach((def) => { if (isParamDef(def)) add(resolve(owner, def), `noise:${name}`); });
  });
  // Falloff blocks: one control def stands for four params (mode, Amount, Threshold, Feather) whose
  // saved keys come from FalloffBlock.legacy.KEYS (the block's own buttons use '<type>.<key>').
  const legacyKeys = V.UI.FalloffBlock && V.UI.FalloffBlock.legacy && V.UI.FalloffBlock.legacy.KEYS;
  Object.entries(V.UI.CONTROL_DEFS || {}).forEach(([type, defs]) => {
    if (type === 'expanded' || !Array.isArray(defs) || !legacyKeys) return;
    defs.forEach((def) => {
      const k = def && def.type === 'falloffBlock' ? legacyKeys[def.kind === 'vertical' ? 'vertical' : 'edges'] : null;
      if (k) [k.side, k.amount, k.threshold, k.feather].forEach((id) => add(resolve(type, { id }), `falloffBlock:${type}`));
    });
  });
  // Text panel scrub fields (SCRUBS registry in ui-text-panel.js): 'text.<param>', else the shared 'common.<param>'.
  {
    const src = fs.readFileSync(path.join(ROOT, 'src/ui/ui-text-panel.js'), 'utf8');
    const block = (src.match(/const SCRUBS = \{([\s\S]*?)\n  \};/) || [])[1] || '';
    const info = V.UI.Modals.InfoModals.INFO;
    for (const m of block.matchAll(/param: '([A-Za-z0-9_]+)'/g)) {
      const own = `text.${m[1]}`;
      add(!info[own] && info[`common.${m[1]}`] ? `common.${m[1]}` : own, 'text-panel:scrubs');
    }
  }
  SOURCE_FILES.forEach((rel) => {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    for (const m of src.matchAll(/infoKey:\s*'([A-Za-z0-9_]+\.[A-Za-z0-9_]+)'/g)) add(m[1], `source:${rel}`);
    for (const m of src.matchAll(/data-info="([A-Za-z0-9_]+\.[A-Za-z0-9_]+)"/g)) add(m[1], `source:${rel}`);
  });
  return params;
};

const entryState = (entry) => {
  if (!entry) return { exists: false, covered: false, illustrated: false };
  const covered = typeof entry.title === 'string' && entry.title.trim() !== ''
    && typeof entry.description === 'string' && entry.description.trim() !== ''
    && typeof entry.illustrate === 'boolean';
  return { exists: true, covered, illustrated: covered && entry.illustrate === true };
};

const computeCoverage = (window) => {
  const info = window.Vectura.UI.Modals.InfoModals.INFO;
  const params = enumerateParams(window);
  const groups = {};
  listGroups().forEach((g) => { groups[g] = { total: 0, covered: 0, illustrated: 0, missing: [] }; });
  params.forEach((p) => {
    const g = (groups[p.group] = groups[p.group] || { total: 0, covered: 0, illustrated: 0, missing: [] });
    const st = entryState(info[p.key]);
    g.total += 1;
    if (st.covered) g.covered += 1; else g.missing.push(p.key);
    if (st.illustrated) g.illustrated += 1;
  });
  Object.values(groups).forEach((g) => g.missing.sort());
  const sum = (k) => Object.values(groups).reduce((n, g) => n + g[k], 0);
  return { total: sum('total'), covered: sum('covered'), illustrated: sum('illustrated'), groups, params };
};

const loadWindow = async () => {
  const { loadVecturaRuntime } = require('../tests/helpers/load-vectura-runtime');
  const runtime = await loadVecturaRuntime(FULL_STACK);
  return runtime;
};

const main = async () => {
  const argv = process.argv.slice(2);
  const json = argv.includes('--json');
  const algoIdx = argv.indexOf('--algo');
  const algo = algoIdx >= 0 ? argv[algoIdx + 1] : null;
  const runtime = await loadWindow();
  const log = console.log;
  try {
    const cov = computeCoverage(runtime.window);
    const names = Object.keys(cov.groups).sort().filter((n) => !algo || n === algo);
    if (algo && !names.length) { console.error(`Unknown algorithm "${algo}". Known: ${Object.keys(cov.groups).sort().join(', ')}`); process.exitCode = 2; return; }
    if (json) {
      const out = { total: cov.total, covered: cov.covered, illustrated: cov.illustrated, groups: {} };
      names.forEach((n) => { out.groups[n] = cov.groups[n]; });
      log(JSON.stringify(out, null, 2));
      return;
    }
    const pad = (s, n) => String(s).padEnd(n);
    log(`${pad('algorithm', 20)} ${pad('total', 6)} ${pad('covered', 8)} illustrated`);
    names.forEach((n) => {
      const g = cov.groups[n];
      log(`${pad(n, 20)} ${pad(g.total, 6)} ${pad(g.covered, 8)} ${g.illustrated}`);
    });
    log(`${pad('ALL', 20)} ${pad(cov.total, 6)} ${pad(cov.covered, 8)} ${cov.illustrated}`);
    if (algo) {
      const g = cov.groups[algo];
      log(`\nMissing (${g.missing.length}):`);
      g.missing.forEach((k) => log(`  ${k}`));
    }
  } finally {
    runtime.cleanup?.();
  }
};

if (require.main === module) {
  main().then(() => process.exit(process.exitCode || 0)).catch((err) => { console.error(err); process.exit(1); });
}

module.exports = { FILE_OF_PREFIX, EXCLUDED_TYPES, SOURCE_FILES, FULL_STACK, enumerateParams, computeCoverage, entryState, isParamDef };
