'use strict';
// Booklet viewer "save / print / share" button (assets/pdf-viewer.js):
//  - Android app: the WebView has no navigator.share and ignores <a download>, so the
//    file must go to the native ChefShare.shareFile (system share sheet) with its name and type.
//  - iOS app / browsers: unchanged, navigator.share with the file; ChefShare.shareFile is not used.
// Usage: node test/pdf-viewer-share.test.js   (zero dependencies)
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const code = fs.readFileSync(path.join(__dirname, '..', 'www', 'assets', 'pdf-viewer.js'), 'utf8');

function run(platform) {
  const calls = [];
  const els = {};
  function fakeEl(id) {
    const cls = new Set();
    return {
      id, style: {}, textContent: '', innerHTML: '', src: '',
      classList: { add: (c) => cls.add(c), remove: (c) => cls.delete(c), contains: (c) => cls.has(c) },
      setAttribute() {}, removeAttribute() {}, appendChild() {}, removeChild() {}, click() { calls.push('a-click'); },
      addEventListener(t, f) { (this.l = this.l || {})[t] = f; },
      getBoundingClientRect: () => ({ bottom: 60 }),
      querySelector(sel) { return (els[sel] = els[sel] || fakeEl(sel)); },
    };
  }
  const document = { documentElement: fakeEl('html'), head: fakeEl('head'), body: fakeEl('body'), createElement: () => fakeEl('c'), addEventListener() {} };
  const sandbox = {
    document, console, setTimeout, clearTimeout, Promise,
    window: { Capacitor: { isNativePlatform: () => true, getPlatform: () => platform, Plugins: {
      PdfViewer: { addListener() {}, open() { return Promise.resolve(); }, close() { return Promise.resolve(); } },
      ChefShare: {
        setWebViewTransparent: () => Promise.resolve(),
        shareFile: (o) => { calls.push({ shareFile: o }); return Promise.resolve(); },
      },
    } }, innerHeight: 800 },
    navigator: {
      canShare: () => true,
      share: (o) => { calls.push({ navShare: o.title }); return Promise.resolve(); },
    },
    File: function (parts, name, opts) { this.name = name; this.type = opts.type; },
    URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} },
    fetch: () => Promise.resolve({ blob: () => Promise.resolve({}) }),
    FileReader: function () { this.readAsDataURL = () => { this.result = 'data:application/pdf;base64,QUJD'; this.onload(); }; },
  };
  sandbox.window.window = sandbox.window;
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  return { sandbox, calls, els };
}

const tick = () => new Promise((r) => setTimeout(r, 5));

(async () => {
  // Android
  {
    const { sandbox, calls, els } = run('android');
    sandbox.window.openPdfViewer('/assets/recipe-book/recepie_book_free.pdf', 'recepie_book_free.pdf');
    await tick();
    els['#pv-share'].l.click();
    for (let i = 0; i < 50 && !calls.length; i++) await tick();
    const sf = calls.find((c) => c.shareFile);
    assert.ok(sf, 'Android must call ChefShare.shareFile: ' + JSON.stringify(calls));
    assert.strictEqual(sf.shareFile.base64, 'QUJD', 'base64 without the data: prefix');
    assert.strictEqual(sf.shareFile.fileName, 'recepie_book_free.pdf');
    assert.strictEqual(sf.shareFile.mimeType, 'application/pdf');
    assert.strictEqual(sf.shareFile.title, 'recepie_book_free');
    assert.ok(!calls.some((c) => c.navShare || c === 'a-click'), 'Android must not use navigator.share or <a download>');
  }
  // iOS: unchanged path
  {
    const { sandbox, calls, els } = run('ios');
    sandbox.window.openPdfViewer('/assets/x.pdf', 'x.pdf');
    await tick();
    els['#pv-share'].l.click();
    for (let i = 0; i < 50 && !calls.length; i++) await tick();
    assert.ok(calls.some((c) => c.navShare === 'x'), 'iOS keeps navigator.share: ' + JSON.stringify(calls));
    assert.ok(!calls.some((c) => c.shareFile), 'iOS must not call ChefShare.shareFile');
  }
  console.log('pdf-viewer-share OK (android -> ChefShare.shareFile, ios -> navigator.share)');
})().catch((e) => { console.error('FAIL pdf-viewer-share: ' + e.message); process.exit(1); });
