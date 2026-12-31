import { h, btn, icon, size, toast, sheet } from '../ui.js';
import { load, JSZip, pack } from './zipx.js';
let script = null;
export async function open(ctx) {
  const isZip = ctx.bytes[0] === 0x50 && ctx.bytes[1] === 0x4b; let zip, arc, items = [], dir = '';
  if (isZip) zip = await load(ctx.bytes, Infinity);   // listing unpacks nothing; big files inside are refused one by one
  else {
    const { Archive } = await import('libarchive.js'); const { workerUrl } = await import('../workers.js'), home = JSON.stringify(new URL('libarchive/worker-bundle.js', location.href).href);
    script ||= await workerUrl(['libarchive/worker-bundle.js'], ['libarchive/libarchive.wasm'], s => s.replaceAll('import.meta.url', home)); Archive.init({ workerUrl: script });
    try {
      arc = await Archive.open(new File([ctx.bytes], ctx.name));
      if (await arc.hasEncryptedData()) { const p = await sheet({ title: 'This archive is locked', input: { type: 'password', placeholder: 'Password' }, options: [{ label: 'Open', value: true }] }); if (p == null) throw 0; await arc.usePassword(p); }
      items = (await arc.getFilesArray()).map(f => ({ path: f.path + f.file.name, size: f.file.size, get: async () => new Uint8Array(await (await f.file.extract()).arrayBuffer()) }));
    } catch (e) { throw Error('This archive could not be opened.'); }
  }
  const scan = () => { if (zip) { items = []; zip.forEach((p, f) => { if (!f.dir) items.push({ path: p, size: f._data?.uncompressedSize, get: () => f.async('uint8array') }); }); } };
  const list = h('div', { class: 'list' }); ctx.root.replaceChildren(list); let editing = false;
  const get = async it => { if (it.size > 4e8) throw Error('That file is too big to open here.'); try { return await it.get(); } catch { throw Error('That file could not be unpacked.'); } };
  function draw() {
    scan(); list.replaceChildren(); const folders = new Map(), files = [];
    for (const it of items) { if (!it.path.startsWith(dir)) continue; const rest = it.path.slice(dir.length), i = rest.indexOf('/'); i >= 0 ? folders.set(rest.slice(0, i), (folders.get(rest.slice(0, i)) || 0) + 1) : files.push([rest, it]); }
    if (dir) list.append(h('button', { class: 'row', onclick: up }, h('span', { class: 'tile', html: icon('back') }), h('span', { class: 'nm' }, dir)));
    for (const [n, c] of [...folders].sort()) list.append(h('button', { class: 'row', onclick: () => { dir += n + '/'; draw(); } }, h('span', { class: 'tile', html: icon('folder') }), h('span', { class: 'nm' }, n), h('small', {}, c + (c === 1 ? ' file' : ' files'))));
    for (const [n, it] of files.sort((a, b) => a[0].localeCompare(b[0]))) list.append(h('div', { class: 'rw' },
      h('button', { class: 'row', onclick: async () => { try { ctx.openInner(n, await get(it)); } catch (e) { toast(e.message); } } }, ctx.tile(n), h('span', { class: 'nm' }, n), h('small', {}, size(it.size))),
      editing ? btn('trash', 'Remove ' + n, () => { zip.remove(it.path); ctx.dirty(); draw(); }) : btn('save', 'Extract ' + n, async () => { try { ctx.extract(n, await get(it)); } catch (e) { toast(e.message); } })));
    if (!list.children.length) list.append(h('p', { class: 'empty' }, zip ? 'Nothing in here yet. Tap the pencil to add files.' : 'This archive is empty.'));
  }
  function up() { if (!dir) return false; dir = dir.replace(/[^/]+\/$/, ''); draw(); return true; }
  const setEdit = v => { editing = v; draw(); ctx.tools(v ? [h('button', { class: 'big', onclick: async () => {
    for (const [n, b] of await ctx.pickFiles()) { let name = dir + n, i = 1; while (zip.file(name)) name = dir + n.replace(/(\.[^.]*)?$/, ` (${i++})$1`); zip.file(name, b); ctx.dirty(); } draw(); } }, '+ Add files')] : []); };
  draw(); if (ctx.editing) setEdit(true);
  return { editable: !!zip, mime: 'application/zip', setEdit, back: up, bytes: () => zip ? pack(zip) : ctx.bytes, close() { arc?.close?.(); } };
}
export const make = () => pack(new JSZip());
