(() => {
  const view = document.getElementById('v-music'), f = view?.querySelector('.mh-player');
  if (!f) return;
  const load = () => { if (!view.hidden && !f.src) f.src = f.dataset.src; };
  new MutationObserver(load).observe(view, { attributes: true, attributeFilter: ['hidden'] });
  load();
})();
