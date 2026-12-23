// Guard for GC-14 and GC-73.
//  GC-14: the rating prompt is requested only from the 4 certificate pages
//  (never at launch / parents page), once per adventure, native only, and a
//  failure never breaks the page.
//  GC-73: the shared certificate text carries the app name and the /g/cert
//  link, without gendered wording.
//
// Usage: node test/rating-prompt.test.js [ROOT]   (ROOT defaults to ../www)
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(process.argv[2] || path.join(__dirname, '..', 'www'));
const violations = [];
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');

// 1. Included exactly on the 4 completion pages, and nowhere else.
const WITH = ['italy', 'protein', 'stem', 'dinner'].map(a => a + '/completion.html');
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { walk(p); continue; }
    if (!/\.html$/.test(e.name)) continue;
    const rel = path.relative(ROOT, p).split(path.sep).join('/');
    const has = /rating-prompt\.js/.test(fs.readFileSync(p, 'utf8'));
    if (WITH.includes(rel) && !has) violations.push(rel + ' does not include rating-prompt.js');
    if (!WITH.includes(rel) && has) violations.push(rel + ' includes rating-prompt.js (only certificate pages may)');
  }
})(ROOT);

// 2. Behaviour, with a fake window / localStorage / plugin.
function run(native, pathname, store) {
  const calls = [];
  const timers = [];
  const win = {
    location: { pathname },
    Capacitor: native ? {
      isNativePlatform: () => true,
      Plugins: { InAppReview: { requestReview: () => { calls.push(1); return Promise.reject(new Error('x')); } } }
    } : { isNativePlatform: () => false, Plugins: {} },
    addEventListener() {}
  };
  const ctx = {
    window: win,
    document: { readyState: 'complete', addEventListener() {} },
    localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } },
    setTimeout: (fn) => timers.push(fn)
  };
  vm.runInNewContext(read('assets', 'rating-prompt.js'), ctx);
  timers.forEach(f => f());
  return { calls, store };
}
let r = run(true, '/italy/completion.html', {});
if (r.calls.length !== 1) violations.push('native first visit should request exactly 1 review, got ' + r.calls.length);
if (r.store.ratingAsked_italy !== '1') violations.push('flag ratingAsked_italy not set');
r = run(true, '/italy/completion.html', { ratingAsked_italy: '1' });
if (r.calls.length !== 0) violations.push('must not ask twice for the same adventure');
r = run(true, '/stem/completion.html', { ratingAsked_italy: '1' });
if (r.calls.length !== 1) violations.push('a different adventure should ask once');
r = run(false, '/italy/completion.html', {});
if (r.calls.length !== 0) violations.push('must not ask outside the native app');

// 3. Share text (GC-73).
const sh = read('assets', 'certificate-share.js');
if (sh.indexOf('https://greenchef.foodgames.co.il/g/cert') === -1) violations.push('share link /g/cert missing');
if (/קיבל תעודת/.test(sh)) violations.push('gendered "קיבל" still in share text');
const w = {};
const m = sh.match(/window\.CERT_SHARE_BRAND = [\s\S]*?window\.certShareText = function[\s\S]*?\n\};/);
if (!m) violations.push('certShareText not found');
else {
  vm.runInNewContext(m[0], { window: w, document: { querySelector: () => null } });
  [w.certShareText('נועה'), w.certShareText('')].forEach(t => {
    if (t.indexOf('השף הירוק') === -1) violations.push('share text lacks app name: ' + t);
    if (t.indexOf('https://greenchef.foodgames.co.il/g/cert') === -1) violations.push('share text lacks link: ' + t);
  });
  if (w.certShareText('נועה').indexOf('נועה') === -1) violations.push('share text lacks the child name');
}

if (violations.length) {
  console.error('rating-prompt: ' + violations.length + ' violation(s)');
  violations.forEach(v => console.error('  ' + v));
  process.exit(1);
}
console.log('rating-prompt: OK (' + ROOT + ')');
