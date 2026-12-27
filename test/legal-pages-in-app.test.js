// GC-50 (Michal, 22.12.26, iPhone): in the privacy policy the back button sat
// under the iPhone status bar and could not be tapped. The legal pages opened
// from the parents pages must clear the status bar, and inside the app their
// header links must go back instead of to the website home page.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const www = path.join(__dirname, '..', 'www');

['privacy.html', 'terms.html', 'cookies.html'].forEach(function (page) {
  test(page + ' header clears the status bar and goes back inside the app', () => {
    const html = fs.readFileSync(path.join(www, page), 'utf8');
    assert.match(html, /<meta name="viewport"[^>]*viewport-fit=cover/);
    const nav = html.slice(html.indexOf('  nav {'), html.indexOf('}', html.indexOf('  nav {')));
    assert.match(nav, /padding-top: calc\(env\(safe-area-inset-top, 0px\) \+ 0\.8rem\)/);
    assert.match(html, /isNativePlatform\(\)\)\) return;[\s\S]*history\.back\(\)/);
  });
});
