// Pinch with two fingers, or double-tap, to zoom at the spot you touch.
const WHAT = '.pdf,.docx,.slides,.media,.grid,.paper', gap = (a, b) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
export function pinch(root, { can, get, set, calm, editing }) {
  const box = () => root.querySelector('.gridbox') || root, lim = z => Math.min(5, Math.max(.5, z)); let p = null, tap = null;
  // Remembers what is under (x, y), so it can be put back there after the size changes.
  function hold(x, y) {
    const b = box(), r = b.getBoundingClientRect(), pg = document.elementFromPoint(x, y)?.closest('.pg');
    if (pg) { const q = pg.getBoundingClientRect(), fx = (x - q.left) / q.width, fy = (y - q.top) / q.height; return (X, Y) => { const n = pg.getBoundingClientRect(); b.scrollLeft += n.left + fx * n.width - X; b.scrollTop += n.top + fy * n.height - Y; }; }
    const fx = (b.scrollLeft + x - r.left) / b.scrollWidth, fy = (b.scrollTop + y - r.top) / b.scrollHeight;
    return (X, Y) => { b.scrollLeft = fx * b.scrollWidth - (X - r.left); b.scrollTop = fy * b.scrollHeight - (Y - r.top); };
  }
  const mid = t => [(t[0].clientX + t[1].clientX) / 2, (t[0].clientY + t[1].clientY) / 2];
  root.addEventListener('touchstart', e => {
    if (e.touches.length !== 2 || !can()) { if (e.touches.length > 2) finish(); return; }
    const el = root.querySelector(WHAT); if (!el) return; if (e.cancelable) e.preventDefault(); calm(); tap = null;
    const t = e.touches, [x, y] = mid(t), q = el.getBoundingClientRect();
    p = { el, d: gap(t[0], t[1]) || 1, z: get(), k: 1, x, y, at: hold(x, y) };
    el.style.transformOrigin = `${(x - q.left) / q.width * 100}% ${(y - q.top) / q.height * 100}%`; el.style.willChange = 'transform';
  }, { passive: false });
  root.addEventListener('touchmove', e => {
    if (!p || e.touches.length < 2) return; if (e.cancelable) e.preventDefault(); const [x, y] = mid(e.touches);
    p.k = lim(p.z * gap(e.touches[0], e.touches[1]) / p.d) / p.z; p.X = x; p.Y = y; p.el.style.transform = `scale(${p.k})`;
  }, { passive: false });
  function finish() {
    if (!p) return; const q = p; p = null; q.el.style.transform = q.el.style.transformOrigin = q.el.style.willChange = '';
    if (Math.abs(q.k - 1) > .02) { set(lim(q.z * q.k)); q.at(q.X ?? q.x, q.Y ?? q.y); }
  }
  root.addEventListener('touchend', e => {
    if (p) { if (e.touches.length < 2) finish(); tap = null; return; }
    const t = e.changedTouches[0], now = Date.now(); if (e.touches.length || !can() || editing() || !t) { tap = null; return; }
    if (tap && now - tap.now < 300 && gap(t, tap.t) < 30) { tap = null; if (e.cancelable) e.preventDefault(); const at = hold(t.clientX, t.clientY); set(get() > 1.05 ? 1 : 2.2); at(t.clientX, t.clientY); }
    else tap = { t, now };
  }, { passive: false });
  root.addEventListener('touchcancel', finish);
}
