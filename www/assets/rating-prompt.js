/**
 * GC-14: ask for a store rating right after a child finishes an adventure.
 *
 * Included on the 4 certificate pages (italy, protein, stem, dinner
 * completion.html) only - never at app launch and never on the parents page.
 * iOS shows SKStoreReviewController, Android shows the Play In-App Review
 * sheet (plugin @capacitor-community/in-app-review). Both systems decide
 * themselves whether the sheet actually appears (Apple: at most 3 a year),
 * so this only has to ask politely and not repeat itself.
 *
 * Rules:
 *  - native app only (a normal browser has nothing to show);
 *  - once per adventure: the flag is set before the call, so reopening the
 *    certificate later does not ask again;
 *  - delayed, so the child first sees the certificate;
 *  - any failure is swallowed - a rating prompt must never break the page.
 */
(function () {
  var DELAY_MS = 2500;

  function adventureKey() {
    var m = (window.location.pathname || '').match(/\/(italy|protein|stem|dinner)\/[^/]*$/);
    return 'ratingAsked_' + (m ? m[1] : 'unknown');
  }

  function plugin() {
    var C = window.Capacitor;
    if (!(C && C.isNativePlatform && C.isNativePlatform())) return null;
    return (C.Plugins && C.Plugins.InAppReview) || null;
  }

  window.requestRatingAfterAdventure = function () {
    try {
      var p = plugin();
      if (!p || typeof p.requestReview !== 'function') return;
      var key = adventureKey();
      if (localStorage.getItem(key) === '1') return;
      localStorage.setItem(key, '1');
      setTimeout(function () {
        try {
          var r = p.requestReview();
          if (r && typeof r.catch === 'function') r.catch(function () {});
        } catch (e) {}
      }, DELAY_MS);
    } catch (e) {}
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', window.requestRatingAfterAdventure);
  } else {
    window.requestRatingAfterAdventure();
  }
})();
