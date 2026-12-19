// GC-73: the text that is shared with the certificate image carries the child's name, the app name and the short link.
// The iOS share sheet only shows the file, and the simulator cannot show the text (Reminders refuses images without an
// upgraded account), so the text itself is checked here by running the real function.
// Usage: node test/certificate-share-text.test.js [ROOT]   (ROOT defaults to ../www)
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, '..', 'www'));
const src = fs.readFileSync(path.join(ROOT, 'assets', 'certificate-share.js'), 'utf8');
const noop = function () {};
const win = { addEventListener: noop, innerWidth: 400, devicePixelRatio: 1 };
const doc = { querySelectorAll: () => [], querySelector: () => null, getElementById: () => null, fonts: null, addEventListener: noop, body: {} };
const ctx = vm.createContext({ window: win, document: doc, console, setTimeout: noop, addEventListener: noop, navigator: {}, localStorage: { getItem: () => null } });
ctx.window.window = ctx.window;
try { vm.runInContext(src, ctx); } catch (e) { if (process.env.DEBUG_TEST) console.error(e); }
const bad = [];
const fn = ctx.window.certShareText || ctx.certShareText;
if (typeof fn !== 'function') bad.push('certShareText is not defined by certificate-share.js');
else {
  const named = fn('נועה');
  if (named.indexOf('נועה') === -1) bad.push('text lacks the child name: ' + named);
  if (named.indexOf('השף הירוק') === -1) bad.push('text lacks the app name: ' + named);
  if (named.indexOf('https://greenchef.foodgames.co.il/g/cert') === -1) bad.push('text lacks the short link: ' + named);
  const anon = fn('');
  if (/undefined|null|ל!/.test(anon)) bad.push('text without a name is malformed: ' + anon);
}
if (bad.length) { console.error('certificate-share-text: ' + bad.length + ' violation(s)'); bad.forEach((b) => console.error('  ' + b)); process.exit(1); }
console.log('certificate-share-text: OK (' + ROOT + ')');
