/**
 * Responsive stage - one script for the iPad (WKWebView) and Android tablet
 * (WebView) apps. It is NOT included by any page: the native apps inject it at
 * document start on tablets only, so phones and the website are untouched.
 *
 * What it does (all helpers are on window.__stage, so they can be called and
 * verified from the native side or a test):
 *   apply()      force the viewport to a phone's portrait width (430); the web
 *                view is as wide as the safe area (a centred portrait-shaped
 *                column when the device is turned), so the browser scales the
 *                page to it and long pages scroll.
 *   fillFrame()  pages that show a card on a differently coloured background
 *                (cream frame around a purple card, white card on cream...)
 *                get the card's colour on <html>/<body> and the card spans the
 *                whole width, so no frame is left. Returns the colour, or null.
 *   measure()    lowest visible painted content in CSS px, so native code can
 *                crop the empty area under short pages. Returns the viewport
 *                height when the page fills or scrolls.
 *   report()     fillFrame + measure, posted to the native side.
 * Native side messages: {k:'start'} when a page starts loading,
 * {k:'measure', h, o, c} after it settled (h = content bottom, o = overflows
 * its viewport, c = fill colour).
 */
(function () {
  'use strict';
  if (window.__stage) return;
  var S = (window.__stage = {});

  // ---- transport: iOS script message handler or Android JavaScript interface
  function post(msg) {
    try {
      if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.stageMeasure) {
        window.webkit.messageHandlers.stageMeasure.postMessage(msg);
      } else if (window.StageBridge && window.StageBridge.post) {
        window.StageBridge.post(JSON.stringify(msg));
      }
    } catch (e) {}
  }

  // ---- viewport -----------------------------------------------------------
  // Always the phone's portrait width: the native side lays the web view out as a portrait column
  // (the whole width in portrait, a centred portrait-shaped column when the device is turned).
  S.width = function () { return 430; };
  S.apply = function () {
    var c = 'width=' + S.width() + ', user-scalable=no, viewport-fit=cover';
    var all = document.querySelectorAll('meta[name=viewport]');
    if (!all.length) {
      var n = document.createElement('meta');
      n.name = 'viewport';
      n.content = c;
      (document.head || document.documentElement).appendChild(n);
      return;
    }
    for (var i = 0; i < all.length; i++) {
      if (all[i].getAttribute('content') !== c) all[i].setAttribute('content', c);
    }
  };
  S.apply();
  var mo = new MutationObserver(S.apply);
  mo.observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['content'] });
  document.addEventListener('DOMContentLoaded', function () {
    mo.disconnect();
    S.apply();
    var all = document.querySelectorAll('meta[name=viewport]');
    for (var i = 0; i < all.length; i++) {
      new MutationObserver(S.apply).observe(all[i], { attributes: true, attributeFilter: ['content'] });
    }
  });

  // ---- helpers -------------------------------------------------------------
  function alpha(color) {
    var m = /rgba?\(([^)]+)\)/.exec(color || '');
    if (!m) return 0;
    var p = m[1].split(',');
    return p.length > 3 ? parseFloat(p[3]) : 1;
  }
  function visible(el, cs) {
    cs = cs || getComputedStyle(el);
    return cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity) >= 0.05;
  }
  function depth(el) {
    var d = 0;
    while (el && el !== document.body) { el = el.parentElement; d++; }
    return d;
  }
  var MEDIA = /^(IMG|CANVAS|SVG|VIDEO|IFRAME)$/i;

  // ---- full-screen overlays that are taller than the (short) tablet viewport ---------------------
  // A tablet in portrait gives a 430px-wide page only ~550px of height (a phone gives ~800), so intro /
  // result overlays (position fixed|absolute, flex-centred) can be taller than the viewport. They would
  // be clipped on both ends with no way to scroll. Make them scroll, and keep centring when they fit:
  // auto margins on the first/last child centre the content when there is room and collapse to the top
  // when there is none (plain justify-content:center would make the top unreachable).
  S.fixOverlays = function () {
    var body = document.body, vw = window.innerWidth, n = 0;
    if (!body) return 0;
    var all = body.querySelectorAll('*');
    for (var i = 0; i < all.length; i++) {
      var e = all[i];
      if (e.dataset && e.dataset.stageOverlay) continue;
      if (depth(e) > 4) continue;
      var cs = getComputedStyle(e);
      if (cs.position !== 'fixed' && cs.position !== 'absolute') continue;
      if (!visible(e, cs)) continue;
      var r = e.getBoundingClientRect();
      if (r.width < vw * 0.9 || e.scrollHeight <= e.clientHeight + 2) continue;
      e.dataset.stageOverlay = '1';
      e.style.setProperty('overflow-y', 'auto', 'important');
      e.style.setProperty('-webkit-overflow-scrolling', 'touch');
      if (cs.display === 'flex' && cs.flexDirection === 'column') {
        e.style.setProperty('justify-content', 'flex-start', 'important');
        var f = e.firstElementChild, l = e.lastElementChild;
        if (f) f.style.setProperty('margin-top', 'auto', 'important');
        if (l) l.style.setProperty('margin-bottom', 'auto', 'important');
      }
      n++;
    }
    return n;
  };

  // ---- fill frames ---------------------------------------------------------
  S.fillFrame = function () {
    var body = document.body;
    if (!body) return null;
    var vw = window.innerWidth, vh = window.innerHeight;
    var bodyCs = getComputedStyle(body);
    var best = null, bestArea = 0;
    var all = body.querySelectorAll('*');
    for (var i = 0; i < all.length; i++) {
      var e = all[i];
      if (MEDIA.test(e.tagName) || depth(e) > 3) continue;
      var r = e.getBoundingClientRect();
      if (r.width < vw * 0.6 || r.height < vh * 0.4) continue;
      var cs = getComputedStyle(e);
      if (!visible(e, cs)) continue;
      var hasImg = cs.backgroundImage !== 'none';
      if (!hasImg && alpha(cs.backgroundColor) < 0.95) continue;
      var area = r.width * r.height;
      // On a tie the later element wins: it is painted on top (e.g. a full-card intro overlay).
      if (area >= bestArea) { best = e; bestArea = area; }
    }
    if (!best) return null;
    var bcs = getComputedStyle(best);
    var fill = bcs.backgroundImage !== 'none'
      ? bcs.backgroundImage + ', ' + bcs.backgroundColor
      : bcs.backgroundColor;
    var same = bcs.backgroundImage === bodyCs.backgroundImage && bcs.backgroundColor === bodyCs.backgroundColor;
    if (!same) {
      var targets = [document.documentElement, body];
      for (var t = 0; t < targets.length; t++) targets[t].style.setProperty('background', fill, 'important');
      // The card itself spans the whole width, with no frame left around it.
      var props = { 'box-shadow': 'none', 'border-radius': '0', 'max-width': 'none', 'width': '100%', 'margin-left': '0', 'margin-right': '0' };
      for (var k in props) best.style.setProperty(k, props[k], 'important');
      // Wrappers between the card and <body> (and <body> itself) often carry their own max-width and auto
      // margins (for example body{max-width:680px;margin:auto} in the dinner games): lift those too.
      var wrap = best;
      while (wrap && wrap !== document.documentElement) {
        if (wrap !== best) {
          wrap.style.setProperty('max-width', 'none', 'important');
          wrap.style.setProperty('width', '100%', 'important');
        } else if (wrap === body) { break; }
        wrap.style.setProperty('margin-left', '0', 'important');
        wrap.style.setProperty('margin-right', '0', 'important');
        wrap.style.setProperty('border-radius', '0', 'important');
        wrap.style.setProperty('box-shadow', 'none', 'important');
        if (wrap === body) break;
        wrap = wrap.parentElement;
      }
      body.style.setProperty('padding-left', '0', 'important');
      body.style.setProperty('padding-right', '0', 'important');
      body.style.setProperty('padding-top', '0', 'important');
    }
    return bcs.backgroundColor;
  };

  // ---- measure (lowest visible painted content) ---------------------------
  S.measure = function () {
    var vh = window.innerHeight, sy = window.pageYOffset || 0, best = 0;
    if (document.documentElement.scrollHeight > vh + 2) return vh;
    function add(r) { if (r.width > 0 && r.height > 0 && r.bottom + sy > best) best = r.bottom + sy; }
    var w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null), rg = document.createRange();
    while (w.nextNode()) {
      var t = w.currentNode;
      if (!t.nodeValue.trim()) continue;
      var el = t.parentElement;
      if (!el || /^(SCRIPT|STYLE|NOSCRIPT)$/.test(el.tagName) || !visible(el)) continue;
      rg.selectNodeContents(t);
      add(rg.getBoundingClientRect());
    }
    var all = document.body.querySelectorAll('*');
    for (var i = 0; i < all.length; i++) {
      var e = all[i];
      if (/^(IMG|CANVAS|SVG|VIDEO|BUTTON|INPUT|TEXTAREA|SELECT|IFRAME)$/i.test(e.tagName)) {
        if (visible(e)) add(e.getBoundingClientRect());
        continue;
      }
      var cs = getComputedStyle(e);
      if (cs.backgroundImage && cs.backgroundImage !== 'none' && visible(e, cs)) {
        var r = e.getBoundingClientRect();
        if (r.height < vh * 0.95) add(r);
      }
    }
    return best > 0 ? Math.min(best, vh) : vh;
  };

  S.report = function () {
    var c = null, h = window.innerHeight;
    try { S.fixOverlays(); } catch (e) {}
    try { c = S.fillFrame(); } catch (e) {}
    try { h = S.measure(); } catch (e) {}
    post({ k: 'measure', h: h, o: document.documentElement.scrollHeight > window.innerHeight + 2, c: c });
  };

  post({ k: 'start' });
  window.addEventListener('load', function () {
    setTimeout(S.report, 700);
    // Pages swap screens in place (intro overlay -> game -> result). Report again when the visible
    // structure changes, so the frame colour and the crop follow the screen that is showing now.
    var timer = null, last = '';
    function sig() {
      var c = null, h = 0;
      try { S.fixOverlays(); } catch (e) {}
      try { c = S.fillFrame(); } catch (e) {}
      try { h = Math.round(S.measure()); } catch (e) {}
      return c + '|' + h;
    }
    last = sig();
    var mo = new MutationObserver(function () {
      clearTimeout(timer);
      timer = setTimeout(function () {
        var now = sig();
        mo.takeRecords(); // our own style writes must not wake us again
        if (now !== last) { last = now; S.report(); mo.takeRecords(); }
      }, 500);
    });
    mo.observe(document.body, { attributes: true, attributeFilter: ['class', 'style', 'hidden'], subtree: true, childList: true });
  });
})();
