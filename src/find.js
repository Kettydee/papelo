import { h, btn } from './ui.js';
// Search inside whatever is open. PDFs bring their own search; everything else is searched as shown.
export function finder(root, api, setTools, done) {
  const inp = h('input', { class: 'field', placeholder: 'Find in this file', 'aria-label': 'Find in this file', enterkeyhint: 'search' }), n = h('span', { class: 'fn', role: 'status' }); let hits = [], i = -1, last = '', turn = 0;
  const clear = () => { CSS.highlights?.clear(); api.showHit?.(null); };
  function inPage(q) {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: t => t.parentElement.closest('style,script,textarea') ? 2 : 1 }), ns = [], at = []; let all = '';
    while (w.nextNode()) { at.push(all.length); ns.push(w.currentNode); all += w.currentNode.data; }
    const low = all.toLowerCase(), out = []; if (low.length !== all.length) return out; q = q.toLowerCase(); let k = 0;
    const pos = (x, end) => { while (k < ns.length - 1 && at[k + 1] + (end ? 0 : 0) <= x - (end ? 1 : 0)) k++; return [ns[k], x - at[k]]; };
    for (let j = low.indexOf(q); j >= 0 && out.length < 2000; j = low.indexOf(q, j + q.length)) { const r = new Range(); r.setStart(...pos(j)); r.setEnd(...pos(j + q.length, true)); out.push(r); } return out;
  }
  async function go(d) {
    const q = inp.value.trim(); if (!q) { clear(); hits = []; n.textContent = ''; last = ''; return; }
    if (q !== last) { const t = ++turn; n.textContent = '…'; const f = api.find ? await api.find(q) : inPage(q); if (t !== turn) return; hits = f; i = d < 0 ? 0 : -1; last = q; if (!api.find && window.Highlight) CSS.highlights.set('all', new Highlight(...hits)); }
    if (!hits.length) { n.textContent = 'None'; clear(); return; } i = (i + d + hits.length) % hits.length; n.textContent = `${i + 1}/${hits.length}`;
    if (api.showHit) return api.showHit(hits[i]); if (window.Highlight) CSS.highlights.set('now', new Highlight(hits[i])); hits[i].startContainer.parentElement.scrollIntoView({ block: 'center', inline: 'nearest' });
  }
  let wait; inp.oninput = () => { clearTimeout(wait); wait = setTimeout(() => go(1), 300); }; inp.onkeydown = e => { if (e.key === 'Enter') { clearTimeout(wait); go(1); } };
  setTools([inp, n, btn('up', 'Previous', () => go(-1), 'tb'), btn('down', 'Next', () => go(1), 'tb'), btn('x', 'Close search', () => { turn++; clear(); done(); }, 'tb')]); inp.focus(); return clear;
}
