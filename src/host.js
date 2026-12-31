// Talks to the Android shell when it exists; falls back to plain browser features otherwise.
const A = window.PapeloHost;
export const isApp = !!A;
const waits = {}; let n = 0;
window.__papelo = {
  done(id, json) { waits[id]?.(json); delete waits[id]; },
  opened(json) { onOpen && onOpen(json); },
  access() { onAccess && onAccess(); },
  night(on) { onNight && onNight(on); },
  back() { onBack && onBack(); },
};
let onOpen, onBack, onNight, onAccess;
export function listen(o, b) { onOpen = o; onBack = b; }
const ask = f => new Promise(r => { const id = String(++n); waits[id] = r; f(id); });

export async function pick(multiple) {
  if (A) return (await ask(id => A.pick(id, !!multiple))) || [];
  return new Promise(r => {
    const i = document.createElement('input'); i.type = 'file'; i.multiple = !!multiple; i.style.display = 'none';
    document.body.append(i);
    i.onchange = () => { r([...i.files].map(f => ({ name: f.name, size: f.size, blob: f }))); i.remove(); };
    i.oncancel = () => { r([]); i.remove(); };
    i.click();
  });
}
export const reopen = uri => A ? JSON.parse(A.describe(uri)) : null;
export async function read(f) {
  if (f.blob) return new Uint8Array(await f.blob.arrayBuffer());
  const r = await fetch('/__file/' + f.token);
  if (!r.ok) throw Error('This file could not be read. It may have been moved or deleted.');
  return new Uint8Array(await r.arrayBuffer());
}
function stage(bytes) {
  const id = A.begin();
  for (let i = 0; i < bytes.length; i += 393216) {      // multiple of 3 keeps base64 chunks joinable
    const part = bytes.subarray(i, i + 393216); let s = '';
    for (let j = 0; j < part.length; j += 8192) s += String.fromCharCode.apply(null, part.subarray(j, j + 8192));
    if (!A.chunk(id, btoa(s))) throw Error('Not enough space to save.');
  }
  return id;
}
// Overwrites the original. Returns false when Android does not allow writing to it.
export function overwrite(uri, bytes) { return A && uri ? A.commit(stage(bytes), uri) : false; }
export async function saveAs(name, mime, bytes) {
  if (A) { const id = stage(bytes); return ask(w => A.saveAs(w, id, name, mime)); }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bytes], { type: mime })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  return { name };
}
export const pending = () => A && A.ready();
export const bars = (top, bottom, darkTop, darkBottom) => A && A.bars(top, bottom, darkTop, darkBottom);
export const exit = () => A && A.exit();
// Android's own dark setting; a WebView does not always pass it on to the page.
export const phoneDark = () => A ? A.night() : null;
export function onPhoneDark(f) { onNight = f; }

// Camera. The phone's own camera app takes the picture, so Papelo needs no camera permission.
export async function camera() {
  if (A) return ask(id => A.camera(id));
  return new Promise(r => { const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.capture = 'environment'; i.onchange = () => r(i.files[0] ? { name: i.files[0].name, blob: i.files[0] } : null); i.oncancel = () => r(null); i.click(); });
}
export async function share(name, mime, bytes) {
  if (A) { A.share(stage(bytes), name, mime); return true; }
  const f = new File([bytes], name, { type: mime }); if (navigator.canShare?.({ files: [f] })) { await navigator.share({ files: [f] }).catch(() => {}); return true; } return false;
}
export const printPdf = (name, bytes) => A && A.printPdf(stage(bytes), name);
export const printPage = name => A ? A.printPage(name) : window.print();
export const openLink = url => A ? A.open(url) : window.open(url, '_blank', 'noopener');
// Files on the phone, only after you switch access on.
export const hasAccess = () => A ? A.access() : false;
export const askAccess = () => A && A.askAccess();
export function onAccessChange(f) { onAccess = f; }
export const list = () => A ? ask(id => A.list(id)) : Promise.resolve([]);
export const rename = (uri, name) => ask(id => A.rename(id, uri, name));
export const remove = uri => ask(id => A.remove(id, uri));
