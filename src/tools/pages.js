// PDF page tools: arrange, split, merge, shrink, and turn into pictures.
import { h, btn, toast, sheet, size } from '../ui.js';
import * as host from '../host.js';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { jpg } from '../image.js';
import { readyPdf } from '../workers.js';
const stem = n => n.replace(/\.[^.]+$/, '');
export async function read(bytes) {
  await readyPdf(pdfjs);
  try { return await pdfjs.getDocument({ data: bytes.slice(), isEvalSupported: false, useWorkerFetch: false, cMapUrl: 'cmaps/', cMapPacked: true, standardFontDataUrl: 'fonts/' }).promise; }
  catch (e) { throw Error(e.name === 'PasswordException' ? 'That PDF is locked, so its pages cannot be changed.' : 'That PDF could not be opened.'); }
}
export async function draw(doc, n, px, extra = 0) {
  const p = await doc.getPage(n), v0 = p.getViewport({ scale: 1 }), v = p.getViewport({ scale: px / Math.max(v0.width, v0.height), rotation: (p.rotate + extra) % 360 }), c = document.createElement('canvas'); c.width = Math.round(v.width); c.height = Math.round(v.height);
  await p.render({ canvasContext: c.getContext('2d'), viewport: v, background: '#fff' }).promise; return c;
}
const pickPdf = async many => { const out = []; for (const f of await host.pick(many)) out.push({ name: f.name, bytes: await host.read(f) }); return out; };

async function arrange(ctx, file) {
  const doc = await read(file.bytes), ps = Array.from({ length: doc.numPages }, (_, i) => ({ n: i + 1, turn: 0, on: false })); let changed = false;
  const grid = h('div', { class: 'thumbs' }); ctx.root.replaceChildren(h('p', { class: 'tip' }, 'Tap pages to select them.'), grid);
  const io = new IntersectionObserver(es => es.forEach(async e => { const p = e.target.page; if (e.isIntersecting && p.drawn !== p.turn) { const t = p.turn; p.drawn = t; const c = await draw(doc, p.n, 340, t); if (p.turn === t) { p.cv = c; e.target.replaceChildren(c); } } }), { rootMargin: '400px' });
  function show() {
    io.disconnect(); grid.replaceChildren(...ps.map((p, i) => { const b = h('button', { class: 'pic' + (p.on ? ' on' : ''), 'aria-pressed': String(p.on), 'aria-label': 'Page ' + p.n, onclick: () => { p.on = !p.on; b.classList.toggle('on', p.on); b.setAttribute('aria-pressed', p.on); bar(); } }, p.cv && p.drawn === p.turn ? p.cv : null); b.page = p; if (!p.cv || p.drawn !== p.turn) p.drawn = null; io.observe(b); return h('div', { class: 'th' }, b, h('div', { class: 'thb' }, h('b', {}, i + 1))); })); bar();
  }
  const sel = () => ps.filter(p => p.on), touch = () => { changed = true; ctx.dirty(); show(); };
  const move = d => { const l = d < 0 ? ps : [...ps].reverse(); for (const p of l.filter(x => x.on)) { const i = ps.indexOf(p), q = ps[i + d]; if (q && !q.on) [ps[i], ps[i + d]] = [q, p]; } touch(); };
  async function build(list, name) {
    ctx.busy(true); try { const { PDFDocument, degrees } = await import('pdf-lib'), src = await PDFDocument.load(file.bytes), out = await PDFDocument.create(); (await out.copyPages(src, list.map(p => p.n - 1))).forEach((g, i) => { if (list[i].turn) g.setRotation(degrees((g.getRotation().angle + list[i].turn) % 360)); out.addPage(g); }); const b = await out.save(); ctx.busy(false); ctx.result(name, b); } catch (e) { console.error(e); ctx.busy(false); toast('Those pages could not be saved.'); }
  }
  function bar() {
    const n = sel().length;
    ctx.tools(n ? [btn('left', 'Move earlier', () => move(-1), 'tb'), btn('right', 'Move later', () => move(1), 'tb'), btn('rotate', 'Turn pages', () => { sel().forEach(p => { p.turn = (p.turn + 90) % 360; }); touch(); }, 'tb'), btn('trash', 'Remove pages', () => { if (n === ps.length) return toast('Keep at least one page.'); sel().forEach(p => ps.splice(ps.indexOf(p), 1)); touch(); }, 'tb'), h('button', { class: 'big go', onclick: () => build(sel(), `${stem(file.name)} (${n} page${n > 1 ? 's' : ''}).pdf`) }, `Split out ${n}`)]
      : changed ? [h('button', { class: 'big go', onclick: () => build(ps, `${stem(file.name)} (arranged).pdf`) }, 'Finish')] : []);
  }
  show(); return { close() { io.disconnect(); doc.destroy(); } };
}
async function merge(ctx) {
  const fs = []; const list = h('div', { class: 'list' }); ctx.root.replaceChildren(list);
  const add = async () => { for (const f of await pickPdf(true)) { if (f.bytes[0] !== 0x25) toast(f.name + ' is not a PDF.'); else fs.push(f); } show(); };
  function show() {
    list.replaceChildren(...(fs.length ? fs.map((f, i) => h('div', { class: 'rw' }, h('div', { class: 'row' }, ctx.tile(f.name), h('span', { class: 'nm' }, f.name)), i ? btn('up', 'Move up ' + f.name, () => { fs.splice(i - 1, 0, fs.splice(i, 1)[0]); show(); }) : null, btn('x', 'Remove ' + f.name, () => { fs.splice(i, 1); show(); }))) : [h('p', { class: 'empty' }, 'Add two or more PDFs. They join in the order shown.')]));
    ctx.tools([h('button', { class: 'big', onclick: add }, '+ Add PDFs'), fs.length > 1 && h('button', { class: 'big go', onclick: go }, 'Merge')].filter(Boolean));
  }
  async function go() {
    ctx.busy(true); const { PDFDocument } = await import('pdf-lib'), out = await PDFDocument.create();
    for (const f of fs) try { const d = await PDFDocument.load(f.bytes); (await out.copyPages(d, d.getPageIndices())).forEach(p => out.addPage(p)); } catch { ctx.busy(false); return toast(f.name + ' is locked or damaged.'); }
    const b = await out.save(); ctx.busy(false); ctx.result('Merged.pdf', b);
  }
  show(); add(); return { close() { } };
}
async function shrink(ctx, file) {
  const q = await sheet({ title: 'Make this PDF smaller', body: 'Pages become pictures, so text can no longer be selected.', options: [{ label: 'Good quality', value: [1650, .68], cls: 'go' }, { label: 'Smallest size', value: [1100, .5] }] }); if (!q) return ctx.leave();
  const doc = await read(file.bytes); ctx.busy(true); const { PDFDocument } = await import('pdf-lib'), out = await PDFDocument.create();
  for (let i = 1; i <= doc.numPages; i++) { const v = (await doc.getPage(i)).getViewport({ scale: 1 }), im = await out.embedJpg(await jpg(await draw(doc, i, q[0]), q[1])); out.addPage([v.width, v.height]).drawImage(im, { x: 0, y: 0, width: v.width, height: v.height }); }
  const b = await out.save(); doc.destroy(); ctx.busy(false);
  if (b.length > file.bytes.length * .95) { toast('This PDF is already about as small as it gets.', 4500); return ctx.leave(); }
  toast(`${size(file.bytes.length)} → ${size(b.length)}`, 5000); ctx.result(`${stem(file.name)} (small).pdf`, b, true);
}
async function pictures(ctx, file) {
  const doc = await read(file.bytes); ctx.busy(true); const { JSZip, pack } = await import('../formats/zipx.js'), z = new JSZip(), wide = String(doc.numPages).length; let one;
  for (let i = 1; i <= doc.numPages; i++) { one = await jpg(await draw(doc, i, 2000), .88); z.file(`Page ${String(i).padStart(wide, '0')}.jpg`, one); }
  const n = doc.numPages; doc.destroy(); const b = n > 1 ? await pack(z) : one; ctx.busy(false); ctx.result(stem(file.name) + (n > 1 ? ' (pictures).zip' : '.jpg'), b);
}
export async function open(ctx, { job, file } = {}) {
  if (job === 'merge') return merge(ctx);
  if (!file) { [file] = await pickPdf(false); if (!file) throw Error(''); if (file.bytes[0] !== 0x25) throw Error('Please choose a PDF.'); }
  if (job === 'arrange') return arrange(ctx, file);
  (job === 'shrink' ? shrink : pictures)(ctx, file).catch(e => { ctx.busy(false); toast(e.message || 'That did not work.'); ctx.leave(); }); return { close() { } };
}
