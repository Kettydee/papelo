import JSZip from 'jszip';
export { JSZip };
export async function load(bytes, max = 3e8) {
  let z; try { z = await JSZip.loadAsync(bytes); } catch (e) {
    throw Error(/encrypted/i.test(e.message) ? 'This file is password protected, which Papelo cannot open yet.' : 'This file looks damaged or is not what its name says.');
  }
  let total = 0; z.forEach((_, f) => { total += f._data?.uncompressedSize || 0; });
  if (total > max) throw Error('This file unpacks to a huge size, so it was not opened.');
  return z;
}
export const pack = z => z.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
// Resolves "../media/a.png" style targets against the part that mentions them.
export function resolve(from, target) {
  if (target.startsWith('/')) return target.slice(1);
  const p = from.split('/').slice(0, -1);
  for (const s of target.split('/')) s === '..' ? p.pop() : s !== '.' && p.push(s);
  return p.join('/');
}
export async function rels(z, part, parseXml) {
  const i = part.lastIndexOf('/'), f = z.file(part.slice(0, i + 1) + '_rels/' + part.slice(i + 1) + '.rels'), out = {};
  if (f) for (const r of parseXml(await f.async('string')).documentElement.children)
    out[r.getAttribute('Id')] = { type: r.getAttribute('Type').split('/').pop(), path: r.getAttribute('TargetMode') === 'External' ? null : resolve(part, r.getAttribute('Target')) };
  return out;
}
const IMG = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', svg: 'image/svg+xml', webp: 'image/webp' };
export async function imageUrl(z, path) {
  const f = path && z.file(path), m = path && IMG[path.split('.').pop().toLowerCase()];
  return f && m ? URL.createObjectURL(new Blob([await f.async('uint8array')], { type: m })) : null;
}
