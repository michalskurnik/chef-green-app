// Guard for the RevenueCat entitlement check in the three access guards.
// The native plugin declares configure() as RETURN_NONE (iOS CAPPluginReturnNone, Android
// RETURN_NONE), so from JS it can return undefined. Chaining .then straight onto it threw
// "rcPurchases.configure(...).then is not a function" BEFORE the page was revealed, leaving
// protein/stem/italy blank for any user whose local unlock cache was empty. configure() must be
// wrapped in Promise.resolve(...) (packages.html uses await, which is equivalent).
// Usage: node test/purchases-configure.test.js [ROOT]   (ROOT defaults to ../www)
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, '..', 'www'));
const bad = [];
['protein', 'stem', 'italy'].forEach((pkg) => {
  const src = fs.readFileSync(path.join(ROOT, pkg, 'access-guard.js'), 'utf8');
  if (/\.configure\(\{[^)]*\}\)\s*\.then/.test(src)) bad.push(pkg + '/access-guard.js chains .then directly on configure()');
  if (!/Promise\.resolve\(\s*rcPurchases\.configure\(/.test(src)) bad.push(pkg + '/access-guard.js does not wrap configure() in Promise.resolve');
});
if (bad.length) { console.error('purchases-configure: ' + bad.length + ' violation(s)'); bad.forEach((b) => console.error('  ' + b)); process.exit(1); }
console.log('purchases-configure: OK (' + ROOT + ')');
