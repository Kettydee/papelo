import { h, btn, toast, sheet, copyText } from '../ui.js';
import * as host from '../host.js';
import { shots } from './scan.js';
import { workerUrl } from '../workers.js';
import { findPage, full, straighten, polish } from '../image.js';
let worker = null, lang = null; const scripts = {};
async function reader(l, tell) {
  if (worker && lang === l) return worker; await worker?.terminate(); worker = null; const T = (await import('tesseract.js')).default;
  const path = scripts[l] ||= await workerUrl(['ocr/tesseract-core-simd-lstm.wasm.js', 'ocr/worker.min.js'], l.split('+').map(x => `ocr/${x}.traineddata`));
  worker = await T.createWorker(l, 1, { workerPath: path, workerBlobURL: false, langPath: 'ocr', gzip: false, cacheMethod: 'none', logger: m => m.status === 'recognizing text' && tell(m.progress), errorHandler: e => console.error(e) });
  lang = l; return worker;
}
// Sideways or upside-down pages score badly, so those are turned and read again.
async function best(w, c) {
  let top = (await w.recognize(c)).data;
  for (const t of [1, 3, 2]) { if (top.confidence >= 60) break; const d = (await w.recognize(polish(c, 'photo', t))).data; if (d.confidence > top.confidence) top = d; }
  return top.confidence < 25 ? '' : top.text;
}
// Accepts pictures, or a PDF whose real text is used where it exists.
export async function open(ctx, { canvases, pdf } = {}) {
  const area = h('textarea', { class: 'paper area', 'aria-label': 'Text that was found' }), bar = h('div', { class: 'meter' }, h('i')), say = h('p', { class: 'tip' }, ''); let gone = false;
  const run = async () => {
    let list = canvases, text = []; if (!list && !pdf) { list = await shots(ctx); if (!list.length) return ctx.leave(); list = list.map(c => polish(straighten(c, findPage(c) || full(c)), 'clean')); }
    let doc; if (pdf) { const p = await import('./pages.js'); doc = await p.read(pdf); list = []; for (let i = 1; i <= doc.numPages; i++) { const t = (await (await doc.getPage(i)).getTextContent()).items.map(x => x.str + (x.hasEOL ? '\n' : '')).join(''); list.push(t.trim() ? t : i); } }
    const need = list.filter(x => typeof x !== 'string').length;
    if (need) {
      const l = await sheet({ title: 'Which language?', options: [{ label: 'English', value: 'eng', cls: 'go' }, { label: 'Hindi and English', value: 'hin+eng' }] }); if (!l) return ctx.leave();
      say.textContent = 'Getting ready…'; ctx.root.replaceChildren(h('div', { class: 'wait' }, say, bar)); let n = 0; const tell = f => { bar.firstChild.style.width = Math.round((n + f) / need * 100) + '%'; };
      lang === l && worker && worker.terminate().catch(() => {}); worker = null; const w = await reader(l, tell);
      for (const x of list) { if (gone) return; if (typeof x === 'string') { text.push(x); continue; } say.textContent = need > 1 ? `Reading page ${n + 1} of ${need}` : 'Reading the text…'; const c = typeof x === 'number' ? await (await import('./pages.js')).draw(doc, x, 1700) : x; text.push(await best(w, c)); n++; tell(0); }
    } else text = list;
    doc?.destroy?.(); if (gone) return; area.value = text.join('\n\n').replace(/\n{3,}/g, '\n\n').trim(); if (!area.value) { toast('No text was found in there.'); return ctx.leave(); }
    ctx.root.replaceChildren(area); ctx.dirty(); ctx.tools([btn('copy', 'Copy all', () => copyText(area.value), 'tb'), h('button', { class: 'big', onclick: () => ctx.result('Scanned text.txt', new TextEncoder().encode(area.value)) }, 'Text file'), h('button', { class: 'big go', onclick: async () => ctx.result('Scanned text.docx', await (await import('../formats/word.js')).make(area.value.split('\n'))) }, 'Word file')]);
  };
  run().catch(e => { console.error(e); if (!gone) { toast('The text could not be read. ' + String(e?.message || e || '').slice(0, 120), 7000); ctx.leave(); } });
  return { close() { gone = true; worker?.terminate(); worker = null; lang = null; } };
}
