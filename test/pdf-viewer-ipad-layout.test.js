'use strict';
// GC-99: on iPad the page is 430 CSS px wide and stretched to the web view, so the native PDF
// view must be placed in native points: CSS px x window.__stage.ptPerCss (set by the iPad app).
// Phones / browsers (no stage) keep plain CSS px.
// Usage: node test/pdf-viewer-ipad-layout.test.js   (zero dependencies)
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const code = fs.readFileSync(path.join(__dirname, '..', 'www', 'assets', 'pdf-viewer.js'), 'utf8');
let opened = null;
function fakeEl(id) {
  const cls = new Set();
  return {
    id, style: {}, textContent: '', innerHTML: '', src: '',
    classList: { add: (c) => cls.add(c), remove: (c) => cls.delete(c), contains: (c) => cls.has(c) },
    setAttribute() {}, removeAttribute() {}, appendChild() {}, addEventListener() {},
    getBoundingClientRect: () => ({ bottom: 60 }),
    querySelector() { return fakeEl('q'); },
  };
}
const document = { documentElement: fakeEl('html'), head: fakeEl('head'), body: fakeEl('body'), createElement: () => fakeEl('c'), addEventListener() {} };
const sandbox = {
  document, console, setTimeout, clearTimeout, Promise,
  window: { Capacitor: { isNativePlatform: () => true, Plugins: {
    PdfViewer: { addListener() {}, open(o) { opened = o; return Promise.resolve(); }, close() { return Promise.resolve(); } },
  } }, innerHeight: 800 },
  fetch: () => Promise.resolve({ blob: () => Promise.resolve({}) }),
  FileReader: function () { this.readAsDataURL = () => { this.result = 'data:application/pdf;base64,AAAA'; this.onload(); }; },
};
sandbox.window.window = sandbox.window;
vm.createContext(sandbox);
vm.runInContext(code, sandbox);
const W = sandbox.window;
const hdr = { getBoundingClientRect: () => ({ bottom: 59.4 }) };
const tick = () => new Promise((r) => setTimeout(r, 5));

(async () => {
  // phone / browser: no stage -> CSS px as before
  assert.deepStrictEqual({ ...W.__pvNativeLayout(hdr) }, { x: 0, y: 60, width: 0, height: 740 });
  // stage present but scale not set yet -> safe fallback 1
  W.__stage = {};
  assert.deepStrictEqual({ ...W.__pvNativeLayout(hdr) }, { x: 0, y: 60, width: 0, height: 740 });
  // iPad Pro 13 portrait: web view 1032 pt / 430 CSS px = 2.4
  W.__stage.ptPerCss = 1032 / 430;
  assert.deepStrictEqual({ ...W.__pvNativeLayout(hdr) }, { x: 0, y: 144, width: 0, height: 1776 });
  // the real open() passes the scaled layout to the plugin
  W.openPdfViewer('/assets/x.pdf', 'x.pdf');
  for (let i = 0; i < 50 && !opened; i++) await tick();
  assert.ok(opened, 'PdfViewer.open was called');
  assert.deepStrictEqual({ ...opened.layout }, { x: 0, y: 144, width: 0, height: 1776 });
  console.log('pdf-viewer-ipad-layout OK: ' + JSON.stringify(opened.layout));
})().catch((e) => { console.error('FAIL pdf-viewer-ipad-layout: ' + e.message); process.exit(1); });
