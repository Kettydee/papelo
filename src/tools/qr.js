import { h, toast, sheet, copyText } from '../ui.js';
import * as host from '../host.js';
import { png } from '../image.js';
import { shots } from './scan.js';
export async function scan(ctx, canvas) {
  const c = canvas || (await shots(ctx))[0]; if (!c) return; const { default: jsQR } = await import('jsqr'); let r = null;
  for (const m of [800, 1400, 500, 2400]) { const k = Math.min(1, m / Math.max(c.width, c.height)), t = document.createElement('canvas'); t.width = c.width * k; t.height = c.height * k; const g = t.getContext('2d'); g.drawImage(c, 0, 0, t.width, t.height); const i = g.getImageData(0, 0, t.width, t.height); if ((r = jsQR(i.data, i.width, i.height))?.data) break; if (k === 1) break; }
  if (!r?.data) return toast('No QR code was found. Try a closer, sharper photo.', 4500);
  const link = /^https?:\/\/\S+$/i.test(r.data), v = await sheet({ title: 'QR code', body: r.data, options: [link && { label: 'Open link', value: 'go', cls: 'go' }, { label: 'Copy', value: 'copy', cls: link ? '' : 'go' }].filter(Boolean) });
  if (v === 'go') host.openLink(r.data); if (v === 'copy') copyText(r.data);
}
const KINDS = {
  Link: { f: [['url', 'Web address']], make: v => /^[a-z][a-z0-9+.-]*:/i.test(v[0]) ? v[0] : 'https://' + v[0] }, Text: { f: [['text', 'Your text']], make: v => v[0] },
  Contact: { f: [['text', 'Name'], ['tel', 'Phone'], ['email', 'Email']], opt: 1, make: v => { const e = s => s.replace(/([\\;,])/g, '\\$1'); return `BEGIN:VCARD\nVERSION:3.0\nN:${e(v[0])}\nFN:${e(v[0])}\n${v[1] ? `TEL:${e(v[1])}\n` : ''}${v[2] ? `EMAIL:${e(v[2])}\n` : ''}END:VCARD`; } },
  'Wi-Fi': { f: [['text', 'Network name'], ['text', 'Password']], opt: 1, make: v => { const e = s => s.replace(/([\\;,:"])/g, '\\$1'); return `WIFI:T:${v[1] ? 'WPA' : 'nopass'};S:${e(v[0])};${v[1] ? `P:${e(v[1])};` : ''};`; } },
};
export async function open(ctx) {
  const { default: qr } = await import('qrcode-generator'); qr.stringToBytes = s => [...new TextEncoder().encode(s)]; let kind = 'Link', cv = null;
  const chips = h('div', { class: 'chips' }), form = h('div', { class: 'form' }), out = h('div', { class: 'qr' }); ctx.root.replaceChildren(chips, form, out);
  function draw() {
    const K = KINDS[kind], v = [...form.querySelectorAll('input')].map(i => i.value.trim()); out.replaceChildren(); cv = null;
    if (!v[0]) { out.append(h('p', { class: 'empty' }, 'Your code appears here.')); return bar(); }
    let q; try { q = qr(0, 'M'); q.addData(K.make(v)); q.make(); } catch { out.append(h('p', { class: 'empty' }, 'That is too long for a QR code.')); return bar(); }
    const n = q.getModuleCount(), s = Math.floor(960 / (n + 8)); cv = h('canvas', { 'aria-label': 'QR code' }); cv.width = cv.height = s * (n + 8); const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.width); g.fillStyle = '#0F172A'; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) g.fillRect((x + 4) * s, (y + 4) * s, s, s); out.append(cv); bar();
  }
  const bar = () => ctx.tools(cv ? [h('button', { class: 'big', onclick: async () => { if (!(await host.share('QR code.png', 'image/png', await png(cv)))) toast('Sharing is not available here.'); } }, 'Share'), h('button', { class: 'big go', onclick: async () => { const r = await host.saveAs('QR code.png', 'image/png', await png(cv)); if (r) toast('Saved ♡'); } }, 'Save picture')] : []);
  function show() { chips.replaceChildren(...Object.keys(KINDS).map(k => h('button', { class: 'chip' + (k === kind ? ' on' : ''), onclick: () => { kind = k; show(); } }, k))); form.replaceChildren(...KINDS[kind].f.map(([t, l], i) => h('label', {}, l + (i && KINDS[kind].opt ? ' (optional)' : ''), h('input', { class: 'field', type: t === 'url' ? 'text' : t, inputmode: t === 'url' ? 'url' : null, autocomplete: 'off', oninput: draw })))); draw(); }
  show(); return { close() { } };
}
