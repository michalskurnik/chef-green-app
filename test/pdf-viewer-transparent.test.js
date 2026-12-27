'use strict';
// GC-80: on Android the WebView must be made transparent BEFORE the native PDF opens
// (the PDF is drawn behind the WebView) and opaque again when the viewer closes;
// the Back key hook (__pvBack) closes an open viewer and reports it.
// Usage: node test/pdf-viewer-transparent.test.js   (zero dependencies)
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const code = fs.readFileSync(path.join(__dirname, '..', 'www', 'assets', 'pdf-viewer.js'), 'utf8');
const events = [];
const els = {};
function fakeEl(id) {
  const cls = new Set();
  return {
    id, style: {}, textContent: '', innerHTML: '', src: '',
    classList: { add: (c) => cls.add(c), remove: (c) => cls.delete(c), contains: (c) => cls.has(c) },
    setAttribute() {}, removeAttribute() {}, appendChild() {}, addEventListener(t, f) { (this.l = this.l || {})[t] = f; },
    getBoundingClientRect: () => ({ bottom: 60 }),
    querySelector(sel) { return (els[sel] = els[sel] || fakeEl(sel)); },
  };
}
const document = { documentElement: fakeEl('html'), head: fakeEl('head'), body: fakeEl('body'), createElement: () => fakeEl('c'), addEventListener() {} };
const sandbox = {
  document, console, setTimeout, clearTimeout, Promise,
  window: { Capacitor: { isNativePlatform: () => true, Plugins: {
    PdfViewer: { addListener() {}, open() { events.push('pdf-open'); return Promise.resolve(); }, close() { events.push('pdf-close'); return Promise.resolve(); } },
    ChefShare: { setWebViewTransparent: (o) => { events.push('transparent-' + o.on); return Promise.resolve(); } },
  } }, innerHeight: 800 },
  fetch: () => Promise.resolve({ blob: () => Promise.resolve({}) }),
  FileReader: function () { this.readAsDataURL = () => { this.result = 'data:application/pdf;base64,AAAA'; this.onload(); }; },
};
sandbox.window.window = sandbox.window;
vm.createContext(sandbox);
vm.runInContext(code, sandbox);
const tick = () => new Promise((r) => setTimeout(r, 5));

(async () => {
  assert.strictEqual(sandbox.window.__pvBack(), false, 'Back with nothing open must not be consumed');
  sandbox.window.openPdfViewer('/assets/x.pdf', 'x.pdf');
  for (let i = 0; i < 50 && !events.includes('pdf-open'); i++) await tick();
  assert.ok(events.indexOf('transparent-true') >= 0 && events.indexOf('transparent-true') < events.indexOf('pdf-open'),
    'transparent-true must come before pdf-open: ' + events.join(' > '));
  assert.strictEqual(sandbox.window.__pvBack(), true, 'Back with the viewer open is consumed');
  for (let i = 0; i < 50 && !events.includes('transparent-false'); i++) await tick();
  assert.ok(events.indexOf('transparent-false') > events.indexOf('pdf-close'), 'opaque again after the native close: ' + events.join(' > '));
  assert.strictEqual(sandbox.window.__pvBack(), false, 'second Back is not consumed');
  console.log('pdf-viewer-transparent OK: ' + events.join(' > '));
})().catch((e) => { console.error('FAIL pdf-viewer-transparent: ' + e.message); process.exit(1); });
