// GC-95 (Michal, 21.12.26): the dinner map has 4 stations, so the final screen
// and the recipe book must speak of 4 stations / 4 recipes, not 5.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const www = path.join(__dirname, '..', 'www');
const read = (p) => fs.readFileSync(path.join(www, p), 'utf8');

test('dinner map has 4 stations', () => {
  const html = read('dinner/index.html');
  const block = html.slice(html.indexOf('const RECIPES = ['), html.indexOf('];', html.indexOf('const RECIPES = [')));
  assert.strictEqual((block.match(/href:/g) || []).length, 4);
});

test('final screen says 4 stations and shows 4 revealed recipes', () => {
  const html = read('dinner/final_screen.html');
  assert.ok(!/5 תחנות/.test(html), 'no "5 תחנות"');
  assert.ok(!/5 מתכונים/.test(html), 'no "5 מתכונים"');
  assert.strictEqual((html.match(/עברתם 4 תחנות/g) || []).length, 2);
  assert.strictEqual((html.match(/class="recipe-card"/g) || []).length, 4);
});

test('recipe book lists only the 4 reachable recipes', () => {
  const html = read('dinner/recipes.html');
  assert.strictEqual((html.match(/done: done\(/g) || []).length, 4);
  assert.ok(!/game11\.html'/.test(html.replace(/\/\/.*$/gm, '')));
});

test('store ages are 6-10 in the packages page', () => {
  const html = read('packages.html');
  assert.ok(!/6[–-]12/.test(html));
});

test('dinner package cards say 4 recipes (app packages page and site home)', () => {
  assert.ok(read('app/packages.html').includes('4 מתכונים פשוטים וטעימים'));
  assert.ok(!read('app/packages.html').includes('5 מתכונים פשוטים וטעימים'));
  assert.ok(read('index.html').includes('4 מתכונים פשוטים, יצירתיים'));
});
