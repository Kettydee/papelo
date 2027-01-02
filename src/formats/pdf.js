import { h, sheet, toast, btn } from '../ui.js';
import { signature } from '../sign.js';
import { readyPdf } from '../workers.js';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
const INK = ['#1f2937', '#6366f1', '#ef4444', '#10b981'], GLOW = ['#fde047', '#f9a8d4', '#86efac', '#93c5fd'];

// A placed signature is kept as one mark and turned into ordinary strokes when drawn or saved.
const parts = m => m.sig ? m.sig.strokes.map(st => ({ pts: st.map(([x, y]) => [m.x + (x - .5) * m.w, m.y + (y - m.sig.ratio / 2) * m.w]), s: m.w / 90, c: m.c })) : [m];

export async function open(ctx) {
  let locked = false; await readyPdf(pdfjs);
  const task = pdfjs.getDocument({ data: ctx.bytes.slice(), isEvalSupported: false, useWorkerFetch: false, cMapUrl: 'cmaps/', cMapPacked: true, standardFontDataUrl: 'fonts/' });
  task.onPassword = async (set, why) => { locked = true; const p = await sheet({ title: why === 2 ? 'That password did not work' : 'This PDF is locked', input: { type: 'password', placeholder: 'Password' }, options: [{ label: 'Open', value: true }] }); p == null ? task.destroy() : set(p); };
  let pdf; try { pdf = await task.promise; } catch (e) { throw Error(locked ? 'The PDF stayed locked.' : 'This PDF looks damaged and could not be opened.'); }
  const root = h('div', { class: 'pdf' }), pages = [], undo = []; ctx.root.replaceChildren(root);
  let stop = null, sigNow = null, last = null, scale = 1, tool = null, col = 0, saved = 0, base = ctx.bytes;
  const first = (await pdf.getPage(1)).getViewport({ scale: 1 });
  const count = h('div', { class: 'count' }, `1 / ${pdf.numPages}`); ctx.root.append(count);
  const io = new IntersectionObserver(es => es.forEach(e => { const p = pages[e.target.dataset.i]; p.near = e.isIntersecting; e.isIntersecting ? paint(p) : drop(p); }), { root: null, rootMargin: '800px' });
  for (let i = 0; i < pdf.numPages; i++) {
    const el = h('div', { class: 'pg', 'data-i': i, 'aria-label': 'Page ' + (i + 1) }), p = { i, el, marks: [], w: first.width, h: first.height }; pages.push(p); root.append(el); hook(p);
  }
  const width = () => Math.min(ctx.root.clientWidth - 20, 900);
  function layout() { for (const p of pages) { p.k = width() / p.w * scale; p.el.style.width = p.w * p.k + 'px'; p.el.style.height = p.h * p.k + 'px'; } }
  async function paint(p) {
    if (p.busy) { p.again = true; return; } if (p.done === p.k) return; p.busy = true;
    try {
      p.page ||= await pdf.getPage(p.i + 1); const v1 = p.page.getViewport({ scale: 1 }); if (v1.width !== p.w || v1.height !== p.h) { p.w = v1.width; p.h = v1.height; layout(); }
      const k = p.k, dpr = Math.min(devicePixelRatio || 1, 2.5, Math.sqrt(1.2e7 / (p.w * p.h)) / k), c = h('canvas'), v = p.page.getViewport({ scale: k * dpr }); c.width = v.width; c.height = v.height;
      await p.page.render({ canvasContext: c.getContext('2d'), viewport: v }).promise;
      const o = h('canvas', { class: 'ov' }); o.width = c.width; o.height = c.height; p.ov = o; p.el.querySelectorAll('canvas').forEach(x => x.remove()); p.el.prepend(c, o); p.done = k; ink(p);
    } catch (e) { p.el.textContent = 'This page could not be drawn.'; }
    p.busy = false; if (p.again) { p.again = false; if (p.near) paint(p); }
  }
  function drop(p) { if (!p.busy && p.done) { p.el.querySelectorAll('canvas').forEach(x => x.remove()); p.done = 0; p.ov = null; } }
  function ink(p) {
    if (!p.ov) return; const g = p.ov.getContext('2d'), k = p.ov.width / p.w; g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, p.w, p.h);
    for (const m of p.marks.flatMap(parts)) {
      if (m.text != null) { g.globalAlpha = 1; g.fillStyle = m.c; g.font = `${m.s}px Nunito, sans-serif`; m.text.split('\n').forEach((t, i) => g.fillText(t, m.x, m.y + i * m.s * 1.25)); continue; }
      g.globalAlpha = m.glow ? .45 : 1; g.strokeStyle = m.c; g.lineWidth = m.s; g.lineCap = g.lineJoin = 'round'; g.beginPath(); m.pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); if (m.pts.length === 1) g.lineTo(m.pts[0][0] + .1, m.pts[0][1]); g.stroke();
    }
  }
  function hook(p) {
    const pos = e => { const r = p.el.getBoundingClientRect(); return [(e.clientX - r.left) / p.k, (e.clientY - r.top) / p.k]; }; let m = null, drag = null, put = null;
    // Two fingers mean zoom, so whatever the first finger began is taken back.
    const cancel = () => { const g = m || (drag?.fresh && drag.g); if (g) { p.marks.splice(p.marks.indexOf(g), 1); undo.splice(undo.lastIndexOf(p), 1); ink(p); } m = drag = put = null; };
    p.el.addEventListener('click', async e => {
      if (tool === 'text' && put) {
        const [x, y] = put; put = null; const t = await sheet({ title: 'Add text here', input: { placeholder: 'Type something' }, options: [{ label: 'Add', value: true }] }); if (!t?.trim()) return;
        p.marks.push({ text: t, x, y, s: Math.max(9, p.w / 34), c: INK[col] }); undo.push(p); ink(p); ctx.dirty();
      }
    });
    p.el.addEventListener('pointerdown', e => {
      if (!tool || !e.isPrimary) return; e.preventDefault(); stop = cancel; const [x, y] = pos(e);
      if (tool === 'text') { put = [x, y]; return; }
      if (tool === 'sign') {
        let fresh = false, g = p.marks.findLast(k => k.sig && Math.abs(k.x - x) < k.w / 2 && Math.abs(k.y - y) < Math.max(14, k.sig.ratio * k.w / 2));
        if (!g) { fresh = true; g = { sig: sigNow, x, y, w: p.w / 3.5, c: INK[col] }; p.marks.push(g); undo.push(p); }
        drag = { g, fresh, dx: g.x - x, dy: g.y - y }; last = [p, g]; p.el.setPointerCapture(e.pointerId); ink(p); ctx.dirty(); return;
      }
      m = { pts: [[x, y]], glow: tool === 'mark', s: tool === 'mark' ? p.w / 42 : p.w / 320, c: (tool === 'mark' ? GLOW : INK)[col] }; p.marks.push(m); undo.push(p); p.el.setPointerCapture(e.pointerId); ink(p);
    });
    p.el.addEventListener('pointermove', e => { if (drag) { const [x, y] = pos(e); drag.g.x = x + drag.dx; drag.g.y = y + drag.dy; ink(p); return; } if (!m) return; for (const q of e.getCoalescedEvents?.() || [e]) m.pts.push(pos(q)); ink(p); });
    const end = () => { drag = null; if (m) { m = null; ctx.dirty(); } }; p.el.addEventListener('pointerup', end); p.el.addEventListener('pointercancel', end);
  }
  function bar() {
    const t = (n, ic, label) => { const b = btn(ic, label, () => { tool = n; bar(); }, 'tb' + (tool === n ? ' on' : '')); return b; };
    root.classList.toggle('draw', !!tool);
    ctx.tools([t(null, 'hand', 'Scroll'), t('mark', 'mark', 'Highlight'), t('pen', 'pen', 'Draw or sign'), t('text', 'text', 'Add text'),
      btn('sign', 'Signature', async () => { const s = await signature(tool === 'sign'); if (s) { sigNow = s; tool = 'sign'; bar(); toast('Tap the page to sign. Drag to move it.'); } }, 'tb' + (tool === 'sign' ? ' on' : '')),
      ...(tool === 'sign' ? [['minus', 'Smaller signature', 1 / 1.2], ['plus', 'Bigger signature', 1.2]].map(([i, l, f]) => btn(i, l, () => { if (last) { last[1].w *= f; ink(last[0]); ctx.dirty(); } }, 'tb')) : []),
      ...(tool ? (tool === 'mark' ? GLOW : INK).map((c, i) => h('button', { class: 'dot' + (i === col ? ' on' : ''), style: `--c:${c}`, 'aria-label': 'Colour ' + (i + 1), onclick: () => { col = i; bar(); } })) : []),
      btn('undo', 'Undo', () => { const p = undo.pop(); if (p) { p.marks.pop(); ink(p); } }, 'tb')]);
  }
  layout(); pages.forEach(p => io.observe(p.el));
  const onScroll = () => { const mid = innerHeight / 2, p = pages.find(q => q.el.getBoundingClientRect().bottom > mid) || pages[pages.length - 1]; count.textContent = `${p.i + 1} / ${pdf.numPages}`; };
  ctx.root.addEventListener('scroll', onScroll, { passive: true });
  const relayout = () => { layout(); pages.forEach(p => p.near && paint(p)); }; addEventListener('resize', relayout);

  async function bytes() {
    if (!pages.some(p => p.marks.length)) return base;
    const { PDFDocument, rgb, StandardFonts, BlendMode, LineCapStyle, degrees } = await import('pdf-lib');
    const doc = await PDFDocument.load(ctx.bytes), font = await doc.embedFont(StandardFonts.Helvetica), hex = c => rgb(...[1, 3, 5].map(i => parseInt(c.substr(i, 2), 16) / 255));
    for (const p of pages) {
      if (!p.marks.length) continue; const page = doc.getPage(p.i), v = (p.page ||= await pdf.getPage(p.i + 1)).getViewport({ scale: 1 }), P = (x, y) => v.convertToPdfPoint(x, y), rot = degrees(v.rotation);
      for (const m of p.marks.flatMap(parts)) {
        if (m.text == null) {
          const q = m.pts.length > 1 ? m.pts : [m.pts[0], [m.pts[0][0] + .1, m.pts[0][1]]];
          page.drawSvgPath(q.map(([x, y], i) => { const [a, b] = P(x, y); return `${i ? 'L' : 'M'}${a.toFixed(2)},${(-b).toFixed(2)}`; }).join(' '), { x: 0, y: 0, borderColor: hex(m.c), borderWidth: m.s, borderOpacity: m.glow ? .45 : 1, borderLineCap: LineCapStyle.Round, blendMode: m.glow ? BlendMode.Multiply : BlendMode.Normal });
          continue;
        }
        let plain = true; try { font.encodeText(m.text); } catch { plain = false; }
        const [x, y] = P(m.x, m.y);
        if (plain) { page.drawText(m.text, { x, y, size: m.s, font, color: hex(m.c), rotate: rot, lineHeight: m.s * 1.25 }); continue; }
        // Scripts and emoji the built-in PDF font lacks are placed as a crisp picture of the text.
        const c = h('canvas'), g = c.getContext('2d'), K = 4, f = `${m.s * K}px Nunito, sans-serif`; g.font = f; c.width = Math.ceil(g.measureText(m.text).width) + 8; c.height = Math.ceil(m.s * K * 1.6); g.font = f; g.fillStyle = m.c; g.fillText(m.text, 0, m.s * K * 1.15);
        const im = await doc.embedPng(c.toDataURL()), [bx, by] = P(m.x, m.y + m.s * .45); page.drawImage(im, { x: bx, y: by, width: c.width / K, height: c.height / K, rotate: rot });
      }
    }
    return base = await doc.save();
  }
  const goTo = n => { const p = pages[Math.min(pages.length, Math.max(1, n)) - 1]; ctx.root.scrollTop = p.el.offsetTop - 8; };
  let texts = null;
  async function find(q) {
    if (!texts) { texts = []; for (let i = 1; i <= pdf.numPages; i++) texts.push((await (await pdf.getPage(i)).getTextContent()).items.filter(t => t.str != null)); }
    const hits = []; q = q.toLowerCase();
    texts.forEach((items, pi) => {
      let all = ''; const at = items.map(t => { const s = all.length; all += t.str + (t.hasEOL ? ' ' : ''); return s; }), low = all.toLowerCase();
      for (let i = low.indexOf(q); i >= 0; i = low.indexOf(q, i + q.length)) hits.push({ pi, bits: items.map((t, k) => [t, Math.max(0, i - at[k]), Math.min(t.str.length, i + q.length - at[k])]).filter(([, a, b]) => b > a) });
    });
    return hits;
  }
  async function showHit(x) {
    root.querySelectorAll('.hit').forEach(e => e.remove()); if (!x) return; const p = pages[x.pi], v = (p.page ||= await pdf.getPage(x.pi + 1)).getViewport({ scale: 1 }); goTo(x.pi + 1);
    for (const [t, a, b] of x.bits) {
      const n = t.str.length || 1, [a1, b1, c, d, e, f] = t.transform, len = Math.hypot(a1, b1) || 1, ux = a1 / len, uy = b1 / len, hh = Math.hypot(c, d) || t.height || 1, P = (s, u) => v.convertToViewportPoint(e + ux * s + c / hh * u, f + uy * s + d / hh * u);
      const A = P(t.width * a / n, -hh * .2), B = P(t.width * b / n, hh * .9), L = Math.min(A[0], B[0]), T = Math.min(A[1], B[1]);
      p.el.append(h('div', { class: 'hit', style: `left:${L / v.width * 100}%;top:${T / v.height * 100}%;width:${Math.abs(A[0] - B[0]) / v.width * 100}%;height:${Math.abs(A[1] - B[1]) / v.height * 100}%` }));
      ctx.root.scrollTop = p.el.offsetTop + T * p.k - ctx.root.clientHeight / 3;
    }
  }
  return {
    editable: true, zoom: true, mime: 'application/pdf', pageCount: pdf.numPages, calm: () => stop?.(), goTo, find, showHit,
    setEdit(v) { if (v && locked) { toast('Locked PDFs can be read but not marked up.'); return false; } tool = v ? 'mark' : null; col = 0; v ? bar() : (ctx.tools([]), root.classList.remove('draw')); },
    setZoom(z) { const f = (ctx.root.scrollTop + 1) / ctx.root.scrollHeight; scale = z; relayout(); ctx.root.scrollTop = f * ctx.root.scrollHeight; },
    bytes, close() { io.disconnect(); ctx.root.removeEventListener('scroll', onScroll); removeEventListener('resize', relayout); task.destroy(); },
  };
}
