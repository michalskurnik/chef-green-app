// Guard for GC-50 item 3: the app collects a child's name and photo, so each
// parents page must link to the privacy policy and the terms of use (the
// files exist in www; before 1.2.1 no page linked to them).
//
// Usage: node test/parents-legal-links.test.js [ROOT]   (ROOT defaults to ../www)
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(process.argv[2] || path.join(__dirname, '..', 'www'));
const violations = [];
['italy', 'protein', 'stem', 'dinner'].forEach(function (p) {
  const rel = p + '/parents.html';
  const text = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  ['privacy.html', 'terms.html'].forEach(function (target) {
    if (text.indexOf('href="../' + target + '"') === -1) violations.push(rel + ' does not link to ../' + target);
    if (!fs.existsSync(path.join(ROOT, target))) violations.push(target + ' is missing from www');
  });
});
if (violations.length) {
  console.error('parents-legal-links: ' + violations.length + ' violation(s)');
  violations.forEach(function (v) { console.error('  ' + v); });
  process.exit(1);
}
console.log('parents-legal-links: OK (' + ROOT + ')');
