import { h, btn } from './ui.js';
const KEY = 'signature';
export const saved = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
// Gives back the saved signature, or opens a pad to draw one. Strokes are stored as 0-1 coordinates.
export function signature(fresh) {
  const old = saved(); if (old && !fresh) return Promise.resolve(old);
  return new Promise(res => {
    const c = h('canvas', { class: 'pad', 'aria-label': 'Draw your signature' }), st = []; let cur = null, g;
    const done = v => { wrap.remove(); res(v); };
    const paint = () => { g.clearRect(0, 0, c.width, c.height); g.lineWidth = c.width / 90; g.lineCap = g.lineJoin = 'round'; g.strokeStyle = '#1f2937'; for (const s of st) { g.beginPath(); s.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke(); } };
    const pos = e => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * c.width, (e.clientY - r.top) / r.height * c.height]; };
    c.onpointerdown = e => { e.preventDefault(); c.setPointerCapture(e.pointerId); cur = [pos(e)]; st.push(cur); };
    c.onpointermove = e => { if (cur) { for (const q of e.getCoalescedEvents?.() || [e]) cur.push(pos(q)); paint(); } };
    c.onpointerup = c.onpointercancel = () => { cur = null; };
    const keep = () => {
      const p = st.filter(s => s.length > 1).flat(); if (!p.length) return done(null);
      const xs = p.map(q => q[0]), ys = p.map(q => q[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0 || 1;
      const sig = { ratio: (Math.max(...ys) - y0) / w, strokes: st.filter(s => s.length > 1).map(s => s.map(([x, y]) => [+((x - x0) / w).toFixed(4), +((y - y0) / w).toFixed(4)])) };
      try { localStorage.setItem(KEY, JSON.stringify(sig)); } catch { /* used once only */ } done(sig);
    };
    const wrap = h('div', { class: 'scrim' }, h('div', { class: 'sheet', role: 'dialog', 'aria-label': 'Your signature' }, h('h2', {}, 'Your signature'), h('p', {}, 'Sign with your finger. It stays on this phone.'), c,
      h('div', { class: 'opts two' }, h('button', { class: 'big', onclick: () => { st.length = 0; paint(); } }, 'Clear'), h('button', { class: 'big', onclick: () => done(old && fresh ? old : null) }, old && fresh ? 'Keep old one' : 'Cancel'), h('button', { class: 'big go wide', onclick: keep }, 'Use signature'))));
    document.body.append(wrap); c.width = 900; c.height = 420; g = c.getContext('2d');
  });
}
