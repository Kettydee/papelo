import * as XLSX from '@e965/xlsx';
import { h, toast, btn } from '../ui.js';
import { kid, kids, parseXml, xmlOut, R } from './para.js';
import { load, pack, rels } from './zipx.js';
import { workerUrl } from '../workers.js';
export const MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
let script;
async function parse(data, opts) {
  const w = new Worker(await (script ||= workerUrl(['sheetworker.js']))); let t;
  try { return await new Promise((ok, no) => { t = setTimeout(() => no(Error('slow')), 25000); w.onmessage = e => e.data.wb ? ok(e.data.wb) : no(Error(e.data.error)); w.onerror = () => no(Error('damaged')); w.postMessage({ data, opts }); }); } finally { clearTimeout(t); w.terminate(); }
}
const num = s => /^-?(0|[1-9]\d{0,14})(\.\d+)?$/.test(s);

export async function open(ctx) {
  const ext = ctx.ext, text = ['csv', 'tsv'].includes(ext), direct = ['xlsx', 'xlsm'].includes(ext);
  let wb;
  if (!text && ctx.bytes[0] === 0x50 && ctx.bytes[1] === 0x4b) await load(ctx.bytes);      // refuses files that unpack to a huge size
  try { wb = text ? await parse(ctx.text(), { type: 'string', raw: true, FS: ext === 'tsv' ? '\t' : undefined }) : await parse(ctx.bytes, { type: 'array', cellFormula: true, cellDates: false }); }
  catch (e) { throw Error(/password|encrypt/i.test(e.message) ? 'This spreadsheet is password protected, which Papelo cannot open yet.' : e.message === 'slow' ? 'This spreadsheet is damaged or too big to open here.' : 'This spreadsheet could not be read.'); }
  if (ext === 'ods') {                                   // the reader leaves &amp; in ODS sheet names
    const old = wb.SheetNames; wb.SheetNames = old.map(n => n.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&'));
    wb.Sheets = Object.fromEntries(old.map((n, i) => [wb.SheetNames[i], wb.Sheets[n]]));
  }
  const edits = {}; let cur = wb.SheetNames[0], rows = 100, editing = false, sel = null;
  const grid = h('div', { class: 'gridbox' }), tabs = h('div', { class: 'tabs' }), at = h('b', { class: 'addr' }, '–'), inp = h('input', { class: 'field', placeholder: 'Tap a cell, then type here', 'aria-label': 'Cell value', autocomplete: 'off' });
  const bar = h('div', { class: 'fbar', hidden: true }, at, inp, btn('save', 'Put into cell', () => { commit(); move(1); }));
  bar.lastChild.innerHTML = '✓';
  ctx.root.replaceChildren(h('div', { class: 'sheetview' }, bar, grid, tabs));

  const show = c => !c ? '' : c.f && (c.v == null || c.v === '') ? '=' + c.f : c.w ?? (c.v == null ? '' : String(c.v));
  function draw() {
    const ws = wb.Sheets[cur] || {}, rg = XLSX.utils.decode_range(ws['!ref'] || 'A1'), nR = Math.max(rg.e.r + 1 + (editing ? 20 : 0), editing ? 30 : 1), nC = Math.min(Math.max(rg.e.c + 1 + (editing ? 3 : 0), editing ? 8 : 1), 200), last = Math.min(nR, rows);
    const skip = new Set(), span = {};
    for (const m of ws['!merges'] || []) { span[XLSX.utils.encode_cell(m.s)] = m; for (let r = m.s.r; r <= Math.min(m.e.r, last); r++) for (let c = m.s.c; c <= m.e.c; c++) if (r !== m.s.r || c !== m.s.c) skip.add(XLSX.utils.encode_cell({ r, c })); }
    const t = h('table', { class: 'grid' }), hr = h('tr', {}, h('th')); for (let c = 0; c < nC; c++) hr.append(h('th', {}, XLSX.utils.encode_col(c))); t.append(h('thead', {}, hr));
    const tb = h('tbody');
    for (let r = 0; r < last; r++) {
      const tr = h('tr', {}, h('th', {}, r + 1));
      for (let c = 0; c < nC; c++) {
        const a = XLSX.utils.encode_cell({ r, c }); if (skip.has(a)) continue;
        const cell = ws[a], m = span[a], td = h('td', { 'data-a': a, class: cell?.t === 'n' ? 'n' : null, colspan: m && m.e.c - m.s.c + 1, rowspan: m && m.e.r - m.s.r + 1 }); td.textContent = show(cell); tr.append(td);
      }
      tb.append(tr);
    }
    t.append(tb); grid.replaceChildren(t);
    if (last < nR) grid.append(h('button', { class: 'big soft', onclick: () => { rows += 300; draw(); } }, `Show more rows (${last} of ${nR})`));
    tabs.hidden = wb.SheetNames.length < 2;
    tabs.replaceChildren(...wb.SheetNames.map(n => h('button', { class: n === cur ? 'on' : '', onclick: () => { commit(); cur = n; rows = 100; sel = null; at.textContent = '–'; inp.value = ''; draw(); } }, n)));
    if (sel) grid.querySelector(`[data-a="${sel}"]`)?.classList.add('sel');
  }
  const raw = c => !c ? '' : c.f ? '=' + c.f : c.t === 'n' && c.w && num(c.w) ? c.w : c.t === 'n' && !/[dmyhs]/i.test(c.z || '') ? String(c.v) : show(c);
  function select(a) { commit(); grid.querySelector('.sel')?.classList.remove('sel'); sel = a; at.textContent = a; inp.value = raw(wb.Sheets[cur][a]); const td = grid.querySelector(`[data-a="${a}"]`); td?.classList.add('sel'); td?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); if (editing) inp.focus({ preventScroll: true }); }
  function move(d) { const p = sel && XLSX.utils.decode_cell(sel); if (p) { p.r += d; const n = XLSX.utils.encode_cell(p); if (grid.querySelector(`[data-a="${n}"]`)) select(n); } }
  function commit() {
    if (!sel || !editing) return; const ws = wb.Sheets[cur], old = ws[sel], v = inp.value; if (v === raw(old)) return;
    if (direct && old?.F) return toast('That cell belongs to an array formula, so it was left alone.');
    if (v === '') delete ws[sel];
    else if (!text && v[0] === '=' && v.length > 1) ws[sel] = { ...old, t: 'str', f: v.slice(1), v: '', w: v };
    else if (!text && num(v)) { ws[sel] = { ...old, t: 'n', v: +v }; delete ws[sel].f; delete ws[sel].w; if (ws[sel].z) try { ws[sel].w = XLSX.SSF.format(ws[sel].z, +v); } catch { /* keep the plain number */ } }
    else { ws[sel] = { ...old, t: 's', v, w: v }; delete ws[sel].f; delete ws[sel].r; delete ws[sel].h; }
    const rg = XLSX.utils.decode_range(ws['!ref'] || 'A1'), p = XLSX.utils.decode_cell(sel); rg.e.r = Math.max(rg.e.r, p.r); rg.e.c = Math.max(rg.e.c, p.c); rg.s.r = Math.min(rg.s.r, p.r); rg.s.c = Math.min(rg.s.c, p.c); ws['!ref'] = XLSX.utils.encode_range(rg);
    (edits[cur] ||= {})[sel] = v; const td = grid.querySelector(`[data-a="${sel}"]`); if (td) { td.textContent = show(ws[sel]); td.className = 'sel' + (ws[sel]?.t === 'n' ? ' n' : ''); } ctx.dirty();
    if (!text && Object.values(ws).some(c => c?.f) && !commit.told) { commit.told = 1; toast('Totals from formulas refresh when you open the file in Excel or Sheets.', 4500); }
  }
  grid.addEventListener('click', e => { const td = e.target.closest('td'); if (td) editing ? select(td.dataset.a) : td.textContent && toast(td.dataset.a + ': ' + td.textContent, 5000); });
  inp.addEventListener('input', () => sel && ctx.dirty());
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') { commit(); move(1); } });

  // Changes only the edited cells inside the original workbook, so styles, charts and widths survive.
  async function patch() {
    const z = await load(ctx.bytes), wp = Object.values(await rels(z, '', parseXml)).find(r => r.type === 'officeDocument')?.path || 'xl/workbook.xml';
    const wx = parseXml(await z.file(wp).async('string')), rel = await rels(z, wp, parseXml);
    for (const [name, cells] of Object.entries(edits)) {
      const s = kids(kid(wx.documentElement, 'sheets')).find(x => x.getAttribute('name') === name), path = rel[s.getAttributeNS(R, 'id')].path;
      const d = parseXml(await z.file(path).async('string')), sd = kid(d.documentElement, 'sheetData'), mk = n => d.createElementNS(NS, sd.prefix ? sd.prefix + ':' + n : n);
      unshare(d, sd, cells);
      for (const [a, v] of Object.entries(cells)) {
        const p = XLSX.utils.decode_cell(a);
        let row = kids(sd).find(r => +r.getAttribute('r') === p.r + 1);
        if (!row) { row = mk('row'); row.setAttribute('r', p.r + 1); sd.insertBefore(row, kids(sd).find(r => +r.getAttribute('r') > p.r + 1) || null); }
        let c = kids(row).find(x => x.getAttribute('r') === a);
        if (!c) { c = mk('c'); c.setAttribute('r', a); row.insertBefore(c, kids(row).find(x => x.getAttribute('r') && XLSX.utils.decode_cell(x.getAttribute('r')).c > p.c) || null); row.removeAttribute('spans'); }
        c.replaceChildren(); c.removeAttribute('t'); c.removeAttribute('cm'); c.removeAttribute('vm'); if (v === '') continue;
        if (v[0] === '=' && v.length > 1) { const f = mk('f'); f.textContent = v.slice(1); c.append(f); }
        else if (num(v)) { const n = mk('v'); n.textContent = v; c.append(n); }
        else { c.setAttribute('t', 'inlineStr'); const i = mk('is'), t = mk('t'); t.textContent = v; t.setAttribute('xml:space', 'preserve'); i.append(t); c.append(i); }
      }
      const dim = kid(d.documentElement, 'dimension'); if (dim) dim.setAttribute('ref', wb.Sheets[name]['!ref']);
      z.file(path, xmlOut(d));
    }
    let cp = kid(wx.documentElement, 'calcPr');
    if (!cp) { cp = wx.createElementNS(NS, 'calcPr'); const after = ['definedNames', 'externalReferences', 'functionGroups', 'sheets'].map(n => kid(wx.documentElement, n)).find(Boolean); after.after(cp); }
    cp.setAttribute('fullCalcOnLoad', '1'); z.file(wp, xmlOut(wx));
    const cc = Object.entries(rel).find(([, r]) => r.type === 'calcChain');
    if (cc) {
      z.remove(cc[1].path); const rp = wp.replace(/([^/]+)$/, '_rels/$1.rels'), rx = parseXml(await z.file(rp).async('string')); kids(rx.documentElement).find(r => r.getAttribute('Id') === cc[0]).remove(); z.file(rp, xmlOut(rx));
      const ct = parseXml(await z.file('[Content_Types].xml').async('string')); kids(ct.documentElement).filter(o => o.getAttribute('PartName') === '/' + cc[1].path).forEach(o => o.remove()); z.file('[Content_Types].xml', xmlOut(ct));
    }
    return pack(z);
  }
  // Excel stores a copied-down formula once and points other cells at it. Spell those out before changing the first one.
  function unshare(d, sd, cells) {
    const fs = [...sd.getElementsByTagNameNS(NS, 'f')].filter(f => f.getAttribute('t') === 'shared'), ids = new Set(fs.filter(f => f.parentNode.getAttribute('r') in cells && f.hasAttribute('ref')).map(f => f.getAttribute('si')));
    if (!ids.size) return; const orig = XLSX.read(ctx.bytes, { type: 'array', cellFormula: true });
    const name = Object.keys(edits).find(n => edits[n] === cells);
    for (const f of fs) if (ids.has(f.getAttribute('si'))) { const t = orig.Sheets[name][f.parentNode.getAttribute('r')]?.f; if (t) { f.textContent = t;['t', 'ref', 'si'].forEach(k => f.removeAttribute(k)); } }
  }
  draw();
  const setEdit = v => { commit(); editing = v; bar.hidden = !v; if (!v) sel = null; draw(); };
  if (ctx.editing) setEdit(true);
  return {
    editable: true, mime: text ? 'text/csv' : MIME, saveExt: text || direct ? null : 'xlsx', setEdit,
    async bytes() {
      commit(); if (!Object.keys(edits).length) return direct || text ? ctx.bytes : XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
      if (text) return ctx.encode(XLSX.utils.sheet_to_csv(wb.Sheets[cur], { FS: ext === 'tsv' ? '\t' : ',' }) + '\n');
      return direct ? patch() : new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }));
    }, close() { },
  };
}
export function make() { const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['']]), 'Sheet1'); return new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' })); }
