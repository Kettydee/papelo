import { renderAsync } from 'docx-preview';
import { h, toast } from '../ui.js';
import { ParaEditor, W, D, R, kid, kids, parseXml, xmlOut, formatBar, pasteText } from './para.js';
import { load, pack, rels, imageUrl, JSZip } from './zipx.js';
export const MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export async function open(ctx) {
  const zip = await load(ctx.bytes);
  const main = Object.values(await rels(zip, '', parseXml).catch(() => ({}))).find(r => r.type === 'officeDocument')?.path || 'word/document.xml';
  if (!zip.file(main)) throw Error('This Word file has no readable text inside.');
  const doc = parseXml(await zip.file(main).async('string')), body = kid(doc.documentElement, 'body');
  const rel = await rels(zip, main, parseXml), urls = {};
  const styles = {}, sf = zip.file(Object.values(rel).find(r => r.type === 'styles')?.path || '-');
  if (sf) for (const s of kids(parseXml(await sf.async('string')).documentElement, 'style')) styles[s.getAttributeNS(W, 'styleId')] = (kid(s, 'name')?.getAttributeNS(W, 'val') || '').toLowerCase();
  const heads = [1, 2, 3].map(n => Object.keys(styles).find(k => styles[k] === 'heading ' + n));
  let current = ctx.bytes, ed, root;

  async function show() {
    ctx.root.replaceChildren();
    const box = h('div', { class: 'docx' }); ctx.root.append(box);
    await renderAsync(current, box, null, { inWrapper: true, ignoreLastRenderedPageBreak: true, renderAltChunks: false, useBase64URL: false, experimental: true });
    // Word's bullets use a private symbol font that phones do not have.
    box.querySelectorAll('style').forEach(s => { if (/[\uf000-\uf0ff]|\\f0[0-9a-f]{2}/i.test(s.textContent)) s.textContent = s.textContent.replace(/[\uf000-\uf0ff]|\\f0[0-9a-f]{2}/gi, '•').replace(/(font-family:\s*)(Symbol|Wingdings)/gi, '$1sans-serif'); });
    box.addEventListener('click', e => { const a = e.target.closest('a'); if (a && !a.getAttribute('href')?.startsWith('#')) { e.preventDefault(); toast(a.href, 5000); } });
    const page = box.querySelector('section'); if (page) ctx.fit(box, page.offsetWidth);
  }
  async function edit() {
    for (const [id, r] of Object.entries(rel)) if (r.type === 'image' && !urls[id]) urls[id] = await imageUrl(zip, r.path);
    ed = new ParaEditor('word', {
      block(el, p) {
        const pr = kid(p, 'pPr'), st = kid(pr, 'pStyle')?.getAttributeNS(W, 'val') || '', nm = styles[st] || '';
        const m = nm.match(/^heading (\d)/); if (m || nm === 'title') el.classList.add('h' + Math.min(m ? +m[1] : 1, 3));
        if (kid(pr, 'numPr') || /^list/.test(nm)) el.classList.add('li');
        const j = kid(pr, 'jc')?.getAttributeNS(W, 'val'); if (j) el.style.textAlign = { center: 'center', right: 'right', end: 'right', both: 'justify' }[j] || '';
      },
      style(s, pr) {
        const c = kid(pr, 'color')?.getAttributeNS(W, 'val'); if (/^[0-9a-f]{6}$/i.test(c || '') && c !== '000000') s.style.color = '#' + c;
      },
      atom(c) {
        const b = c.getElementsByTagNameNS(D, 'blip')[0], u = b && urls[b.getAttributeNS(R, 'embed')];
        return u ? h('img', { src: u, alt: 'picture' }) : b ? '[picture]' : c.textContent;
      },
      setStyle(p, id) {
        let pr = kid(p, 'pPr'); if (!pr) { pr = doc.createElementNS(W, 'w:pPr'); p.prepend(pr); }
        kid(pr, 'pStyle')?.remove();
        if (id) { const s = doc.createElementNS(W, 'w:pStyle'); s.setAttributeNS(W, 'w:val', id); pr.prepend(s); }
      },
    });
    root = h('div', { class: 'paper wedit', contenteditable: 'true', spellcheck: 'false', role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Document text' });
    ed.blocks(body, root); pasteText(root); root.addEventListener('input', ctx.dirty);
    ctx.root.replaceChildren(root); ctx.fit(null);
    const heading = () => {
      const el = getSelection().anchorNode?.parentElement?.closest('.para'); if (!el || !root.contains(el)) return toast('Tap a line first');
      const lv = [1, 2, 3].find(n => el.classList.contains('h' + n)) || 0; let nx = lv + 1; while (nx <= 3 && !heads[nx - 1]) nx++; if (nx > 3) nx = 0;
      el.classList.remove('h1', 'h2', 'h3'); if (nx) el.classList.add('h' + nx);
      el.dataset.style = nx ? heads[nx - 1] : ''; ctx.dirty();
    };
    ctx.tools(formatBar(root, heads.some(Boolean) ? [h('button', { class: 'tb', 'aria-label': 'Heading size', onpointerdown: e => e.preventDefault(), onclick: heading }, 'H')] : []));
    document.execCommand('styleWithCSS', false, false); document.execCommand('defaultParagraphSeparator', false, 'div');
  }
  async function bytes() {
    if (ed) { ed.sync(body, root); zip.file(main, xmlOut(doc)); current = await pack(zip); if (root.isConnected) await edit(); }
    return current;
  }
  if (ctx.editing) await edit(); else await show();
  return {
    editable: true, zoom: true, mime: MIME,
    async setEdit(v) { if (v) return edit(); if (ed) { ed.sync(body, root); zip.file(main, xmlOut(doc)); current = await pack(zip); ed = null; } ctx.tools([]); await show(); },
    bytes, close() { Object.values(urls).forEach(u => u && URL.revokeObjectURL(u)); },
  };
}
const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
export async function make(paragraphs = ['']) {
  const z = new JSZip(), e = s => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c])).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, '');
  z.file('[Content_Types].xml', X + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>');
  z.file('_rels/.rels', X + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="word/document.xml"/></Relationships>`);
  z.file('word/_rels/document.xml.rels', X + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}/styles" Target="styles.xml"/></Relationships>`);
  const hd = (n, s) => `<w:style w:type="paragraph" w:styleId="Heading${n}"><w:name w:val="heading ${n}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="80"/><w:outlineLvl w:val="${n - 1}"/></w:pPr><w:rPr><w:b/><w:sz w:val="${s}"/></w:rPr></w:style>`;
  z.file('word/styles.xml', X + `<w:styles xmlns:w="${W}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="22"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>${hd(1, 36)}${hd(2, 28)}${hd(3, 24)}</w:styles>`);
  z.file('word/document.xml', X + `<w:document xmlns:w="${W}" xmlns:r="${R}"><w:body>${paragraphs.map(p => p ? `<w:p><w:r><w:t xml:space="preserve">${e(p)}</w:t></w:r></w:p>` : '<w:p/>').join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`);
  return pack(z);
}
