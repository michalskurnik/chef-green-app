// Green Chef web mini-game: build the tortilla robot. No tracking, no timers, no way to fail.
(function () {
  'use strict';
  /** Tuning and texts, all in one place. pos = [left, top, width, height] in % of the plate picture. */
  var CONFIG = {
    img: '/site/img/play/',
    snap: 0.17,          // how close (share of the plate's width) a drop has to be
    touchLift: 34,       // px the piece floats above a finger
    pieces: {"antenna-1": [36.38, 10.74, 6.57, 10.26], "antenna-2": [57.53, 10.74, 6.73, 10.26], "eye-1": [37.5, 23.24, 11.54, 11.7], "eye-2": [50.96, 23.24, 11.38, 11.7], "smile": [41.03, 35.42, 18.43, 5.45], "cucumber": [36.06, 46.47, 27.88, 6.57], "carrot": [38.46, 54.65, 22.92, 6.73], "corn": [35.42, 63.46, 15.71, 5.45], "chives": [53.21, 64.1, 10.74, 4.81]},
    kinds: {
      antenna: { name: 'אנטנה מזית וגזר', say: ['ביפ! הרובוט קולט משהו.', 'שתי אנטנות. עכשיו הוא קולט הכול!'] },
      eye: { name: 'עין ממלפפון וזית', say: ['היי, הוא קרץ לי!', 'שתי עיניים. עכשיו הוא רואה אתכם!'] },
      smile: { name: 'חיוך מתירס', say: ['איזה חיוך! חמישה גרגרי תירס.'] },
      cucumber: { name: 'כפתורים ממלפפון', say: ['ארבעה כפתורים ירוקים. מה הם מפעילים?'] },
      carrot: { name: 'כפתורים מגזר', say: ['כפתורים כתומים! אולי הם מדליקים את התנור.'] },
      corn: { name: 'נורות מתירס', say: ['שלוש נורות צהובות. דולק!'] },
      chives: { name: 'פסים ממלפפון', say: ['פסים ירוקים. נראה כמו רמקול.'] }
    },
    order: ['smile', 'eye-1', 'carrot', 'antenna-1', 'corn', 'eye-2', 'chives', 'cucumber', 'antenna-2'],
    start: 'הרובוט שלי ריק! גררו אליו את החלקים.',
    hint: 'כמעט! חפשו את הצל שמתאים לחלק.',
    names: ['זיתרון', 'גזרבוט', 'מלפפונצ׳יק', 'תירסי', 'טורטיבוט', 'ביפ בופ', 'גבינצ׳וק', 'רובירק', 'קפטן מלפפון', 'פלפלון'],
    done: function (n) { return 'הכירו את ' + n + '!'; }
  };

  var root = document.getElementById('robot-game');
  if (!root) return;
  var stage = root.querySelector('.rg-plate'), tray = root.querySelector('.rg-tray'), say = root.querySelector('.rg-say');
  var bito = root.querySelector('.rg-bito'), end = root.querySelector('.rg-end'), nameEl = root.querySelector('.rg-name');
  var muteBtn = root.querySelector('.rg-mute');
  var calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var placed = {}, picked = null, drag = null, lastName = -1, timers = [];

  // ---- sound: a few soft notes made in the browser, nothing to download
  var ac = null, muted = false;
  try { muted = localStorage.getItem('rg-muted') === '1'; } catch (e) {}
  function note(freq, at, len, type, vol) {
    if (muted) return;
    try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)();
      if (ac.state === 'suspended') ac.resume();
      var o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + at;
      o.type = type || 'sine'; o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol || 0.12, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + len + 0.05);
    } catch (e) {}
  }
  var SCALE = [392, 440, 494, 587, 659, 740, 784, 880, 988];
  function sndPick() { note(520, 0, 0.09, 'triangle', 0.07); }
  function sndPlace(n) { note(SCALE[(n - 1) % 9], 0, 0.28, 'triangle', 0.14); note(SCALE[(n - 1) % 9] * 2, 0.06, 0.22, 'sine', 0.05); }
  function sndBack() { note(260, 0, 0.16, 'sine', 0.07); }
  function sndWin() { [523, 659, 784, 1047].forEach(function (f, i) { note(f, i * 0.13, 0.4, 'triangle', 0.13); }); }
  function showMute() { muteBtn.setAttribute('aria-pressed', muted ? 'true' : 'false'); muteBtn.setAttribute('aria-label', muted ? 'הפעלת צלילים' : 'השתקת צלילים'); }
  muteBtn.addEventListener('click', function () { muted = !muted; try { localStorage.setItem('rg-muted', muted ? '1' : '0'); } catch (e) {} showMute(); if (!muted) sndPick(); });

  // ---- helpers
  function kind(id) { return id.split('-')[0]; }
  function anim(el, frames, opts) { return !calm && el.animate ? el.animate(frames, opts) : null; }
  function talk(text) { say.textContent = text; anim(bito, [{ transform: 'rotate(0)' }, { transform: 'rotate(-5deg) translateY(-4px)' }, { transform: 'rotate(4deg)' }, { transform: 'rotate(0)' }], { duration: 420 }); }
  function put(el, id) { var p = CONFIG.pieces[id]; el.style.left = p[0] + '%'; el.style.top = p[1] + '%'; el.style.width = p[2] + '%'; el.style.height = p[3] + '%'; }
  function openSlots(k) { return CONFIG.order.filter(function (id) { return kind(id) === k && !placed[id]; }); }
  function center(id) { var r = stage.getBoundingClientRect(), p = CONFIG.pieces[id]; return { x: r.left + r.width * (p[0] + p[2] / 2) / 100, y: r.top + r.height * (p[1] + p[3] / 2) / 100, w: r.width }; }
  /** Nearest free place for this kind of piece, or null when the drop is too far from all of them. */
  function nearest(k, x, y, anyDistance) {
    var best = null, bd = Infinity;
    openSlots(k).forEach(function (id) { var c = center(id), d = Math.hypot(c.x - x, c.y - y); if (d < bd) { bd = d; best = id; } });
    return best && (anyDistance || bd <= CONFIG.snap * stage.getBoundingClientRect().width) ? best : null;
  }
  function glow(k) { stage.querySelectorAll('.rg-slot').forEach(function (s) { s.classList.toggle('on', !!k && kind(s.dataset.id) === k); }); }
  function pick(btn) { if (picked) picked.classList.remove('picked'); picked = btn; if (btn) btn.classList.add('picked'); glow(btn ? kind(btn.dataset.id) : null); }

  // ---- the board
  function build() {
    timers.forEach(clearTimeout); timers = []; placed = {}; pick(null);
    stage.querySelectorAll('.rg-slot,.rg-on').forEach(function (n) { n.remove(); }); tray.textContent = '';
    CONFIG.order.forEach(function (id) {
      var s = document.createElement('img'); s.className = 'rg-slot'; s.src = CONFIG.img + id + '.webp'; s.alt = ''; s.dataset.id = id; s.draggable = false; put(s, id); stage.appendChild(s);
      var b = document.createElement('button'); b.type = 'button'; b.className = 'rg-piece'; b.dataset.id = id; b.setAttribute('aria-label', CONFIG.kinds[kind(id)].name);
      var i = document.createElement('img'); i.src = CONFIG.img + id + '.webp'; i.alt = ''; i.draggable = false; b.appendChild(i);
      b.addEventListener('pointerdown', down); b.addEventListener('click', keyPlace); tray.appendChild(b);
    });
    root.classList.remove('is-done'); end.hidden = true; tray.hidden = false; say.textContent = CONFIG.start;
  }

  function place(btn, slot) {
    placed[slot] = true; pick(null);
    var n = Object.keys(placed).length, k = kind(slot), list = CONFIG.kinds[k].say;
    var img = document.createElement('img'); img.className = 'rg-on rg-' + k; img.src = CONFIG.img + slot + '.webp'; img.alt = ''; img.draggable = false; img.dataset.id = slot; put(img, slot); stage.appendChild(img);
    anim(img, [{ transform: 'scale(1.25)' }, { transform: 'scale(.92)' }, { transform: 'scale(1)' }], { duration: 260, easing: 'ease-out' });
    var ghostSlot = stage.querySelector('.rg-slot[data-id="' + slot + '"]'); if (ghostSlot) ghostSlot.remove();
    btn.classList.add('used'); btn.disabled = true;
    sndPlace(n);
    var sameKind = Object.keys(placed).filter(function (id) { return kind(id) === k; }).length;
    talk(list[Math.min(sameKind, list.length) - 1]);
    if (n === CONFIG.order.length) timers.push(setTimeout(finish, 900));
  }
  function fly(el, x, y, then) {
    var r = el.getBoundingClientRect(), dx = x - (r.left + r.width / 2), dy = y - (r.top + r.height / 2);
    var a = anim(el, [{ translate: '0 0' }, { translate: dx + 'px ' + dy + 'px' }], { duration: 220, easing: 'ease-out', fill: 'forwards' });
    if (a) a.onfinish = then; else then();
  }

  // ---- dragging (mouse, finger, pen), plus tap-then-tap
  function down(e) {
    if (drag || e.button > 0 || this.disabled) return;
    var btn = this, id = btn.dataset.id, p = CONFIG.pieces[id], w = stage.getBoundingClientRect().width;
    var g = document.createElement('img'); g.className = 'rg-ghost'; g.src = CONFIG.img + id + '.webp'; g.alt = ''; g.style.width = w * p[2] / 100 + 'px'; g.style.height = w * p[3] / 100 + 'px';
    drag = { btn: btn, id: id, el: g, x0: e.clientX, y0: e.clientY, moved: false, lift: e.pointerType === 'touch' ? CONFIG.touchLift : 0, pid: e.pointerId };
    pick(btn); sndPick();
    try { btn.setPointerCapture(e.pointerId); } catch (x) {}
    btn.addEventListener('pointermove', move); btn.addEventListener('pointerup', up); btn.addEventListener('pointercancel', cancel);
  }
  function move(e) {
    if (!drag || e.pointerId !== drag.pid) return;
    if (!drag.moved) { if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 6) return; drag.moved = true; document.body.appendChild(drag.el); drag.btn.classList.add('lifted'); }
    drag.el.style.left = e.clientX - drag.el.offsetWidth / 2 + 'px'; drag.el.style.top = e.clientY - drag.lift - drag.el.offsetHeight / 2 + 'px';
  }
  function release(d) { d.btn.removeEventListener('pointermove', move); d.btn.removeEventListener('pointerup', up); d.btn.removeEventListener('pointercancel', cancel); }
  function up(e) {
    if (!drag || e.pointerId !== drag.pid) return;
    var d = drag; release(d); drag = null;
    if (!d.moved) return;                                   // a tap: the piece stays picked, now tap the robot
    var slot = nearest(kind(d.id), e.clientX, e.clientY - d.lift);
    if (slot) { d.btn.classList.remove('lifted'); d.el.remove(); place(d.btn, slot); return; }
    back(d);
    var r = stage.getBoundingClientRect();
    if (e.clientX > r.left && e.clientX < r.right && e.clientY > r.top && e.clientY < r.bottom) talk(CONFIG.hint);
  }
  function back(d) { var r = d.btn.getBoundingClientRect(); sndBack(); fly(d.el, r.left + r.width / 2, r.top + r.height / 2, function () { d.el.remove(); d.btn.classList.remove('lifted'); }); }
  function cancel() { if (!drag) return; var d = drag; release(d); drag = null; if (d.moved) back(d); }
  stage.addEventListener('click', function (e) {
    if (!picked) return;
    var slot = nearest(kind(picked.dataset.id), e.clientX, e.clientY);
    if (slot) place(picked, slot); else talk(CONFIG.hint);
  });
  function keyPlace(e) {                                    // Enter or Space on a piece (no pointer): place it
    if (e.detail !== 0 || this.disabled) return;
    var slot = openSlots(kind(this.dataset.id))[0]; if (!slot) return;
    place(this, slot); var next = tray.querySelector('.rg-piece:not(:disabled)'); if (next) next.focus();
  }

  // ---- the robot wakes up
  function newName() { var i; do { i = Math.floor(Math.random() * CONFIG.names.length); } while (i === lastName); lastName = i; nameEl.textContent = CONFIG.names[i]; say.textContent = CONFIG.done(CONFIG.names[i]); }
  function finish() {
    root.classList.add('is-done'); tray.hidden = true; end.hidden = false; newName(); sndWin();
    if (!calm) for (var i = 0; i < 26; i++) {
      var c = document.createElement('i'); c.className = 'rg-bit'; c.style.background = ['#5baa3c', '#ffc23d', '#ff7a1a', '#e4472e'][i % 4]; c.style.left = 50 + '%'; c.style.top = '38%'; stage.appendChild(c);
      var an = i / 26 * Math.PI * 2, d = 90 + (i * 37 % 90), a = anim(c, [{ transform: 'translate(0,0) scale(.4)', opacity: 1 }, { transform: 'translate(' + Math.cos(an) * d + 'px,' + (Math.sin(an) * d - 30) + 'px) rotate(200deg)', opacity: 1, offset: .6 }, { transform: 'translate(' + Math.cos(an) * d * 1.15 + 'px,' + (Math.sin(an) * d + 70) + 'px) rotate(360deg)', opacity: 0 }], { duration: 1300, easing: 'ease-out', fill: 'forwards' });
      (function (n) { if (a) a.onfinish = function () { n.remove(); }; else n.remove(); })(c);
    }
    var go = end.querySelector('a'); if (go) go.focus({ preventScroll: true });
  }
  root.querySelector('.rg-rename').addEventListener('click', function () { newName(); sndPlace(1 + Math.floor(Math.random() * 9)); });
  root.querySelector('.rg-again').addEventListener('click', function () { build(); root.scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' }); });
  showMute(); build();
})();
