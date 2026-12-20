/* Halo Cinema UI layer: splash, desktop tab bar, scroll effects. Safe to remove. */
(function () {
  var d = document;
  // 1. Splash (once per session)
  try {
    if (!sessionStorage.getItem('haloSplash')) {
      var s = d.createElement('div');
      s.id = 'haloSplash';
      s.innerHTML = '<div class="halo-splash-logo"><span>HALO</span><i></i></div>';
      d.body.appendChild(s);
      setTimeout(function () { s.classList.add('out'); }, 1500);
      setTimeout(function () { s.remove(); }, 2200);
      sessionStorage.setItem('haloSplash', '1');
    }
  } catch (e) {}

  // 2. Desktop tab bar mirrors the existing section links
  function buildTabs() {
    var menu = d.getElementById('navDropdownMenu'), left = d.querySelector('.nav-left');
    if (!menu || !left || d.getElementById('haloTabs')) return;
    var tabs = d.createElement('nav');
    tabs.id = 'haloTabs';
    tabs.setAttribute('aria-label', 'Sections');
    var main = ['home', 'tvshows', 'movies', 'anime', 'trending', 'mylist'];
    var more = [];
    menu.querySelectorAll('a[data-section]').forEach(function (a) {
      var b = d.createElement('a');
      b.href = '#';
      b.textContent = a.textContent.trim();
      b.dataset.target = a.dataset.section;
      b.addEventListener('click', function (e) { e.preventDefault(); a.click(); });
      (main.indexOf(a.dataset.section) > -1 ? tabs : null) && tabs.appendChild(b);
    });
    left.insertBefore(tabs, left.querySelector('.nav-dropdown'));
    var sync = function () {
      var act = menu.querySelector('.nav-link.active');
      tabs.querySelectorAll('a').forEach(function (b) {
        b.classList.toggle('on', !!act && act.dataset.section === b.dataset.target);
      });
    };
    new MutationObserver(sync).observe(menu, { subtree: true, attributes: true, attributeFilter: ['class'] });
    sync();
    var lbl = d.getElementById('navDropdownLabel');
    if (lbl) lbl.textContent = 'More';
  }
  buildTabs();

  // 3. Navbar solid on scroll, hero parallax
  var nav = d.querySelector('.navbar'), hero = d.getElementById('heroSection'), ticking = false;
  function onScroll() {
    if (ticking) return; ticking = true;
    requestAnimationFrame(function () {
      var y = window.scrollY || 0;
      if (nav) nav.classList.toggle('scrolled', y > 24);
      
      ticking = false;
    });
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
})();

/* Pro UI extras: scroll progress, back-to-top, "/" focuses search. UI only. */
(function () {
  var d = document, bar = d.createElement('div'), top = d.createElement('button');
  bar.id = 'haloProgress'; bar.setAttribute('aria-hidden', 'true');
  top.id = 'haloTop'; top.type = 'button'; top.setAttribute('aria-label', 'Back to top'); top.textContent = '\u2191';
  top.addEventListener('click', function () { window.scrollTo({ top: 0, behavior: 'smooth' }); });
  d.body.appendChild(bar); d.body.appendChild(top);
  var tick = false;
  window.addEventListener('scroll', function () {
    if (tick) return; tick = true;
    requestAnimationFrame(function () {
      var h = d.documentElement.scrollHeight - innerHeight, y = scrollY || 0;
      bar.style.transform = 'scaleX(' + (h > 0 ? Math.min(1, y / h) : 0) + ')';
      top.classList.toggle('show', y > 700);
      tick = false;
    });
  }, { passive: true });
  d.addEventListener('keydown', function (e) {
    var t = e.target && e.target.tagName;
    if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(t) && !e.target.isContentEditable) {
      var s = d.getElementById('searchInput'); if (s) { e.preventDefault(); s.focus(); }
    }
  });
})();
