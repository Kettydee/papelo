import { h, btn, icon, toast, sheet, closeSheet, size } from './ui.js';
import * as host from './host.js';
import { files as makeFiles } from './files.js';
import { finder } from './find.js';
import { pinch } from './pinch.js';
import { buddy, mini } from './buddy.js';
const $ = id => document.getElementById(id);
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } } };

// ---------- themes ----------
const dark = matchMedia('(prefers-color-scheme: dark)'); let theme = store.get('theme', 'auto'), phone = host.phoneDark();
function paintTheme() {
  const d = theme === 'dark' || (theme === 'auto' && (phone ?? dark.matches)); document.documentElement.dataset.theme = d ? 'dark' : 'light';
  const b = $('theme'); b.innerHTML = icon({ auto: 'auto', light: 'sun', dark: 'moon' }[theme]); b.setAttribute('aria-label', `Theme: ${theme === 'auto' ? 'same as phone' : theme}`);
}
$('theme').onclick = () => { theme = { auto: 'light', light: 'dark', dark: 'auto' }[theme]; store.set('theme', theme); paintTheme(); toast({ auto: 'Theme follows your phone', light: 'Light theme', dark: 'Dark theme' }[theme]); };
// The phone's top and bottom bars take the colour of whatever touches them.
new MutationObserver(() => {
  const at = document.body.dataset.at, v = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), d = document.documentElement.dataset.theme === 'dark', color = at === 'home' || at === 'welcome';
  host.bars(v(color ? '--hero' : at === 'doc' ? '--card' : '--bg'), v(at === 'welcome' ? '--hero' : at === 'doc' ? '--card' : '--bg'), d || color, d || at === 'welcome');
}).observe(document.documentElement, { attributes: true, subtree: true, attributeFilter: ['data-at', 'data-theme'] });
document.querySelectorAll('[data-buddy]').forEach(e => e.insertAdjacentHTML(e.className === 'peek' ? 'beforeend' : 'afterbegin', buddy(...e.dataset.buddy.split(' '))));
dark.addEventListener('change', paintTheme); host.onPhoneDark(on => { phone = on; paintTheme(); });

// ---------- file kinds ----------
const G = {
  pdf: ['pdf'], word: ['docx', 'docm', 'dotx'], sheet: ['xlsx', 'xlsm', 'xls', 'xlsb', 'ods', 'csv', 'tsv'], slides: ['pptx', 'pptm', 'ppsx', 'potx'], old: ['doc', 'dot', 'ppt', 'pps', 'odt', 'odp', 'rtf', 'epub'],
  archive: ['zip', 'rar', '7z', 'tar', 'gz', 'tgz', 'bz2', 'xz', 'jar', 'cbz', 'cbr'], media: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'avif', 'ico', 'mp3', 'wav', 'ogg', 'm4a', 'flac', 'mp4', 'webm'],
};
const kindOf = Object.fromEntries(Object.entries(G).flatMap(([k, v]) => v.map(e => [e, k])));
const TINT = { pdf: 'rose', word: 'blue', doc: 'blue', odt: 'blue', rtf: 'blue', sheet: 'mint', slides: 'peach', ppt: 'peach', pps: 'peach', odp: 'peach', archive: 'honey', media: 'grape' };
const extOf = n => (/\.([a-z0-9]{1,8})$/i.exec(n || '')?.[1] || '').toLowerCase();
const tile = n => { const e = extOf(n); return h('span', { class: 'tile ' + (TINT[e] || TINT[kindOf[e]] || 'plainc'), html: mini((e || 'txt').slice(0, 4)) }); };
const load = {
  pdf: () => import('./formats/pdf.js'), word: () => import('./formats/word.js'), sheet: () => import('./formats/sheet.js'), slides: () => import('./formats/slides.js'),
  old: () => import('./formats/old.js'), archive: () => import('./formats/archive.js'), media: () => import('./formats/media.js'), text: () => import('./formats/text.js'),
};
// Trust the content over the name, so a mislabelled download still opens.
async function detect(name, b) {
  const e = extOf(name), hex = [...b.slice(0, 8)].map(x => x.toString(16).padStart(2, '0')).join('');
  if (hex.startsWith('25504446')) return 'pdf';
  if (hex.startsWith('504b0304') || hex.startsWith('504b0506')) {
    if (kindOf[e] && !['pdf', 'text'].includes(kindOf[e]) && !['doc', 'ppt', 'xls', 'csv', 'rtf'].includes(e)) return e;
    const s = new TextDecoder('latin1').decode(b.subarray(Math.max(0, b.length - 200000))); return s.includes('word/document') ? 'docx' : s.includes('xl/workbook') ? 'xlsx' : s.includes('ppt/presentation') ? 'pptx' : 'zip';
  }
  if (hex === 'd0cf11e0a1b11ae1' && !['doc', 'dot', 'xls', 'ppt', 'pps'].includes(e)) {
    const s = new TextDecoder('utf-16le').decode(b.subarray(0, b.length & ~1)); if (/EncryptedPackage/.test(s)) throw Error('This Office file is password protected, which Papelo cannot open yet.');
    return s.includes('WordDocument') ? 'doc' : s.includes('PowerPoint Document') ? 'ppt' : 'xls';
  }
  if (hex === 'd0cf11e0a1b11ae1') return e;
  if (hex.startsWith('52617221')) return 'rar'; if (hex.startsWith('377abcaf')) return '7z'; if (hex.startsWith('7b5c727466')) return 'rtf';
  if (hex.startsWith('89504e47')) return 'png'; if (hex.startsWith('ffd8ff')) return 'jpg'; if (hex.startsWith('47494638')) return 'gif';
  if (e === 'csv' || e === 'tsv' || e === 'svg' || kindOf[e] === 'media' || kindOf[e] === 'archive') return e;
  if (kindOf[e]) throw Error(`This does not look like a real .${e} file. It may be damaged.`);
  if (b.subarray(0, 4000).includes(0) && !hex.startsWith('fffe') && !hex.startsWith('feff')) throw Error('Papelo does not know how to read this kind of file yet.');
  return e || 'txt';
}
const MIMES = { txt: 'text/plain', md: 'text/markdown', csv: 'text/csv', pdf: 'application/pdf', zip: 'application/zip', png: 'image/png', jpg: 'image/jpeg', html: 'text/html', json: 'application/json', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' };
const mimeFor = n => MIMES[extOf(n)] || 'application/octet-stream';

// ---------- opening and saving ----------
let doc = null, stack = [];                 // stack keeps the archive open while you look at a file inside it
async function openBytes(meta, bytes, opt = {}) {
  let ext; const root = h('main', { class: 'view' }), d = { meta, root, dirty: !!(opt.isNew || opt.fresh), editing: false, zoom: 1 };
  $('busy').hidden = false; await new Promise(r => setTimeout(r, 30));
  try {
    if (!bytes.length && !opt.isNew && extOf(meta.name) !== 'txt') throw Error('This file is empty.');
    ext = opt.isNew ? extOf(meta.name) : await detect(meta.name, bytes);
    const mod = await load[kindOf[ext] || 'text'](); let bom = false;
    const ctx = {
      root, bytes, name: meta.name, ext, editing: !!opt.isNew, tile,
      dirty() { if (!d.dirty) { d.dirty = true; paintBar(); } },
      tools(list) { d.tools = list; if (doc === d) paintTools(); },
      text() {
        if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes); if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
        bom = bytes[0] === 0xef && bytes[1] === 0xbb; try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder('windows-1252').decode(bytes); }
      },
      encode: s => new TextEncoder().encode((bom ? '\ufeff' : '') + s),
      fit(el, w) { d.fit = el && (() => { el.style.zoom = Math.min(1, (root.clientWidth || innerWidth) / w) * d.zoom; }); d.fit?.(); },
      openInner: (name, b) => { stack.push(doc); doc.root.remove(); openBytes({ name }, b).then(ok => { if (!ok) { doc = stack.pop(); mount(); } }); },
      extract: (name, b) => host.saveAs(name, mimeFor(name), b).then(r => r && toast('Saved ' + (r.name || name))),
      pickFiles: async () => { const out = []; for (const f of await host.pick(true)) out.push([f.name, await host.read(f)]); return out; },
      asWord: async lines => { if (doc && !doc.meta.uri) stack = stack.filter(Boolean); const { make } = await load.word(), b = await make(lines); const n = meta.name.replace(/\.[^.]+$/, '') + ' (copy).docx'; drop(); openBytes({ name: n }, b, { isNew: true }); },
    };
    document.body.append(root); pinch(root, { can: () => doc === d && !!d.api && (d.api.zoom || kindOf[d.ext] !== 'media'), get: () => d.zoom, set: z => { d.zoom = z; applyZoom(); }, calm: () => d.api.calm?.(), editing: () => d.editing });
    d.api = await mod.open(ctx); d.ext = ext; d.editing = !!opt.isNew;
  } catch (e) { root.remove(); $('busy').hidden = true; console.error(e); toast(e.message || 'This file could not be opened.', 5000); return false; }
  $('busy').hidden = true; if (!opt.quiet) $('toast').classList.remove('on'); doc = d; mount(); if (meta.uri) remember(meta); return true;
}
// Tools (scan, merge, QR...) use the same screen as documents, without a file behind them.
const TOOLS = { scan: () => import('./tools/scan.js'), ocr: () => import('./tools/ocr.js'), pages: () => import('./tools/pages.js'), qr: () => import('./tools/qr.js') };
const TITLES = { scan: 'New scan', ocr: 'Read text', pages: 'PDF pages', qr: 'QR code' };
async function openTool(name, arg = {}) {
  const root = h('main', { class: 'view' }), d = { tool: true, meta: { name: arg.title || TITLES[name] }, root, dirty: false, editing: false, zoom: 1, api: {} }, under = doc;
  if (doc) { stack.push(doc); doc.root.remove(); } doc = d; mount(); const live = () => doc === d;
  const ctx = {
    root, tile, dirty() { d.dirty = true; }, tools(l) { d.tools = l; if (live()) paintTools(); }, busy(b) { $('busy').hidden = !b; }, tool: (n, a) => openTool(n, a),
    leave() { if (live()) { d.dirty = false; drop(); under ? (doc = stack.pop(), mount()) : go(tab); } },
    async result(n, b, quiet) { d.dirty = false; if (live()) drop(); await openBytes({ name: n }, b, { fresh: true, quiet }); if (!doc) { if (stack.length) { doc = stack.pop(); mount(); } else go(tab); } },
  };
  try { d.api = await (await TOOLS[name]()).open(ctx, arg) || {}; } catch (e) { $('busy').hidden = true; if (e.message) { console.error(e); toast(e.message, 4500); } ctx.leave(); }
}
function mount() { if (!doc.root.isConnected) document.body.append(doc.root); document.body.dataset.at = 'doc'; paintBar(); paintTools(); }
function drop() { doc?.unfind?.(); doc?.api?.close?.(); doc?.root.remove(); doc = null; $('tools').hidden = true; document.body.dataset.at = 'home'; }
function paintBar() {
  const a = doc.api; $('name').textContent = doc.meta.name; $('dot').hidden = !doc.dirty || doc.tool; if (doc.tool) return $('acts').replaceChildren();
  $('acts').replaceChildren(...[
    a.zoom && !doc.editing && btn('minus', 'Smaller', () => zoom(1 / 1.25)), a.zoom && !doc.editing && btn('plus', 'Bigger', () => zoom(1.25)),
    a.setEdit && btn(doc.editing ? 'eye' : 'edit', doc.editing ? 'Read' : 'Edit', toggle), doc.dirty && btn('save', 'Save', saveMenu), btn('more', 'More', moreMenu)].filter(Boolean));
}
async function moreMenu() {
  const d = doc, k = kindOf[d.ext], a = d.api, o = (label, value, ic) => ({ label, value, icon: ic });
  const v = await sheet({ title: d.meta.name, menu: true, options: [
    !d.editing && !['media', 'archive'].includes(k) && o('Find text', 'find', 'find'), a.goTo && a.pageCount > 1 && o('Go to page', 'goto', 'file'), o('Share', 'share', 'share'),
    !['archive', 'sheet'].includes(k) && !d.editing && (k === 'pdf' || host.isApp) && o(k === 'pdf' ? 'Print' : 'Print or save as PDF', 'print', 'save'), d.meta.uri && o(finds.isStar(d.meta.uri) ? 'Remove star' : 'Star', 'star', 'star'),
    k === 'pdf' && o('Arrange or split', 'arrange', 'tools'), k === 'pdf' && o('Make smaller', 'shrink', 'squeeze'), k === 'pdf' && o('Turn into pictures', 'pictures', 'pic'), (k === 'pdf' || (k === 'media' && a.zoom)) && o(k === 'pdf' ? 'Copy or read text' : 'Read text', 'ocr', 'letters'),
    k === 'media' && a.zoom && o('Turn into PDF', 'topdf', 'file'), k === 'media' && a.zoom && o('Scan QR code', 'qr', 'qr'), !d.editing && document.documentElement.dataset.theme === 'dark' && ['pdf', 'word', 'slides'].includes(k) && o('Night pages', 'night', 'invert'), !d.dirty && o('Save a copy', 'copy', 'save'),
  ].filter(Boolean) });
  if (!v || doc !== d) return;
  try {
    const name = d.meta.name, bytes = async () => { $('busy').hidden = false; try { return await a.bytes(); } finally { $('busy').hidden = true; } };
    if (v === 'find') { const old = d.tools; d.unfind = finder(d.root, a, l => { d.tools = l; paintTools(); }, () => { d.unfind = null; d.tools = old; paintTools(); }); }
    if (v === 'goto') { const n = parseInt(await sheet({ title: 'Go to page', body: `1 to ${a.pageCount}`, input: { type: 'number', placeholder: 'Page number' }, options: [{ label: 'Go', value: true, cls: 'go' }] }), 10); if (n) a.goTo(n); }
    if (v === 'share' && !(await host.share(name, mimeFor(name), await bytes()))) toast('Sharing is not available here.');
    if (v === 'print') kindOf[d.ext] === 'pdf' && host.isApp ? host.printPdf(name, await bytes()) : host.printPage(name);
    if (v === 'star') finds.star({ ...d.meta });
    if (['arrange', 'shrink', 'pictures'].includes(v)) await openTool('pages', { job: v, title: { arrange: 'Arrange pages', shrink: 'Make smaller', pictures: 'PDF to pictures' }[v], file: { name, bytes: await bytes() } });
    if (v === 'night') d.root.classList.toggle('night'); if (v === 'copy') save(true);
    if (v === 'ocr' && k === 'pdf') await openTool('ocr', { pdf: await bytes() });
    if (k === 'media' && ['ocr', 'topdf', 'qr'].includes(v)) {
      const { toCanvas, jpg } = await import('./image.js'), c = await toCanvas(await bytes()); if (v === 'ocr') await openTool('ocr', { canvases: [c] }); if (v === 'qr') await (await TOOLS.qr()).scan(null, c);
      if (v === 'topdf') { const { PDFDocument } = await import('pdf-lib'), p = await PDFDocument.create(), im = await p.embedJpg(await jpg(c, .92)), W = c.width > c.height ? 842 : 595, H = W * c.height / c.width; p.addPage([W, H]).drawImage(im, { x: 0, y: 0, width: W, height: H }); const b = await p.save(); drop(); await openBytes({ name: name.replace(/\.[^.]+$/, '') + '.pdf' }, b, { fresh: true }); }
    }
  } catch (e) { console.error(e); toast(e.message || 'That did not work.', 4500); }
}
function paintTools() { const t = $('tools'), l = doc?.tools || []; t.replaceChildren(...l); t.hidden = !l.length; document.body.classList.toggle('hastools', !!l.length); }
async function toggle() { if (doc.unfind) { doc.unfind(); doc.unfind = null; doc.tools = []; paintTools(); } const v = !doc.editing; const r = await doc.api.setEdit(v); if (r === false) return; doc.editing = v; if (kindOf[doc.ext] !== 'pdf') { doc.zoom = 1; applyZoom(); } paintBar(); }
function applyZoom() { const own = doc.api.setZoom || doc.fit; doc.root.style.setProperty('--z', own ? 1 : doc.zoom); doc.api.setZoom ? doc.api.setZoom(doc.zoom) : doc.fit?.(); }
function zoom(f) { doc.zoom = Math.min(5, Math.max(.5, doc.zoom * f)); applyZoom(); }
addEventListener('resize', () => doc?.fit?.());

async function save(copy) {
  const d = doc; let name = d.meta.name; if (d.api.saveExt) name = name.replace(/\.[^.]+$/, '') + '.' + d.api.saveExt;
  $('busy').hidden = false; await new Promise(r => setTimeout(r, 30));
  try {
    const b = await d.api.bytes();
    if (!copy && d.meta.uri && !d.api.saveExt && host.overwrite(d.meta.uri, b)) { d.dirty = false; toast('Saved ♡'); return true; }
    if (!copy && d.meta.uri && !d.api.saveExt) toast('This spot is read-only, so pick where to save a copy.', 4000);
    const r = await host.saveAs(name, mimeFor(name), b); if (!r) return false;
    if (!d.api.saveExt) { d.meta = { ...d.meta, ...r }; if (r.uri) remember(d.meta); }
    d.dirty = false; toast('Saved ♡'); return true;
  } catch (e) { console.error(e); toast(e.message || 'Saving did not work.', 5000); return false; } finally { $('busy').hidden = true; if (doc) paintBar(); }
}
async function saveMenu() {
  if (!doc.meta.uri || doc.api.saveExt) return save(true);
  const v = await sheet({ title: 'Save', body: doc.dirty ? 'Keep your changes in the same file, or make a new one?' : 'Nothing has changed yet.', options: [doc.dirty && { label: 'Save', value: 'same', cls: 'go' }, { label: 'Save a copy', value: 'copy' }].filter(Boolean) });
  if (v) save(v === 'copy');
}
async function leave() {
  if (!doc) return true;
  if (doc.tool && doc.dirty) { if (!(await sheet({ title: 'Leave without finishing?', body: 'What you made here has not been saved.', options: [{ label: 'Leave', value: 1, cls: 'bad' }, { label: 'Stay', value: null }] }))) return false; }
  else if (doc.dirty) {
    const v = await sheet({ title: 'Save before you go?', body: doc.meta.name, options: [{ label: 'Save', value: 'save', cls: 'go' }, { label: "Don't save", value: 'no' }, { label: 'Keep editing', value: null }] });
    if (!v || (v === 'save' && !(await save(false)))) return false;
  }
  drop(); return true;
}
let leaving = false;
async function back() {
  if (closeSheet) return closeSheet(); if (!doc) return tab === 'files' && finds.up() ? undefined : tab !== 'home' ? go('home') : host.exit(); if (leaving || doc.api.back?.()) return;
  leaving = true; try { if (await leave()) { if (stack.length) { doc = stack.pop(); mount(); } else go(tab); } } finally { leaving = false; }
}
$('back').onclick = back;
async function incoming(f) {
  while (doc) { if (!(await leave())) return; if (stack.length) doc = stack.pop(); }
  $('busy').hidden = false; try { await openBytes(f, await host.read(f)); } catch (e) { $('busy').hidden = true; toast(e.message, 4500); } if (!doc) go(tab);
}
async function pickOne() { const [f] = await host.pick(false); if (f) incoming(f); }

// ---------- home ----------
function remember(m) { const l = store.get('recent', []).filter(r => r.uri !== m.uri); l.unshift({ name: m.name, uri: m.uri, size: m.size, at: Date.now() }); store.set('recent', l.slice(0, 30)); }
const when = t => { const d = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 864e5); return d <= 0 ? 'Today' : d === 1 ? 'Yesterday' : new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }); };
let tab = 'home', finds;
function go(t) {
  tab = t; document.body.dataset.at = t; document.body.classList.remove('hastools'); document.querySelectorAll('#nav button').forEach(b => b.dataset.go === t ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  if (t === 'home') { if (store.get('name', null) == null) { document.body.dataset.at = 'welcome'; return; } home(); } if (t === 'files') finds.show();
}
// Papelo has no internet permission, so it cannot look for updates by itself.
// It opens the download page in the browser, and gives a small nudge once it is a month old.
const PAGE = 'https://github.com/Kettydee/papelo/releases/latest', DAYS = 864e5;
async function checkUpdate() {
  const v = await sheet({ title: 'Check for updates', body: `You have Papelo ${__VERSION__}. The download page opens in your browser. If its number is higher, tap Papelo.apk there, then open it to update. Your files, stars and signature stay.`, options: [{ label: 'Open download page', value: 1, cls: 'go' }, { label: 'Not now', value: null }] });
  if (v) { store.set('nudge', Date.now()); $('news').hidden = true; host.openLink(PAGE); }
}
function home() {
  $('news').hidden = Date.now() - Math.max(__BUILT__ + 23 * DAYS, store.get('nudge', 0)) < 7 * DAYS;
  document.body.dataset.at = 'home'; document.body.classList.remove('hastools'); const l = store.get('recent', []), box = $('recent');
  const who = store.get('name', '');
  $('hello').textContent = who ? `Hi ${who}!` : 'Hi there!'; $('sub').textContent = l.length ? 'What are we reading today?' : 'Show me a document and I will open it.';
  $('rh').hidden = !l.length;
  box.replaceChildren(...l.map(r => h('div', { class: 'rw' }, h('button', { class: 'row', onclick: () => { const f = host.reopen(r.uri); f ? incoming(f) : toast('That file has moved or been deleted.'); } }, tile(r.name), h('span', { class: 'nm' }, r.name), h('small', {}, [when(r.at), size(r.size)].filter(Boolean).join(' · '))),
    btn('x', 'Remove from list: ' + r.name, () => { store.set('recent', store.get('recent', []).filter(x => x.uri !== r.uri)); home(); }))));
}
const DAY = () => new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
const NOTES = { blank: ['Note.txt', () => ''], class: ['Class notes.md', () => `# Subject\n\n${DAY()}\n\n## Key ideas\n\n- \n\n## Examples\n\n\n\n## Questions to ask\n\n- \n`], todo: ['To-do.md', () => `# To-do\n\n${DAY()}\n\n- [ ] \n- [ ] \n- [ ] \n`], meet: ['Meeting notes.md', () => `# Meeting\n\n${DAY()}\n\n**People:** \n\n## What we decided\n\n- \n\n## Next steps\n\n- \n`] };
const NEW = { word: ['Document.docx', async () => (await load.word()).make()], sheet: ['Sheet.xlsx', async () => (await load.sheet()).make()], zip: ['Files.zip', async () => (await load.archive()).make()] };
document.querySelectorAll('[data-new]').forEach(b => { b.onclick = async () => {
  if (b.dataset.new === 'note') { const k = await sheet({ title: 'New note', options: [{ label: 'Blank', value: 'blank', cls: 'go' }, { label: 'Class notes', value: 'class' }, { label: 'To-do list', value: 'todo' }, { label: 'Meeting notes', value: 'meet' }] }); if (k) await openBytes({ name: NOTES[k][0] }, new TextEncoder().encode(NOTES[k][1]()), { isNew: true }); return; }
  const [n, f] = NEW[b.dataset.new]; await openBytes({ name: n }, await f(), { isNew: true }); if (b.dataset.new === 'zip' && doc) { doc.dirty = false; paintBar(); } }; });
$('open').onclick = pickOne;
const callMe = n => { store.set('name', n.trim().slice(0, 30)); go('home'); };
$('hiform').onsubmit = e => { e.preventDefault(); $('yourname').blur(); callMe($('yourname').value); }; $('skip').onclick = () => callMe('');
$('rename').onclick = async () => { const n = await sheet({ title: 'What should I call you?', input: { value: store.get('name', ''), placeholder: 'Your name' }, options: [{ label: 'Save', value: true, cls: 'go' }] }); if (n != null) callMe(n); };
$('ver').textContent = `Papelo ${__VERSION__}`; $('update').onclick = $('newsgo').onclick = checkUpdate; $('newsx').onclick = () => { store.set('nudge', Date.now() + 23 * DAYS); $('news').hidden = true; };
$('scan').onclick = () => openTool('scan', { how: 'cam' });
document.querySelectorAll('#nav button').forEach(b => { b.onclick = () => go(b.dataset.go); });
const DO = {
  scan: () => openTool('scan', { how: 'cam' }), photos: () => openTool('scan', { how: 'pic', plain: true, title: 'Photos to PDF' }), ocr: () => openTool('ocr'), merge: () => openTool('pages', { job: 'merge', title: 'Merge PDFs' }), arrange: () => openTool('pages', { job: 'arrange', title: 'Arrange or split' }),
  shrink: () => openTool('pages', { job: 'shrink', title: 'Make smaller' }), pictures: () => openTool('pages', { job: 'pictures', title: 'PDF to pictures' }), qrscan: async () => { try { await (await TOOLS.qr()).scan(); } catch (e) { toast(e.message); } }, qrmake: () => openTool('qr', { title: 'Make a QR code' }),
};
document.querySelectorAll('[data-do]').forEach(b => { b.prepend(h('span', { class: 'mic', html: icon(b.dataset.icon) })); b.onclick = DO[b.dataset.do]; });
document.querySelectorAll('[data-i]').forEach(b => b.insertAdjacentHTML('afterbegin', icon(b.dataset.i)));
finds = makeFiles({ store, tile, extOf, kindOf, when, openFile: u => { const f = host.reopen(u); f ? incoming(f) : toast('That file has moved or been deleted.'); } });
host.listen(incoming, back);
if (!host.isApp) { addEventListener('beforeunload', e => { if (doc?.dirty) e.preventDefault(); }); addEventListener('dragover', e => e.preventDefault()); addEventListener('drop', e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) incoming({ name: f.name, size: f.size, blob: f }); }); }
paintTheme(); go('home'); host.pending();
