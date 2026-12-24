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

// Floating bottom bar; reuses the existing section links, search box and settings button.
(() => {
  const items = [["home","Home","M4 11l8-7 8 7v9H4z"],["movies","Movies","M4 9h16v11H4zM4 9l2-5 14 3"],["tvshows","TV Shows","M3 7h18v12H3zM8 3l4 4 4-4"],["mylist","My List","M6 4h12v16l-6-4-6 4z"],["search","Search","M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4"],["settings","Settings","M4 7h16M4 17h16M9 4v6M15 14v6"]];
  const dock = document.createElement("nav"); dock.className = "mh-dock";
  dock.innerHTML = items.map(([k, n, d]) => `<button data-k="${k}" title="${n}" aria-label="${n}"><svg viewBox="0 0 24 24"><path d="${d}"/></svg></button>`).join("");
  dock.firstChild.classList.add("on");
  dock.onclick = (e) => {
    const k = e.target.closest("button")?.dataset.k; if (!k) return;
    if (k === "settings") return document.getElementById("settingsBtn")?.click();
    if (k === "search") { scrollTo({ top: 0 }); return document.getElementById("searchInput")?.focus(); }
    document.querySelector(`.nav-link[data-section="${k}"]`)?.click(); scrollTo({ top: 0 });
    dock.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.k === k));
  };
  document.body.appendChild(dock);
})();

// Section headers ("Movies", "My List") reuse the hero: hide the title's "+" and rating line there.
new MutationObserver(() => {
  const add = document.getElementById("heroAddBtn"), meta = document.getElementById("heroMeta");
  if (add && meta) add.hidden = meta.hidden = add.dataset.t !== document.getElementById("heroTitle").textContent;
}).observe(document.getElementById("heroTitle"), { childList: true });
