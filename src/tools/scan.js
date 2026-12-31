import { h, btn, toast, sheet, icon } from '../ui.js';
import * as host from '../host.js';
import { toCanvas, findPage, full, straighten, polish, jpg } from '../image.js';
const LOOKS = [['clean', 'Clean'], ['photo', 'Photo'], ['grey', 'Grey'], ['ink', 'Ink']];
const redo = p => { p.out = polish(straighten(p.src, p.q), p.look, p.turns); return p; };
export async function shots(ctx, how) {                     // pictures from the camera or the gallery, as canvases
  how ||= await sheet({ title: 'Where is the picture?', menu: true, options: [{ label: 'Take a photo', value: 'cam', icon: 'cam' }, { label: 'Choose a picture', value: 'pic', icon: 'pic' }] });
  if (!how) return []; const fs = how === 'cam' ? [await host.camera()].filter(Boolean) : await host.pick(true), out = [];
  for (const f of fs) out.push(await toCanvas(await host.read(f))); return out;
}
export async function open(ctx, { how, plain } = {}) {
  const pages = []; let at = null;
  async function add(from) {
    try {
      const cs = await shots(ctx, from); if (!cs.length) return; ctx.busy(true); await new Promise(r => setTimeout(r, 30));
      for (const c of cs) { const q = plain ? null : findPage(c); pages.push(redo({ src: c, q: q || full(c), look: plain ? 'photo' : 'clean', turns: 0 })); }
      ctx.dirty(); ctx.busy(false); !plain && cs.length === 1 ? edit(pages[pages.length - 1]) : list();
    } catch (e) { ctx.busy(false); toast(e.message); }
  }
  function list() {
    at = null; const grid = h('div', { class: 'thumbs' });
    pages.forEach((p, i) => {
      const mv = d => { pages.splice(i + d, 0, pages.splice(i, 1)[0]); list(); }, c = h('canvas'); c.width = 320; c.height = Math.round(320 * p.out.height / p.out.width); c.getContext('2d').drawImage(p.out, 0, 0, c.width, c.height);
      grid.append(h('div', { class: 'th' }, h('button', { class: 'pic', 'aria-label': `Edit page ${i + 1}`, onclick: () => edit(p) }, c), h('div', { class: 'thb' }, i ? btn('left', 'Move earlier', () => mv(-1)) : h('i'), h('b', {}, i + 1), i < pages.length - 1 ? btn('right', 'Move later', () => mv(1)) : btn('trash', 'Remove page', () => { pages.splice(i, 1); list(); }))));
    });
    ctx.root.replaceChildren(pages.length ? grid : h('p', { class: 'empty' }, plain ? 'Pick some photos to turn into a PDF.' : 'Put the page on a darker surface and take a photo.'));
    ctx.tools([btn('cam', 'Take a photo', () => add('cam'), 'tb'), btn('pic', 'Choose pictures', () => add('pic'), 'tb'), ...(pages.length ? [btn('letters', 'Read text', () => ctx.tool('ocr', { canvases: pages.map(p => p.out) }), 'tb'), h('button', { class: 'big go', onclick: save }, 'Make PDF')] : [])]);
  }
  function edit(p) {
    at = p; const box = h('div', { class: 'crop' }), c = h('canvas'), svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), poly = document.createElementNS(svg.namespaceURI, 'polygon');
    const k = Math.min(1, 1100 / Math.max(p.src.width, p.src.height)); c.width = p.src.width * k; c.height = p.src.height * k; c.getContext('2d').drawImage(p.src, 0, 0, c.width, c.height);
    svg.setAttribute('viewBox', `0 0 ${p.src.width} ${p.src.height}`); svg.append(poly); box.append(c, svg); box.style.aspectRatio = `${p.src.width}/${p.src.height}`; box.style.setProperty('--r', p.src.width / p.src.height);
    const hs = p.q.map((_, i) => { const e = h('button', { class: 'knob', 'aria-label': 'Corner ' + (i + 1) }); e.onpointerdown = ev => { ev.preventDefault(); e.setPointerCapture(ev.pointerId); e.on = 1; }; e.onpointermove = ev => { if (!e.on) return; const r = box.getBoundingClientRect(); p.q[i] = [Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)) * p.src.width, Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height)) * p.src.height]; draw(); }; e.onpointerup = e.onpointercancel = () => { e.on = 0; show(); }; box.append(e); return e; });
    const draw = () => { poly.setAttribute('points', p.q.map(x => x.join()).join(' ')); hs.forEach((e, i) => { e.style.left = p.q[i][0] / p.src.width * 100 + '%'; e.style.top = p.q[i][1] / p.src.height * 100 + '%'; }); };
    const prev = h('div', { class: 'result' }), show = () => { redo(p); p.out.className = 'out'; prev.replaceChildren(p.out); ctx.dirty(); };
    const bar = () => ctx.tools([...LOOKS.map(([v, l]) => h('button', { class: 'chip' + (p.look === v ? ' on' : ''), onclick: () => { p.look = v; show(); bar(); } }, l)), btn('rotate', 'Turn page', () => { p.turns = (p.turns + 1) % 4; show(); }, 'tb'), h('button', { class: 'big go', onclick: list }, 'Done')]);
    ctx.root.replaceChildren(h('p', { class: 'tip' }, 'Drag the corners to fit the page.'), box, h('p', { class: 'tip' }, 'Result'), prev); draw(); show(); bar();
  }
  async function save() {
    ctx.busy(true); await new Promise(r => setTimeout(r, 30)); const { PDFDocument } = await import('pdf-lib'), d = await PDFDocument.create();
    for (const p of pages) { const im = await d.embedJpg(await jpg(p.out)), W = p.out.width > p.out.height ? 842 : 595, H = W * p.out.height / p.out.width; d.addPage([W, H]).drawImage(im, { x: 0, y: 0, width: W, height: H }); }
    ctx.busy(false); const t = new Date(), n = `${plain ? 'Photos' : 'Scan'} ${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}.pdf`; ctx.result(n, await d.save());
  }
  list(); add(how); return { back: () => at && pages.length ? (list(), true) : false, close() { } };
}
