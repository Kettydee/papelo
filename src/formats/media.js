import { h } from '../ui.js';
const M = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', svg: 'image/svg+xml', avif: 'image/avif', ico: 'image/x-icon', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4', flac: 'audio/flac', mp4: 'video/mp4', webm: 'video/webm' };
export async function open(ctx) {
  const mime = M[ctx.ext], url = URL.createObjectURL(new Blob([ctx.bytes], { type: mime })), k = mime.split('/')[0];
  const el = k === 'image' ? h('img', { src: url, alt: ctx.name }) : h(k, { src: url, controls: true });
  ctx.root.replaceChildren(h('div', { class: 'media' }, el));
  await new Promise((ok, no) => { el.onload = el.onloadedmetadata = ok; el.onerror = () => no(Error('Your phone cannot show this kind of file.')); });
  const w = k === 'image' && el.naturalWidth; el.style.width = '100%'; if (w && w < 400) el.style.maxWidth = w + 'px';
  return { zoom: k === 'image', setZoom(z) { el.style.width = z * 100 + '%'; el.style.maxWidth = z > 1 ? 'none' : ''; }, bytes: () => ctx.bytes, mime, close() { URL.revokeObjectURL(url); } };
}
