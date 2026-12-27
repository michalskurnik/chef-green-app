'use strict';
/**
 * www/assets/final-screen.js: the demo-mode overlay must show only when the
 * 4 stations of the dinner map are not all done (GC-95), and "skip all" must
 * not overwrite real stars.
 *
 * Zero dependencies - run with: node test/final-screen-guard.test.js
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const src = fs.readFileSync(path.join(__dirname, '..', 'www', 'assets', 'final-screen.js'), 'utf8');

function run(store) {
  const data = Object.assign({}, store);
  const overlay = { style: { display: 'none' } };
  const fakeEl = () => ({ style: {}, className: '', appendChild() {} });
  const sandbox = {
    localStorage: {
      getItem: k => (k in data ? data[k] : null),
      setItem: (k, v) => { data[k] = String(v); },
      removeItem: k => { delete data[k]; }
    },
    document: {
      getElementById: id => (id === 'skip-overlay' ? overlay : fakeEl()),
      createElement: fakeEl
    },
    window: {}, Math, JSON
  };
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox);
  return { data, overlay, sandbox };
}

const tests = [];
function test(name, fn) { tests.push({ name, fn }); }

test('all 4 map stations done -> no overlay', () => {
  const r = run({ station1_completed: '1', station2_completed: '1', station3_completed: '1', station4_completed: '1' });
  assert.strictEqual(r.overlay.style.display, 'none');
});

test('3 of 4 stations -> overlay shown', () => {
  const r = run({ station1_completed: '1', station2_completed: '1', station3_completed: '1' });
  assert.strictEqual(r.overlay.style.display, 'flex');
});

test('nothing done -> overlay shown', () => {
  assert.strictEqual(run({}).overlay.style.display, 'flex');
});

test('legacy recipeN keys count', () => {
  const r = run({ recipe1_completed: '1', station2_completed: '1', recipe3_completed: '1', station4_completed: '1' });
  assert.strictEqual(r.overlay.style.display, 'none');
});

test('station5 is not required (and not enough on its own)', () => {
  assert.strictEqual(run({ station5_completed: '1' }).overlay.style.display, 'flex');
});

test('skip keeps existing stars and writes only the 4 stations', () => {
  const stars = JSON.stringify([3, 2, 1, 0, 0, 0, 0, 0, 0]);
  const r = run({ dinner_stars_detail: stars });
  r.sandbox.skipAllAndContinue();
  assert.strictEqual(r.data.dinner_stars_detail, stars);
  assert.strictEqual(r.overlay.style.display, 'none');
  assert.strictEqual(r.data.station4_completed, '1');
  assert.ok(!('station5_completed' in r.data));
});

test('skip fills stars when none were saved', () => {
  const r = run({});
  r.sandbox.skipAllAndContinue();
  assert.ok(JSON.parse(r.data.dinner_stars_detail).length > 0);
});

let failed = 0;
for (const t of tests) {
  try { t.fn(); console.log('ok   - ' + t.name); }
  catch (e) { failed++; console.log('FAIL - ' + t.name + '\n' + e.message); }
}
console.log(failed ? failed + ' failed' : 'all ' + tests.length + ' passed');
process.exit(failed ? 1 : 0);
