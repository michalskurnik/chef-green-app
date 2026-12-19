// Guard + model for the tablet "responsive stage" (iPad AppDelegate.swift, Android MainActivity.java,
// shared script www/assets/responsive-stage.js).
//
// 1. Static checks: the shared script is injected by the native apps only (no page includes it, so
//    phones and the website stay untouched), exposes the helpers the native side calls, and both
//    native sides load that same file.
// 2. Model: the layout rules (full safe-area width, viewport width always 430; a device turned to landscape keeps a centred portrait column 0.75 x height wide,
//    crop only when content is shorter than the viewport, centred, never outside the safe area)
//    evaluated for a matrix of device sizes. It mirrors the Swift/Java math, so it validates the
//    rules, not the native code itself; the simulator / emulator runs do that.
//
// Usage: node test/responsive-stage.test.js [ROOT]   (ROOT defaults to ../www)
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(process.argv[2] || path.join(__dirname, '..', 'www'));
const REPO = path.resolve(ROOT, '..');
const violations = [];
const read = (p) => fs.readFileSync(p, 'utf8');

// ---- 1. static checks ----
const stageJs = read(path.join(ROOT, 'assets', 'responsive-stage.js'));
['S.apply', 'S.fillFrame', 'S.measure', 'S.report', "k: 'start'", "k: 'measure'", 'StageBridge', 'stageMeasure'].forEach((n) => {
  if (stageJs.indexOf(n) === -1) violations.push('responsive-stage.js lacks ' + n);
});
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { walk(p); continue; }
    if (/\.html$/.test(e.name) && /responsive-stage/.test(read(p))) violations.push(path.relative(ROOT, p) + ' includes responsive-stage.js (native apps inject it)');
  }
})(ROOT);
const swift = read(path.join(REPO, 'ios', 'App', 'App', 'AppDelegate.swift'));
const java = read(path.join(REPO, 'android', 'app', 'src', 'main', 'java', 'com', 'michalskurnik', 'chefapp', 'MainActivity.java'));
if (swift.indexOf('responsive-stage') === -1) violations.push('AppDelegate.swift does not load responsive-stage.js');
if (java.indexOf('responsive-stage') === -1) violations.push('MainActivity.java does not load responsive-stage.js');
if (/UIDevice\.current\.userInterfaceIdiom == \.pad/.test(swift) === false) violations.push('iOS stage is not limited to iPad');
if (java.indexOf('smallestScreenWidthDp < 600') === -1) violations.push('Android stage is not limited to tablets');

// Frame fill must also lift wrappers' own max-width/auto margins (body{max-width:680px} in the dinner games),
// follow overlays that sit on top of the card, and re-report when a page swaps screens in place.
if (stageJs.indexOf("wrap.style.setProperty('max-width', 'none', 'important')") === -1) violations.push('fillFrame does not lift wrapper max-width');
if (stageJs.indexOf('area >= bestArea') === -1) violations.push('fillFrame does not prefer the topmost equal-size layer');
if (stageJs.indexOf('MutationObserver') === -1) violations.push('stage script does not re-report on in-page screen changes');
if (java.indexOf('paintBars') === -1 || java.indexOf('stageWeb.draw(') === -1) violations.push('Android bars are not coloured from sampled page pixels');

if (stageJs.indexOf('S.fixOverlays') === -1 || stageJs.indexOf("'overflow-y', 'auto'") === -1) violations.push('stage script does not make over-tall overlays scrollable');

const nativeSwift = read(path.join(REPO, 'ios', 'App', 'App', 'AppDelegate.swift'));
const nativeJava = read(path.join(REPO, 'android', 'app', 'src', 'main', 'java', 'com', 'michalskurnik', 'chefapp', 'MainActivity.java'));
if (!/columnWidth\(for safe/.test(nativeSwift) || /landscapeWidth/.test(nativeSwift)) violations.push('AppDelegate.swift must lay out a portrait column (columnWidth) and have no 932 landscape width');
if (!/int columnWidth\(\)/.test(nativeJava) || /LANDSCAPE_CSS_WIDTH/.test(nativeJava)) violations.push('MainActivity.java must lay out a portrait column (columnWidth) and have no 932 landscape width');
if (/932/.test(stageJs.replace(/\/\*[\s\S]*?\*\//g, ''))) violations.push('responsive-stage.js still has the 932 landscape width');

// ---- 2. model ----
function stage(safeW, safeH, contentBottomCss, overflow) {
  const landscape = safeW > safeH;
  const cssW = 430;
  const colW = landscape ? Math.min(safeW, Math.round(safeH * 0.75)) : safeW;
  const scale = colW / cssW;
  const viewportH = safeH / scale;
  let frameH = safeH;
  let cropped = false;
  if (contentBottomCss != null && !overflow) {
    const h = Math.max(viewportH * 0.55, contentBottomCss + 12);
    if (h < viewportH - 24) { frameH = h * scale; cropped = true; }
  }
  return { cssW, scale, viewportH, frameW: colW, frameH, y: (safeH - frameH) / 2, cropped };
}
// ---- orientation lock (portrait on every device, Roy 18.12) ----
{
  const swift = read(path.join(REPO, 'ios', 'App', 'App', 'AppDelegate.swift'));
  const locks = swift.match(/supportedInterfaceOrientations: UIInterfaceOrientationMask \{ \.portrait \}/g) || [];
  if (locks.length < 2) violations.push('AppDelegate.swift: both StageBridgeViewController and StageContainerViewController must return .portrait');
  const plist = read(path.join(REPO, 'ios', 'App', 'App', 'Info.plist'));
  const phone = plist.split('<key>UISupportedInterfaceOrientations</key>')[1].split('</array>')[0];
  if (/Landscape/.test(phone)) violations.push('Info.plist: iPhone orientations must be portrait only');
  // the iPad list must keep all four (upload validation); the lock is applied at runtime
  const pad = plist.split('<key>UISupportedInterfaceOrientations~ipad</key>')[1].split('</array>')[0];
  ['Portrait<', 'PortraitUpsideDown', 'LandscapeLeft', 'LandscapeRight'].forEach((o) => {
    if (pad.indexOf('UIInterfaceOrientation' + o) === -1) violations.push('Info.plist ~ipad lost ' + o);
  });
  const manifest = read(path.join(REPO, 'android', 'app', 'src', 'main', 'AndroidManifest.xml'));
  // Android: phones are locked in code (MainActivity.onCreate); tablets must NOT be locked (black letterbox bars).
  if (/android:screenOrientation=/.test(manifest)) violations.push('AndroidManifest: do not lock the orientation there (tablets get black letterbox bars); MainActivity locks phones only');
  const mainJava = read(path.join(REPO, 'android', 'app', 'src', 'main', 'java', 'com', 'michalskurnik', 'chefapp', 'MainActivity.java'));
  if (!/smallestScreenWidthDp < 600\) \{\s*setRequestedOrientation\(android\.content\.pm\.ActivityInfo\.SCREEN_ORIENTATION_PORTRAIT/.test(mainJava)) violations.push('MainActivity.java: phones must be locked to portrait in onCreate');
}

const devices = [
  ['iPad Pro 13 portrait', 1032, 1332], ['iPad Pro 13 landscape', 1376, 984],
  ['iPad mini portrait', 744, 1114], ['iPad mini landscape', 1133, 744],
  ['iPad Air 11 portrait', 820, 1150], ['iPad Air 11 landscape', 1180, 760],
  ['Android tablet 10" portrait', 800, 1232], ['Android tablet 10" landscape', 1280, 752],
];
devices.forEach(([name, w, h]) => {
  // full-height content (scrolls): stretched to the full width, whole safe area
  let s = stage(w, h, null, true);
  const turned = w > h;
  if (Math.abs(s.frameH - h) > 0.5 || (!turned && Math.abs(s.frameW - w) > 0.5)) violations.push(name + ': scrolling page must fill the safe height (and the width in portrait)');
  if (turned && (s.frameW >= w || s.frameW / s.frameH > 0.76 || s.frameW / s.frameH < 0.5)) violations.push(name + ': turned device must keep a centred portrait-shaped column');
  if (Math.abs(s.scale * s.cssW - s.frameW) > 0.01) violations.push(name + ': page width * scale != web view width');
  if (s.viewportH < 450) violations.push(name + ': viewport only ' + Math.round(s.viewportH) + ' css px tall');
  // short content: cropped, centred, inside the safe area, still full width
  s = stage(w, h, 300, false);
  if (!(s.frameH <= h + 0.5) || s.y < -0.5 || s.y + s.frameH > h + 0.5) violations.push(name + ': cropped stage leaves the safe area');
  if (s.cropped && Math.abs(s.y * 2 + s.frameH - h) > 1) violations.push(name + ': cropped stage is not centred');
  if (s.frameH < s.viewportH * s.scale * 0.55 - 1) violations.push(name + ': crop is below the 55% floor');
  // content that fills the viewport is never cropped
  s = stage(w, h, stage(w, h).viewportH - 5, false);
  if (s.cropped) violations.push(name + ': content that fills the viewport was cropped');
});

if (violations.length) {
  console.error('responsive-stage: ' + violations.length + ' violation(s)');
  violations.forEach((v) => console.error('  ' + v));
  process.exit(1);
}
console.log('responsive-stage: OK (' + ROOT + ', ' + devices.length + ' device sizes modelled)');
