// "Files" tab: every document on the phone, with search, sorting, folders and stars.
import { h, btn, toast, sheet, size, icon } from './ui.js';
import * as host from './host.js';
import { buddy } from './buddy.js';
export function files({ store, tile, extOf, kindOf, openFile, when }) {
  const box = document.getElementById('files'), KIND = [['all', 'All'], ['star', 'Starred'], ['pdf', 'PDF'], ['word', 'Word'], ['sheet', 'Excel'], ['slides', 'Slides'], ['other', 'Other']];
  const OLD = { doc: 'word', dot: 'word', odt: 'word', rtf: 'word', ppt: 'slides', pps: 'slides', odp: 'slides' }; let all = null, kind = 'all', sort = store.get('sort', 'date'), dir = null, folders = store.get('folders', false), shown = 100, loading = false;
  const q = h('input', { class: 'field', type: 'search', placeholder: 'Search your files', 'aria-label': 'Search your files', oninput: () => { shown = 100; list(); } }), chips = h('div', { class: 'chips' }), out = h('div', { class: 'list' });
  const stars = () => store.get('stars', {}), seen = () => Object.fromEntries(store.get('recent', []).map(r => [r.uri, r.at])), group = n => { const e = extOf(n); return OLD[e] || (['pdf', 'word', 'sheet', 'slides'].includes(kindOf[e]) ? kindOf[e] : 'other'); };
  const star = f => { const s = stars(), on = !s[f.uri]; on ? s[f.uri] = { name: f.name, uri: f.uri, size: f.size, at: f.at || Date.now(), dir: f.dir || '' } : delete s[f.uri]; store.set('stars', s); toast(on ? 'Starred' : 'Star removed'); return on; };
  async function menu(f) {
    const mine = !!f.dir, v = await sheet({ title: f.name, body: f.dir || '', menu: true, options: [{ label: stars()[f.uri] ? 'Remove star' : 'Star', value: 'star', icon: 'star' }, { label: 'Share', value: 'share', icon: 'share' }, mine && { label: 'Rename', value: 'name', icon: 'edit' }, mine && { label: 'Delete', value: 'del', icon: 'trash', cls: 'bad' }].filter(Boolean) });
    if (v === 'star') star(f);
    if (v === 'share') { const d = host.reopen(f.uri); if (!d) return toast('That file has moved or been deleted.'); try { await host.share(f.name, 'application/octet-stream', await host.read(d)); } catch (e) { toast(e.message); } }
    if (v === 'name') {
      const e = extOf(f.name), n = await sheet({ title: 'Rename', input: { value: e ? f.name.slice(0, -e.length - 1) : f.name }, options: [{ label: 'Rename', value: true, cls: 'go' }] }); if (!n?.trim()) return;
      if (/[\\/:*?"<>|\x00-\x1f]/.test(n)) return toast('Names cannot contain \\ / : * ? " < > |'); const r = await host.rename(f.uri, n.trim() + (e ? '.' + f.name.slice(-e.length) : '')); if (r !== 'ok') return toast(r === 'exists' ? 'A file with that name is already there.' : 'That file could not be renamed.'); forget(f.uri); toast('Renamed'); await load();
    }
    if (v === 'del') { const y = await sheet({ title: 'Delete this file?', body: `${f.name} will be removed from your phone. This cannot be undone.`, options: [{ label: 'Delete', value: 1, cls: 'bad' }, { label: 'Keep it', value: null }] }); if (!y) return; if (await host.remove(f.uri)) { forget(f.uri); toast('Deleted'); await load(); } else toast('That file could not be deleted.'); }
    list();
  }
  const forget = u => { const s = stars(); delete s[u]; store.set('stars', s); store.set('recent', store.get('recent', []).filter(r => r.uri !== u)); };
  const row = f => h('div', { class: 'rw' }, h('button', { class: 'row', onclick: () => openFile(f.uri) }, tile(f.name), h('span', { class: 'nm two' }, f.name, h('small', {}, [when(f.at), size(f.size)].filter(Boolean).join(' · '))), stars()[f.uri] ? h('span', { class: 'st', html: icon('star') }) : null), btn('more', 'More for ' + f.name, () => menu(f)));
  function list() {
    chips.replaceChildren(...KIND.map(([k, l]) => h('button', { class: 'chip' + (k === kind ? ' on' : ''), 'aria-pressed': String(k === kind), onclick: () => { kind = k; dir = null; shown = 100; list(); } }, l)));
    const s = stars(), v = seen(), t = q.value.trim().toLowerCase(), ok = host.hasAccess(); let l = kind === 'star' ? Object.values(s).map(x => (all || []).find(f => f.uri === x.uri) || x) : all || [];
    if (kind !== 'all' && kind !== 'star') l = l.filter(f => group(f.name) === kind); if (t) l = l.filter(f => f.name.toLowerCase().includes(t));
    l = [...l].sort({ date: (a, b) => b.at - a.at, name: (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }), size: (a, b) => b.size - a.size, seen: (a, b) => (v[b.uri] || 0) - (v[a.uri] || 0) }[sort]);
    if (!ok && kind !== 'star') { out.replaceChildren(h('div', { class: 'ask' }, h('span', { html: buddy('wink', 'up') }), h('p', {}, 'Let Papelo list the documents on your phone? They stay on your phone, and you can switch this off in Settings.'), h('button', { class: 'big go', onclick: host.askAccess }, 'Show my files'))); return; }
    if (loading && !all) { out.replaceChildren(h('p', { class: 'empty' }, 'Looking for documents…')); return; }
    if (folders && kind !== 'star' && !t) {
      if (dir == null) { const m = {}; l.forEach(f => { (m[f.dir] ||= []).push(f); }); out.replaceChildren(...Object.keys(m).sort().map(d => h('button', { class: 'row', onclick: () => { dir = d; list(); } }, h('span', { class: 'tile', html: icon('folder') }), h('span', { class: 'nm two' }, d.split('/').pop() || d, h('small', {}, d)), h('small', {}, m[d].length)))); if (l.length) return; }
      else l = l.filter(f => f.dir === dir);
    }
    const head = dir != null ? [h('button', { class: 'row', onclick: up }, h('span', { class: 'tile', html: icon('back') }), h('span', { class: 'nm' }, dir.split('/').pop()))] : [];
    out.replaceChildren(...head, ...l.slice(0, shown).map(row), ...(l.length > shown ? [h('button', { class: 'big soft', onclick: () => { shown += 200; list(); } }, `Show more (${l.length - shown} left)`)] : []), ...(l.length ? [] : [h('div', { class: 'nobody', html: buddy('sleepy', 'down') }), h('p', { class: 'empty' }, kind === 'star' ? 'Nothing starred yet. Use the ⋮ menu on a file.' : t ? 'No file with that name.' : 'No documents here.')]));
  }
  const up = () => { if (dir == null) return false; dir = null; list(); return true; };
  async function load() { if (!host.hasAccess()) { all = null; return list(); } loading = true; list(); all = await host.list() || []; loading = false; list(); }
  box.append(h('header', {}, h('h1', {}, 'Files'), h('span', {}, btn('folder', 'Folders or one list', () => { folders = !folders; store.set('folders', folders); dir = null; list(); toast(folders ? 'Grouped by folder' : 'One list'); }), btn('down', 'Sort', async () => { const v = await sheet({ title: 'Sort by', options: [['date', 'Newest'], ['seen', 'Last opened'], ['name', 'Name'], ['size', 'Biggest']].map(([value, label]) => ({ value, label, cls: value === sort ? 'go' : '' })) }); if (v) { sort = v; store.set('sort', v); list(); } }))), q, chips, out);
  host.onAccessChange(() => { if (document.body.dataset.at === 'files' && host.hasAccess() !== !!all) load(); });
  return { show: load, up, star, isStar: u => !!stars()[u], menu };
}
