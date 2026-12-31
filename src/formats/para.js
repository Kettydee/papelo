// Editable paragraphs for Word (w:) and PowerPoint (a:) XML.
// Untouched paragraphs are left exactly as they were; edited ones are rebuilt from their original runs.
import { h } from '../ui.js';
export const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
export const D = 'http://schemas.openxmlformats.org/drawingml/2006/main';
export const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
export const kids = (e, name) => e ? [...e.children].filter(c => !name || c.localName === name) : [];
export const kid = (e, name) => kids(e, name)[0];
export const parseXml = s => {
  const d = new DOMParser().parseFromString(s, 'application/xml');
  if (d.getElementsByTagName('parsererror').length) throw Error('This file looks damaged.');
  return d;
};
export const xmlOut = d => { const s = new XMLSerializer().serializeToString(d); return s.startsWith('<?xml') ? s : '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' + s; };

const on = e => !!e && !['0', 'false', 'none', 'off'].includes(e.getAttributeNS(W, 'val') ?? '1');
const word = {
  ns: W, pre: 'w:',
  flags: pr => ({ b: on(kid(pr, 'b')), i: on(kid(pr, 'i')), u: !!kid(pr, 'u') && kid(pr, 'u').getAttributeNS(W, 'val') !== 'none' }),
  setFlags(pr, f, was) {
    const order = ['rStyle','rFonts','b','bCs','i','iCs','caps','smallCaps','strike','dstrike','outline','shadow','emboss','imprint','noProof','snapToGrid','vanish','webHidden','color','spacing','w','kern','position','sz','szCs','highlight','u'];
    for (const k of ['b', 'i', 'u']) {
      if (f[k] === was[k]) continue;
      kid(pr, k)?.remove();
      const e = pr.ownerDocument.createElementNS(W, 'w:' + k);
      if (k === 'u') e.setAttributeNS(W, 'w:val', f[k] ? 'single' : 'none'); else if (!f[k]) e.setAttributeNS(W, 'w:val', '0');
      const at = order.indexOf(k);
      pr.insertBefore(e, kids(pr).find(c => { const o = order.indexOf(c.localName); return o < 0 || o > at; }) || null);
    }
  },
  plain: r => kids(r).every(c => ['rPr', 't', 'tab', 'br', 'cr', 'noBreakHyphen', 'lastRenderedPageBreak'].includes(c.localName) && !(c.localName === 'br' && c.getAttributeNS(W, 'type'))),
  text: r => kids(r).map(c => ({ t: c.textContent, tab: '\t', br: '\n', cr: '\n', noBreakHyphen: '\u2011' }[c.localName] || '')).join(''),
  runs(doc, pr, text) {
    const r = doc.createElementNS(W, 'w:r'); if (pr && pr.children.length) r.append(pr);
    for (const s of text.split(/([\t\n])/)) {
      if (!s) continue;
      const e = doc.createElementNS(W, s === '\t' ? 'w:tab' : s === '\n' ? 'w:br' : 'w:t');
      if (s !== '\t' && s !== '\n') { e.textContent = s; e.setAttribute('xml:space', 'preserve'); }
      r.append(e);
    }
    return [r];
  },
};
const slide = {
  ns: D, pre: 'a:',
  flags: pr => ({ b: ['1', 'true'].includes(pr?.getAttribute('b')), i: ['1', 'true'].includes(pr?.getAttribute('i')), u: !!pr?.getAttribute('u') && pr.getAttribute('u') !== 'none' }),
  setFlags(pr, f, was) { for (const k of ['b', 'i', 'u']) if (f[k] !== was[k]) pr.setAttribute(k, k === 'u' ? (f.u ? 'sng' : 'none') : f[k] ? '1' : '0'); },
  plain: () => true,
  text: r => kid(r, 't')?.textContent || '',
  runs(doc, pr, text) {
    return text.split(/(\n)/).filter(Boolean).map(s => {
      const r = doc.createElementNS(D, s === '\n' ? 'a:br' : 'a:r');
      if (pr) r.append(pr.cloneNode(true));
      if (s !== '\n') { const t = doc.createElementNS(D, 'a:t'); t.textContent = s; r.append(t); }
      return r;
    });
  },
};
const MARKS = ['bookmarkStart', 'bookmarkEnd', 'commentRangeStart', 'commentRangeEnd', 'proofErr', 'permStart', 'permEnd'];

export class ParaEditor {
  constructor(kind, opts = {}) { this.a = kind === 'word' ? word : slide; this.o = opts; this.x = []; this.was = new Map(); }
  id(node) { return this.x.push(node) - 1; }
  para(p) {
    const el = h('div', { class: 'para', 'data-p': this.id(p) });
    for (const c of kids(p)) {
      if (c.localName === 'pPr' || c.localName === 'endParaRPr') continue;
      if (c.localName === 'r' && this.a.plain(c)) {
        const pr = kid(c, 'rPr'), f = this.a.flags(pr), s = h('span', { 'data-r': this.id(c) });
        let inner = document.createTextNode(this.a.text(c));
        if (!inner.data) continue;
        for (const k of ['u', 'i', 'b']) if (f[k]) inner = h(k, {}, inner);
        s.append(inner); this.o.style?.(s, pr, p); el.append(s);
      } else if (c.localName === 'br' && this.a === slide) el.append('\n');
      else {
        const s = h('span', { 'data-a': this.id(c), contenteditable: 'false', class: 'atom' }, MARKS.includes(c.localName) ? null : (this.o.atom?.(c) || c.textContent));
        if (MARKS.includes(c.localName)) s.hidden = true;
        el.append(s);
      }
    }
    if (!el.textContent && !el.querySelector('img')) el.append(h('br'));
    this.o.block?.(el, p);
    this.was.set(+el.dataset.p, el.innerHTML + '|' + (el.dataset.style || ''));
    return el;
  }
  blocks(box, el) {
    const seq = [];
    for (const c of kids(box)) {
      if (['tcPr', 'sectPr', 'bodyPr', 'lstStyle'].includes(c.localName)) continue;
      let b;
      if (c.localName === 'p') b = this.para(c);
      else if (c.localName === 'tbl') {
        b = h('table', { 'data-t': this.id(c), class: 'wt' });
        for (const tr of kids(c, 'tr')) {
          const row = h('tr');
          for (const tc of kids(tr, 'tc')) {
            const span = kid(kid(tc, 'tcPr'), 'gridSpan')?.getAttributeNS(W, 'val');
            const td = h('td', { 'data-c': this.id(tc), colspan: span }); this.blocks(tc, td); row.append(td);
          }
          b.append(row);
        }
      } else {
        b = h('div', { 'data-o': this.id(c), contenteditable: 'false', class: 'opaque' }, MARKS.includes(c.localName) ? null : c.textContent.slice(0, 400));
        if (MARKS.includes(c.localName)) b.hidden = true;
      }
      seq.push(c); el.append(b);
    }
    (this.seq ||= new Map()).set(box, seq);
  }
  sync(box, el) {
    const seq = this.seq.get(box), out = [], used = new Set();
    let last = seq.find(n => n.localName === 'p');
    const fresh = (src, node) => {
      const p = box.ownerDocument.createElementNS(this.a.ns, this.a.pre + 'p');
      const pr = src && kid(src, 'pPr'); if (pr) { const c = pr.cloneNode(true); kid(c, 'sectPr')?.remove(); p.append(c); }
      this.fill(p, node, src); return p;
    };
    for (const n of [...el.childNodes]) {
      if (n.nodeType === 3 ? !n.data.trim() : n.nodeName === 'BR') continue;
      const ds = n.dataset || {};
      if (ds.t != null || ds.o != null) {
        const x = this.x[ds.t ?? ds.o]; if (used.has(x)) continue; used.add(x);
        n.querySelectorAll('[data-c]').forEach(td => td.parentNode.closest('table') === n && this.sync(this.x[td.dataset.c], td));
        out.push(x);
      } else if (ds.p != null && !used.has(this.x[ds.p])) {
        const p = this.x[ds.p]; used.add(p); last = p;
        if (this.was.get(+ds.p) !== n.innerHTML + '|' + (ds.style || '')) this.fill(p, n, p);
        out.push(p);
      } else out.push(fresh(ds.p != null ? this.x[ds.p] : last, n));
    }
    for (const n of seq) if (MARKS.includes(n.localName) && !out.includes(n)) out.push(n);
    if (!out.some(n => n.localName === 'p')) out.push(fresh(last, h('div')));
    // Word needs a cell to end with a paragraph.
    if (box.localName === 'tc' && this.a === word && out[out.length - 1].localName !== 'p') out.push(fresh(last, h('div')));
    if (out.length !== seq.length || out.some((n, i) => n !== seq[i])) {
      const tail = kids(box).find(c => c.localName === 'sectPr') || null;
      seq.forEach(n => n.remove()); out.forEach(n => box.insertBefore(n, tail));
      this.seq.set(box, out);
    }
  }
  fill(p, el, src) {
    const doc = p.ownerDocument, first = kids(src || p, 'r')[0], toks = [], endPr = kid(src || p, 'endParaRPr');
    const marks = p === src ? kids(p).filter(c => MARKS.includes(c.localName)) : [];
    const walk = (n, base, f) => {
      if (n.nodeType === 3) { if (n.data) toks.push({ s: n.data.replace(/\u200b/g, ''), base, ...f }); return; }
      if (n.nodeName === 'BR') { toks.push({ s: '\n', base, ...f, br: 1 }); return; }
      if (n.dataset?.a != null) { toks.push({ atom: this.x[n.dataset.a] }); return; }
      const g = { ...f }, w = n.style?.fontWeight;
      if (/^(B|STRONG)$/.test(n.nodeName) || w === 'bold' || +w >= 600) g.b = true; else if (w === 'normal' || +w === 400) g.b = false;
      if (/^(I|EM)$/.test(n.nodeName) || n.style?.fontStyle === 'italic') g.i = true; else if (n.style?.fontStyle === 'normal') g.i = false;
      if (n.nodeName === 'U' || n.style?.textDecorationLine === 'underline' || n.style?.textDecoration === 'underline') g.u = true;
      n.childNodes.forEach(c => walk(c, n.dataset?.r != null ? this.x[n.dataset.r] : base, g));
    };
    el.childNodes.forEach(c => walk(c, null, { b: false, i: false, u: false }));
    if (toks.length && toks[toks.length - 1].br) toks.pop();
    const out = [], usedAtoms = new Set();
    for (let i = 0; i < toks.length; i++) {
      const t = toks[i];
      if (t.atom) { out.push(usedAtoms.has(t.atom) ? t.atom.cloneNode(true) : t.atom); usedAtoms.add(t.atom); continue; }
      while (toks[i + 1] && !toks[i + 1].atom && ['base', 'b', 'i', 'u'].every(k => toks[i + 1][k] === t[k])) t.s += toks[++i].s;
      const from = t.base || first; let pr = kid(from, 'rPr');
      pr = pr ? pr.cloneNode(true) : doc.createElementNS(this.a.ns, this.a.pre + 'rPr');
      this.a.setFlags(pr, t, this.a.flags(pr));
      out.push(...this.a.runs(doc, pr, t.s));
    }
    for (const m of marks) if (!usedAtoms.has(m)) out.push(m);
    const keepEnd = endPr && (p === src ? endPr : endPr.cloneNode(true));
    kids(p).forEach(c => c.localName !== 'pPr' && c.remove());
    p.append(...out); if (keepEnd) p.append(keepEnd);
    if (el.dataset?.style != null) this.o.setStyle?.(p, el.dataset.style);
  }
}
export function formatBar(root, extra = []) {
  const b = (label, cmd, cls) => h('button', { class: 'tb ' + cls, 'aria-label': cmd, onpointerdown: e => e.preventDefault(), onclick: () => document.execCommand(cmd) }, label);
  return [b('B', 'bold', 'fb'), b('I', 'italic', 'fi'), b('U', 'underline', 'fu'), ...extra,
    h('button', { class: 'tb', 'aria-label': 'undo', onpointerdown: e => e.preventDefault(), onclick: () => document.execCommand('undo') }, '↶')];
}
export function pasteText(root) {
  root.addEventListener('paste', e => { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain')); });
  root.addEventListener('drop', e => e.preventDefault());
}
