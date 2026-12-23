#!/usr/bin/env node
'use strict';
/**
 * GC-50 items 8 and 14 (GC-75 app size).
 *
 * www/ is both the marketing website (deployed) and the source of the app's
 * web assets, so these files must stay in www/ but must not be packed into
 * the iOS / Android apps:
 *   - free/                  marketing-site pages, no way in from the app
 *   - dev-unlock.html of italy, protein, stem  (preview-only helper, does nothing in the app)
 *   - italy/debug-assets.html  debug page
 *
 * Runs after every `cap sync` / `cap copy` (npm scripts
 * "capacitor:sync:after" and "capacitor:copy:after") and removes them from
 * the native copies only.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const NATIVE_PUBLIC = [
  path.join(ROOT, 'ios', 'App', 'App', 'public'),
  path.join(ROOT, 'android', 'app', 'src', 'main', 'assets', 'public'),
];
const REMOVE = [
  'free',
  'italy/dev-unlock.html',
  'protein/dev-unlock.html',
  'stem/dev-unlock.html',
  'italy/debug-assets.html',
];

let removed = 0;
for (const base of NATIVE_PUBLIC) {
  if (!fs.existsSync(base)) continue;
  for (const rel of REMOVE) {
    const target = path.join(base, rel);
    if (!target.startsWith(base + path.sep)) continue; // never leave the native folder
    if (fs.existsSync(target)) {
      fs.rmSync(target, { recursive: true, force: true });
      removed++;
    }
  }
}
if (removed) console.log('prune-native-assets: removed ' + removed + ' marketing/debug item(s) from the native copies');
