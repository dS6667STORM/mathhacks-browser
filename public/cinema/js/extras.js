/* VidSpark default: offer YapGrid instead of silently switching when VidSpark breaks. */
(function () {
  function yapBtn(show, broken) {
    var header = document.querySelector('.player-modal .player-header');
    if (!header) return;
    var b = document.getElementById('tryYapGridBtn');
    if (!show) { if (b) b.remove(); return; }
    if (!b) {
      b = document.createElement('button');
      b.id = 'tryYapGridBtn';
      b.type = 'button';
      b.style.cssText = 'margin-left:8px;padding:6px 12px;border-radius:999px;border:1px solid currentColor;background:transparent;color:inherit;font:inherit;font-size:12px;cursor:pointer;white-space:nowrap';
      b.onclick = function () {
        var sel = document.getElementById('serverSelect');
        if (sel) { sel.value = 'smashystream'; sel.dispatchEvent(new Event('change', { bubbles: true })); }
      };
      header.appendChild(b);
    }
    b.textContent = broken ? 'VidSpark isn\u2019t working \u2014 Try YapGrid' : 'Not working? Try YapGrid';
    if (broken) b.style.fontWeight = '700';
  }
  var origTry = window.tryAutoFallback;
  if (typeof origTry === 'function') {
    window.tryAutoFallback = function (server) {
      return origTry.apply(this, arguments);
    };
  }
  var origRender = window.renderPlay;
  if (typeof origRender === 'function') {
    window.renderPlay = function () {
      var r = origRender.apply(this, arguments);
      try { yapBtn(typeof playerServer !== 'undefined' && playerServer === 'vidspark', false); } catch (e) {}
      return r;
    };
  }
})();
/* Saved lists from older versions hold direct image.tmdb.org URLs. If one fails to load
   (blocked network), retry once through this site's own image relay. */
document.addEventListener('error', function (e) {
  var img = e.target;
  if (!img || img.tagName !== 'IMG' || img.dataset.tmdbRetried) return;
  var m = /^https?:\/\/image\.tmdb\.org\/t\/p\/([^/]+)(\/[^/?#]+)$/.exec(img.currentSrc || img.src || '');
  if (!m) return;
  img.dataset.tmdbRetried = '1';
  img.src = '/api/tmdb-img/' + m[1] + m[2];
}, true);
