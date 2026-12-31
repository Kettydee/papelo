// Draws slides from the PowerPoint XML: text, pictures, tables, simple shapes. Text is edited right on the slide.
import { h } from '../ui.js';
import { ParaEditor, D, R, kid, kids, parseXml, xmlOut, formatBar, pasteText } from './para.js';
import { load, pack, rels, imageUrl } from './zipx.js';
const px = v => (+v || 0) / 9525;
const at = (e, ...path) => path.reduce((x, n) => x && kid(x, n), e);

export async function open(ctx) {
  const zip = await load(ctx.bytes), cache = {};
  const part = async p => cache[p] ||= { path: p, doc: parseXml(await zip.file(p).async('string')), rel: await rels(zip, p, parseXml) };
  if (!zip.file('ppt/presentation.xml')) throw Error('No slides were found in this file.');
  const pres = await part('ppt/presentation.xml'), sz = at(pres.doc.documentElement, 'sldSz'), SW = px(sz?.getAttribute('cx') || 9144000), SH = px(sz?.getAttribute('cy') || 6858000);
  const urls = {}, url = async p => p in urls ? urls[p] : (urls[p] = await imageUrl(zip, p));
  const ofType = (p, t) => Object.values(p.rel).find(r => r.type === t)?.path;
  const slides = [];
  for (const s of kids(at(pres.doc.documentElement, 'sldIdLst'))) {
    const p = pres.rel[s.getAttributeNS(R, 'id')]?.path; if (!p || !zip.file(p)) continue;
    const sl = await part(p), lay = ofType(sl, 'slideLayout') && await part(ofType(sl, 'slideLayout')), mas = lay && ofType(lay, 'slideMaster') && await part(ofType(lay, 'slideMaster'));
    const th = mas && ofType(mas, 'theme') && await part(ofType(mas, 'theme'));
    slides.push({ sl, lay, mas, th, eds: [] });
  }
  if (!slides.length) throw Error('This presentation has no slides.');
  const root = h('div', { class: 'slides' }), touched = new Set();
  let editing = !!ctx.editing;

  function color(fill, S) {
    const c = fill && [...fill.children].find(x => ['srgbClr', 'schemeClr', 'sysClr', 'prstClr'].includes(x.localName)); if (!c) return null;
    let hex = c.getAttribute('val');
    if (c.localName === 'sysClr') hex = c.getAttribute('lastClr') || 'FFFFFF';
    if (c.localName === 'prstClr') return hex;
    if (c.localName === 'schemeClr') {
      const map = at(S.mas?.doc.documentElement, 'clrMap'), k = map?.getAttribute(hex) || hex;
      const t = at(S.th?.doc.documentElement, 'themeElements', 'clrScheme', k)?.children[0];
      hex = t ? t.getAttribute('lastClr') || t.getAttribute('val') : '000000';
    }
    let [r, g, b] = [0, 2, 4].map(i => parseInt(hex.substr(i, 2), 16) / 255), a = 1;
    for (const m of c.children) {
      const v = +m.getAttribute('val') / 1e5;
      if (m.localName === 'alpha') a = v;
      if (m.localName === 'shade') [r, g, b] = [r, g, b].map(x => x * v);
      if (m.localName === 'tint') [r, g, b] = [r, g, b].map(x => 1 - (1 - x) * v);
      if (m.localName === 'lumMod' || m.localName === 'lumOff') {
        const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn, s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
        const hue = !d ? 0 : mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
        const L = Math.min(1, Math.max(0, m.localName === 'lumMod' ? l * v : l + v)), C = (1 - Math.abs(2 * L - 1)) * s;
        [r, g, b] = [0, 8, 4].map(n => { const k = (n + hue * 2) % 12; return L - (C / 2) * Math.max(-1, Math.min(k - 3, 9 - k, 1)); });
      }
    }
    return `rgba(${[r, g, b].map(x => Math.round(x * 255)).join()},${a})`;
  }
  async function paint(pr, S, owner) {
    if (!pr || kid(pr, 'noFill')) return kid(pr, 'noFill') ? 'none' : null;
    if (kid(pr, 'solidFill')) return color(kid(pr, 'solidFill'), S);
    const g = kid(pr, 'gradFill');
    if (g) { const st = kids(kid(g, 'gsLst')).map(x => `${color(x, S)} ${x.getAttribute('pos') / 1000}%`); return `linear-gradient(${(+(kid(g, 'lin')?.getAttribute('ang') || 0)) / 60000 + 90}deg,${st})`; }
    const b = at(pr, 'blipFill', 'blip'), u = b && await url(owner.rel[b.getAttributeNS(R, 'embed')]?.path);
    return u ? `url(${u}) center/100% 100%` : null;
  }
  const ph = sp => { const p = sp && [...sp.children].find(c => /^nv/.test(c.localName)); return at(p, 'nvPr', 'ph'); };
  function match(P, want) {
    if (!P || !want) return null;
    const type = want.getAttribute('type') || 'body', idx = want.getAttribute('idx');
    const all = kids(at(P.doc.documentElement, 'cSld', 'spTree'), 'sp').filter(s => ph(s)), t = s => ph(s).getAttribute('type') || 'body';
    const norm = x => ({ ctrTitle: 'title', subTitle: 'body', obj: 'body' }[x] || x);
    return (idx && all.find(s => ph(s).getAttribute('idx') === idx)) || all.find(s => t(s) === type) || all.find(s => norm(t(s)) === norm(type));
  }
  async function shape(sp, S, owner, box, live) {
    const kind = sp.localName;
    if (kind === 'grpSp') {
      const x = at(sp, 'grpSpPr', 'xfrm'), g = h('div', { class: 'sh' });
      if (x) {
        const o = kid(x, 'off'), e = kid(x, 'ext'), co = kid(x, 'chOff'), ce = kid(x, 'chExt');
        const sx = e && ce && +ce.getAttribute('cx') ? e.getAttribute('cx') / ce.getAttribute('cx') : 1, sy = e && ce && +ce.getAttribute('cy') ? e.getAttribute('cy') / ce.getAttribute('cy') : 1;
        g.style.cssText = `left:${px(o?.getAttribute('x')) - px(co?.getAttribute('x')) * sx}px;top:${px(o?.getAttribute('y')) - px(co?.getAttribute('y')) * sy}px;transform-origin:0 0;transform:scale(${sx},${sy})`;
      }
      box.append(g); for (const c of kids(sp)) await shape(c, S, owner, g, live); return;
    }
    if (!['sp', 'pic', 'cxnSp', 'graphicFrame'].includes(kind)) return;
    const holder = ph(sp); if (holder && !live) return;                       // empty prompts on layouts stay hidden
    if (holder && ['dt', 'ftr', 'sldNum'].includes(holder.getAttribute('type')) && !sp.textContent.trim()) return;
    const inh = holder ? [match(S.lay, holder), match(S.mas, holder)].filter(Boolean) : [];
    const pr = kid(sp, 'spPr'), x = kid(sp, 'xfrm') || [sp, ...inh].map(s => at(s, 'spPr', 'xfrm')).find(Boolean);
    const o = kid(x, 'off'), e = kid(x, 'ext'); if (!o || !e) return;
    const w = px(e.getAttribute('cx')), hh = px(e.getAttribute('cy')), el = h('div', { class: 'sh' });
    el.style.cssText = `left:${px(o.getAttribute('x'))}px;top:${px(o.getAttribute('y'))}px;width:${w}px;height:${hh}px;`;
    const tf = (x.getAttribute('rot') ? `rotate(${x.getAttribute('rot') / 60000}deg)` : ''); if (tf) el.style.transform = tf;
    box.append(el);
    if (kind === 'pic') {
      const b = at(sp, 'blipFill', 'blip'), u = b && await url(owner.rel[b.getAttributeNS(R, 'embed')]?.path), c = at(sp, 'blipFill', 'srcRect');
      if (!u) { el.classList.add('miss'); el.textContent = 'picture'; return; }
      const im = h('img', { src: u, alt: at(sp, 'nvPicPr', 'cNvPr')?.getAttribute('descr') || '' }), q = k => +(c?.getAttribute(k) || 0) / 1e5;
      const cw = 1 - q('l') - q('r'), ch = 1 - q('t') - q('b');
      im.style.cssText = `position:absolute;max-width:none;width:${100 / cw}%;height:${100 / ch}%;left:${-q('l') / cw * 100}%;top:${-q('t') / ch * 100}%`;
      el.style.overflow = 'hidden'; el.append(im); return;
    }
    if (kind === 'graphicFrame') {
      const t = at(sp, 'graphic', 'graphicData', 'tbl');
      if (!t) { el.classList.add('miss'); el.textContent = 'chart or diagram'; return; }
      const cols = kids(kid(t, 'tblGrid')).map(c => px(c.getAttribute('w'))), tb = h('table', { class: 'pt' }), head = at(t, 'tblPr')?.getAttribute('firstRow') === '1';
      tb.append(h('colgroup', {}, cols.map(c => h('col', { style: `width:${c}px` }))));
      for (const [ri, tr] of kids(t, 'tr').entries()) {
        const r = h('tr', { style: `height:${px(tr.getAttribute('h'))}px` });
        for (const tc of kids(tr, 'tc')) {
          if (tc.getAttribute('hMerge') || tc.getAttribute('vMerge')) continue;
          const td = h('td', { colspan: tc.getAttribute('gridSpan'), rowspan: tc.getAttribute('rowSpan') }), f = await paint(kid(tc, 'tcPr'), S, owner);
          if (f && f !== 'none') td.style.background = f; else if (head && ri === 0) { td.style.background = color(parseXml(`<a:x xmlns:a="${D}"><a:schemeClr val="accent1"/></a:x>`).documentElement, S); td.style.color = '#fff'; }
          text(kid(tc, 'txBody'), td, S, [], 'other', live); r.append(td);
        }
        tb.append(r);
      }
      el.style.height = 'auto'; el.append(tb); return;
    }
    const geo = [pr, ...inh.map(s => kid(s, 'spPr'))].map(p => at(p, 'prstGeom')?.getAttribute('prst')).find(Boolean);
    let bg = null; for (const p of [pr, ...inh.map(s => kid(s, 'spPr'))]) if ((bg = await paint(p, S, owner))) break;
    const ref = at(sp, 'style', 'fillRef'); if (!bg && ref && ref.getAttribute('idx') !== '0') bg = color(ref, S);
    if (bg && bg !== 'none') el.style.background = bg;
    const ln = kid(pr, 'ln'), lref = at(sp, 'style', 'lnRef');
    const lc = kid(ln, 'noFill') ? null : color(kid(ln, 'solidFill'), S) || (lref && lref.getAttribute('idx') !== '0' ? color(lref, S) : null), lw = Math.max(1, px(ln?.getAttribute('w') || 9525));
    if (kind === 'cxnSp' || geo === 'line') {
      const up = !!x.getAttribute('flipV') !== !!x.getAttribute('flipH'), s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), l = document.createElementNS(s.namespaceURI, 'line');
      s.setAttribute('style', 'width:100%;height:100%;overflow:visible;position:absolute'); for (const [k, v] of Object.entries({ x1: 0, y1: up ? hh : 0, x2: w, y2: up ? 0 : hh, stroke: lc || '#888', 'stroke-width': lw })) l.setAttribute(k, v);
      s.append(l); el.append(s); return;
    }
    if (lc) el.style.border = `${lw}px solid ${lc}`;
    if (geo === 'ellipse') el.style.borderRadius = '50%'; if (/^round/.test(geo || '')) el.style.borderRadius = Math.min(w, hh) * .167 + 'px';
    const tri = { triangle: '50% 0,100% 100%,0 100%', rtTriangle: '0 0,100% 100%,0 100%', diamond: '50% 0,100% 50%,50% 100%,0 50%', homePlate: '0 0,80% 0,100% 50%,80% 100%,0 100%', chevron: '0 0,80% 0,100% 50%,80% 100%,0 100%,20% 50%', rightArrow: '0 25%,60% 25%,60% 0,100% 50%,60% 100%,60% 75%,0 75%', parallelogram: '20% 0,100% 0,80% 100%,0 100%', hexagon: '20% 0,80% 0,100% 50%,80% 100%,20% 100%,0 50%' }[geo];
    if (tri) el.style.clipPath = `polygon(${tri})`;
    const tx = kid(sp, 'txBody'); if (tx) {
      const ty = holder ? holder.getAttribute('type') || 'body' : 'other', fr = color(at(sp, 'style', 'fontRef'), S); if (fr) el.style.color = fr;
      text(tx, el, S, inh.map(s => kid(s, 'txBody')), /itle$/.test(ty) && ty !== 'subTitle' ? 'title' : ty === 'other' ? 'other' : 'body', live);
    }
  }
  function text(tx, el, S, inh, cls, live) {
    if (!tx) return;
    const bodies = [tx, ...inh].filter(Boolean).map(b => kid(b, 'bodyPr')), get = k => bodies.map(b => b?.getAttribute(k)).find(v => v != null);
    const st = at(S.mas?.doc.documentElement, 'txStyles', { title: 'titleStyle', body: 'bodyStyle', other: 'otherStyle' }[cls]);
    const lists = [...[tx, ...inh].filter(Boolean).map(b => kid(b, 'lstStyle')), st, at(pres.doc.documentElement, 'defaultTextStyle')].filter(Boolean);
    const lvl = p => +(kid(p, 'pPr')?.getAttribute('lvl') || 0) + 1, chain = p => [kid(p, 'pPr'), ...lists.map(l => kid(l, `lvl${lvl(p)}pPr`))].filter(Boolean);
    const scale = +(kid(bodies[0], 'normAutofit')?.getAttribute('fontScale') || 1e5) / 1e5;
    const rp = (p, pr, f) => { for (const r of [pr, ...chain(p).map(c => kid(c, 'defRPr'))]) { const v = r && f(r); if (v != null) return v; } return null; };
    const face = v => !v ? null : v.startsWith('+') ? at(S.th?.doc.documentElement, 'themeElements', 'fontScheme', v[2] === 'j' || v.startsWith('+mj') ? 'majorFont' : 'minorFont', 'latin')?.getAttribute('typeface') : v;
    const look = (s, p, pr) => {
      s.style.fontSize = (rp(p, pr, r => r.getAttribute('sz')) || 1800) / 100 * 96 / 72 * scale + 'px';
      const c = rp(p, pr, r => color(kid(r, 'solidFill'), S)); if (c) s.style.color = c;
      const f = face(rp(p, pr, r => kid(r, 'latin')?.getAttribute('typeface'))); if (f) s.style.fontFamily = `"${f.replace(/["\\;]/g, '')}", Nunito, sans-serif`;
    };
    const ed = new ParaEditor('slide', {
      style: (s, pr, p) => { look(s, p, pr); if (!pr?.hasAttribute('b') && rp(p, null, r => r.getAttribute('b')) === '1') s.classList.add('inhb'); },
      block(d, p) {
        const c = chain(p), v = k => c.map(x => x.getAttribute(k)).find(y => y != null);
        look(d, p, null); d.style.textAlign = { ctr: 'center', r: 'right', just: 'justify' }[v('algn')] || 'left';
        const bu = c.find(x => ['buNone', 'buChar', 'buAutoNum'].some(n => kid(x, n)));
        d.style.marginLeft = px(v('marL')) + 'px';
        if (bu && !kid(bu, 'buNone') && d.textContent.trim()) { d.classList.add('bu'); d.dataset.bu = kid(bu, 'buChar') ? (/[\u2022\u25cf\u2013\u2014\-•]/.test(kid(bu, 'buChar').getAttribute('char')) ? kid(bu, 'buChar').getAttribute('char') : '•') : '–'; }
      },
    });
    const t = h('div', { class: 'tx' }), an = get('anchor'), ins = (k, d) => px(get(k) ?? d);
    if (el.tagName === 'TD') t.style.padding = '4px 7px';
    else t.style.cssText = `position:absolute;inset:0;display:flex;flex-direction:column;justify-content:${{ ctr: 'center', b: 'flex-end' }[an] || 'flex-start'};padding:${ins('tIns', 45720)}px ${ins('rIns', 91440)}px ${ins('bIns', 45720)}px ${ins('lIns', 91440)}px`;
    const inner = h('div', { class: 'ti' }); if (get('wrap') === 'none') inner.style.whiteSpace = 'pre';
    ed.blocks(tx, inner); t.append(inner); el.append(t);
    if (live) {
      inner.dataset.live = ''; inner.contentEditable = editing; pasteText(inner);
      inner.addEventListener('input', () => { touched.add(S); ctx.dirty(); }); S.eds.push([ed, tx, inner]);
    }
  }
  async function draw() {
    root.replaceChildren(); ctx.root.replaceChildren(root);
    for (const [i, S] of slides.entries()) {
      S.eds = []; const pg = h('div', { class: 'slide', style: `width:${SW}px;height:${SH}px`, 'aria-label': 'Slide ' + (i + 1) }); root.append(pg);
      for (const P of [S.sl, S.lay, S.mas]) {
        const b = at(P?.doc.documentElement, 'cSld', 'bg'); if (!b) continue;
        const c = await paint(kid(b, 'bgPr'), S, P) || color(kid(b, 'bgRef'), S); if (c && c !== 'none') pg.style.background = c; break;
      }
      const hide = P => P?.doc.documentElement.getAttribute('showMasterSp') === '0';
      if (!hide(S.sl) && !hide(S.lay)) for (const s of kids(at(S.mas?.doc.documentElement, 'cSld', 'spTree'))) await shape(s, S, S.mas, pg, false);
      if (!hide(S.sl)) for (const s of kids(at(S.lay?.doc.documentElement, 'cSld', 'spTree'))) await shape(s, S, S.lay, pg, false);
      for (const s of kids(at(S.sl.doc.documentElement, 'cSld', 'spTree'))) await shape(s, S, S.sl, pg, true);
    }
    ctx.fit(root, SW + 24);
  }
  const apply = () => { for (const S of touched) { S.eds.forEach(([e, tx, el]) => e.sync(tx, el)); zip.file(S.sl.path, xmlOut(S.sl.doc)); } };
  await draw();
  const setEdit = async v => {
    editing = v; if (!v) { apply(); await draw(); }
    root.querySelectorAll('[data-live]').forEach(e => { e.contentEditable = v; });
    document.execCommand('styleWithCSS', false, false); ctx.tools(v ? formatBar(root) : []);
  };
  if (editing) await setEdit(true);
  return {
    editable: true, zoom: true, mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', setEdit,
    async bytes() { apply(); const b = touched.size ? await pack(zip) : ctx.bytes; if (touched.size) await draw(); return b; },
    close() { Object.values(urls).forEach(u => u && URL.revokeObjectURL(u)); },
  };
}
