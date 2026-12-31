// Show a lettered tile when a channel logo fails to load
document.addEventListener('error', e => {
  const img = e.target;
  if (img.tagName !== 'IMG' || img.dataset.fallback || img.classList.contains('mh-mark')) return;
  img.dataset.fallback = '1';
  const letters = (img.alt || 'TV').trim().split(/\s+/).slice(0, 2).map(w => Array.from(w)[0]).join('').toUpperCase().replace(/[<>&]/g, '');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="48"><rect width="64" height="48" fill="#251247"/><text x="32" y="31" font-family="sans-serif" font-size="18" font-weight="700" text-anchor="middle" fill="#c9a2ff">${letters}</text></svg>`;
  img.src = 'data:image/svg+xml,' + encodeURIComponent(svg);
}, true);

// Reload the current stream when the connection comes back
window.addEventListener('online', () => setTimeout(() => location.reload(), 1500));
