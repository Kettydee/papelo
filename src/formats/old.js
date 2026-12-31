// Older and open formats: shown as readable text, with a one-tap Word copy for editing.
import { h } from '../ui.js';
import { Buffer } from 'buffer';
import { CFB } from '@e965/xlsx';
import { parseXml, kids } from './para.js';
import { load, resolve } from './zipx.js';
import { clean } from './text.js';
const lines = s => s.replace(/\r\n?|\x0b/g, '\n').split('\n');

async function doc(b) { const { default: WE } = await import('word-extractor'); const d = await new WE().extract(Buffer.from(b)); return lines(d.getBody()); }
function ppt(b) {
  const f = CFB.read(b, { type: 'array' }), e = CFB.find(f, 'PowerPoint Document'); if (!e) throw Error('No slides were found in this file.');
  const d = new Uint8Array(e.content), v = new DataView(d.buffer, d.byteOffset, d.length), out = [], seen = new Set(); let n = 0;
  (function walk(i, end) {
    while (i + 8 <= end) {
      const ver = v.getUint16(i, true) & 15, type = v.getUint16(i + 2, true), len = v.getUint32(i + 4, true), a = i + 8, z = Math.min(a + len, end);
      if (type === 1006 && !seen.has(i)) { out.push('', `Slide ${++n}`); }
      if (type === 4000) out.push(...lines(new TextDecoder('utf-16le').decode(d.subarray(a, z)))); else if (type === 4008) out.push(...lines(new TextDecoder('latin1').decode(d.subarray(a, z))));
      else if (ver === 15 && type !== 1016) walk(a, z);
      i = a + len;
    }
  })(0, d.length); return out.filter(l => l.trim() !== '*');
}
async function odf(b) {
  const z = await load(b), x = parseXml(await z.file('content.xml').async('string')), out = [];
  const txt = n => n.nodeType === 3 ? n.data : n.localName === 's' ? ' '.repeat(+(n.getAttribute('text:c') || 1)) : n.localName === 'tab' ? '\t' : n.localName === 'line-break' ? '\n' : n.localName === 'annotation' ? '' : [...n.childNodes].map(txt).join('');
  (function walk(n) { for (const c of n.children) { if (c.localName === 'p' || c.localName === 'h') out.push(...lines(txt(c))); else if (c.localName !== 'tracked-changes') { if (c.localName === 'page' && out.length) out.push(''); walk(c); } } })(x.documentElement); return out;
}
export function rtf(b) {
  const s = new TextDecoder('latin1').decode(b), cp = new TextDecoder('windows-1252'), st = []; let out = '', skip = false, uc = 1, drop = 0;
  const re = /\\([a-z]+)(-?\d+)? ?|\\'([0-9a-f]{2})|\\([^a-z])|([{}])|[\r\n]+|([^\\{}\r\n]+)/gi; let m, fresh = false;
  while ((m = re.exec(s))) {
    if (m[5] === '{') { st.push([skip, uc]); fresh = true; continue; } if (m[5] === '}') { [skip, uc] = st.pop() || [false, 1]; continue; }
    if (m[4] === '*') { skip = true; continue; }
    if (m[1]) { const w = m[1]; if (fresh && /^(fonttbl|colortbl|stylesheet|info|pict|object|header|footer|headerl|headerr|footerl|footerr|footnote|listtable|themedata)$/.test(w)) skip = true; fresh = false; if (w === 'uc') uc = +m[2]; if (skip) continue;
      if (w === 'par' || w === 'line' || w === 'row' || w === 'sect' || w === 'page') out += '\n'; else if (w === 'tab' || w === 'cell') out += '\t'; else if (w === 'u') { out += String.fromCharCode(+m[2] & 65535); drop = uc; } else out += { emdash: '—', endash: '–', bullet: '•', lquote: '‘', rquote: '’', ldblquote: '“', rdblquote: '”' }[w] || ''; continue; }
    fresh = false; if (skip) continue;
    if (m[3]) { if (drop) drop--; else out += cp.decode(new Uint8Array([parseInt(m[3], 16)])); } else if (m[4]) out += m[4] === '~' ? '\u00a0' : /[\\{}]/.test(m[4]) ? m[4] : ''; else if (m[6]) { const t = m[6]; out += t.slice(drop); drop = Math.max(0, drop - t.length); }
  }
  return out.split('\n');
}
async function epub(ctx) {
  const z = await load(ctx.bytes), box = h('article', { class: 'paper prose' }), urls = [];
  const opf = parseXml(await z.file('META-INF/container.xml').async('string')).getElementsByTagNameNS('*', 'rootfile')[0].getAttribute('full-path'), x = parseXml(await z.file(opf).async('string')), man = {};
  for (const i of x.getElementsByTagNameNS('*', 'item')) man[i.getAttribute('id')] = resolve(opf, decodeURIComponent(i.getAttribute('href')));
  for (const r of x.getElementsByTagNameNS('*', 'itemref')) {
    const p = man[r.getAttribute('idref')], f = p && z.file(p); if (!f) continue; const d = new DOMParser().parseFromString(await f.async('string'), 'text/html');
    for (const im of d.querySelectorAll('img')) { const g = z.file(resolve(p, decodeURIComponent(im.getAttribute('src') || ''))); if (g) { const u = URL.createObjectURL(new Blob([await g.async('uint8array')])); urls.push(u); im.setAttribute('src', u); } else im.remove(); }
    const s = h('section'); s.innerHTML = clean(d.body.innerHTML); box.append(s);
  }
  ctx.root.replaceChildren(box); return { mime: 'application/epub+zip', bytes: () => ctx.bytes, close: () => urls.forEach(u => URL.revokeObjectURL(u)) };
}
export async function open(ctx) {
  if (ctx.ext === 'epub') return epub(ctx);
  let out; try { out = await { doc, dot: doc, ppt, pps: ppt, odt: odf, odp: odf, rtf }[ctx.ext](ctx.bytes); } catch (e) { throw Error(e.message?.startsWith('No slides') ? e.message : 'This older file could not be read.'); }
  while (out.length && !out[0].trim()) out.shift(); while (out.length && !out[out.length - 1].trim()) out.pop();
  ctx.root.replaceChildren(h('div', { class: 'note' }, 'Showing the text only. ', h('button', { class: 'link', onclick: () => ctx.asWord(out) }, 'Edit as a Word copy')), h('pre', { class: 'paper plain' }, out.join('\n') || 'No text was found.'));
  return { mime: 'application/octet-stream', bytes: () => ctx.bytes, close() { } };
}
