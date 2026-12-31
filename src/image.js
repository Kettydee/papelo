// Finds the page in a photo, straightens it and cleans it up. Everything runs on the phone.
export async function toCanvas(bytes, max = 2400) {
  let b; try { b = await createImageBitmap(new Blob([bytes])); } catch { throw Error('That picture could not be read.'); }
  const k = Math.min(1, max / Math.max(b.width, b.height)), c = document.createElement('canvas'); c.width = Math.round(b.width * k); c.height = Math.round(b.height * k); c.getContext('2d').drawImage(b, 0, 0, c.width, c.height); b.close(); return c;
}
export const full = c => [[0, 0], [c.width, 0], [c.width, c.height], [0, c.height]];
export const jpg = (c, q = .85) => new Promise(r => c.toBlob(async b => r(new Uint8Array(await b.arrayBuffer())), 'image/jpeg', q));
export const png = c => new Promise(r => c.toBlob(async b => r(new Uint8Array(await b.arrayBuffer())), 'image/png'));

export function findPage(c) {
  const k = 260 / Math.max(c.width, c.height), w = Math.round(c.width * k), h = Math.round(c.height * k), s = document.createElement('canvas'); s.width = w; s.height = h;
  const g = s.getContext('2d', { willReadFrequently: true }); g.filter = 'blur(1.5px)'; g.drawImage(c, 0, 0, w, h); const d = g.getImageData(0, 0, w, h).data, v = new Uint8Array(w * h), H = new Array(256).fill(0);
  for (let i = 0; i < v.length; i++) { v[i] = (d[i * 4] * 3 + d[i * 4 + 1] * 6 + d[i * 4 + 2]) / 10; H[v[i]]++; }
  let sum = 0, best = 0, th = 128, wb = 0, sb = 0; H.forEach((n, i) => { sum += n * i; });
  for (let i = 0; i < 256; i++) { wb += H[i]; if (!wb || wb === v.length) continue; sb += H[i] * i; const x = wb * (v.length - wb) * (sb / wb - (sum - sb) / (v.length - wb)) ** 2; if (x > best) { best = x; th = i; } }
  const seen = new Uint8Array(v.length); let top = null;
  for (let i = 0; i < v.length; i++) {
    if (seen[i] || v[i] <= th) continue; const q = [i]; seen[i] = 1; let n = 0; const e = [[1e9], [-1e9], [-1e9], [1e9]];
    while (q.length) {
      const j = q.pop(), x = j % w, y = (j - x) / w; n++; if (x + y < e[0][0]) e[0] = [x + y, x, y]; if (x - y > e[1][0]) e[1] = [x - y, x, y]; if (x + y > e[2][0]) e[2] = [x + y, x, y]; if (x - y < e[3][0]) e[3] = [x - y, x, y];
      for (const m of [x && j - 1, x < w - 1 && j + 1, y && j - w, y < h - 1 && j + w]) if (m !== false && m !== 0 && !seen[m] && v[m] > th) { seen[m] = 1; q.push(m); }
    }
    if (!top || n > top.n) top = { n, e };
  }
  if (!top) return null; const p = top.e.map(([, x, y]) => [x, y]), area = Math.abs(p.reduce((a, [x, y], i) => { const [X, Y] = p[(i + 1) % 4]; return a + x * Y - X * y; }, 0)) / 2;
  if (area < w * h * .15 || area > w * h * .97 || top.n < area * .6) return null;
  return p.map(([x, y]) => [Math.min(c.width, (x + .5) / k), Math.min(c.height, (y + .5) / k)]);
}
function solve(from, to) {                                  // 8 unknowns of the perspective transform
  const A = []; for (let i = 0; i < 4; i++) { const [x, y] = from[i], [X, Y] = to[i]; A.push([x, y, 1, 0, 0, 0, -x * X, -y * X, X], [0, 0, 0, x, y, 1, -x * Y, -y * Y, Y]); }
  for (let i = 0; i < 8; i++) { let p = i; for (let r = i + 1; r < 8; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;[A[i], A[p]] = [A[p], A[i]]; for (let r = 0; r < 8; r++) if (r !== i) { const f = A[r][i] / A[i][i]; for (let k = i; k < 9; k++) A[r][k] -= f * A[i][k]; } }
  return A.map((r, i) => r[8] / r[i]);
}
export function straighten(c, q) {
  const L = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), w = Math.max(40, Math.round(Math.max(L(q[0], q[1]), L(q[3], q[2])))), h = Math.max(40, Math.round(Math.max(L(q[0], q[3]), L(q[1], q[2])))), o = document.createElement('canvas'); o.width = w; o.height = h; const g = o.getContext('2d');
  if (q.every(([x, y], i) => Math.abs(x - full(c)[i][0]) < 2 && Math.abs(y - full(c)[i][1]) < 2)) { g.drawImage(c, 0, 0, w, h); return o; }
  const m = solve([[0, 0], [w, 0], [w, h], [0, h]], q), S = c.getContext('2d').getImageData(0, 0, c.width, c.height), s = S.data, W = c.width, H = c.height, O = g.createImageData(w, h), d = O.data;
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) {
    const z = m[6] * x + m[7] * y + 1, X = Math.min(W - 1.001, Math.max(0, (m[0] * x + m[1] * y + m[2]) / z)), Y = Math.min(H - 1.001, Math.max(0, (m[3] * x + m[4] * y + m[5]) / z)), x0 = X | 0, y0 = Y | 0, a = X - x0, b = Y - y0, j = (y0 * W + x0) * 4, n = j + W * 4;
    for (let k = 0; k < 3; k++) d[i + k] = (s[j + k] * (1 - a) + s[j + 4 + k] * a) * (1 - b) + (s[n + k] * (1 - a) + s[n + 4 + k] * a) * b; d[i + 3] = 255;
  }
  g.putImageData(O, 0, 0); return o;
}
export function polish(c, mode, turns = 0) {
  if (mode !== 'photo') {
    const w = c.width, h = c.height, g = c.getContext('2d'), I = g.getImageData(0, 0, w, h), d = I.data;
    if (mode === 'grey') for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = (d[i] * 3 + d[i + 1] * 6 + d[i + 2]) / 10;
    else {                                                  // divide by the paper colour nearby, which removes shadows
      const n = Math.max(8, Math.round(Math.max(w, h) / 40)), sw = Math.ceil(w / n), sh = Math.ceil(h / n), bg = new Float32Array(sw * sh * 3);
      for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) { const i = (y * w + x) * 4, j = ((y / n | 0) * sw + (x / n | 0)) * 3; for (let k = 0; k < 3; k++) if (d[i + k] > bg[j + k]) bg[j + k] = d[i + k]; }
      const sm = new Float32Array(bg.length); for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) for (let k = 0; k < 3; k++) { let t = 0, m = 0; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const X = x + a, Y = y + b; if (X >= 0 && Y >= 0 && X < sw && Y < sh) { t += bg[(Y * sw + X) * 3 + k]; m++; } } sm[(y * sw + x) * 3 + k] = t / m; }
      for (let y = 0; y < h; y++) {
        const fy = Math.min(sh - 1, Math.max(0, y / n - .5)), y0 = fy | 0, y1 = Math.min(sh - 1, y0 + 1), b = fy - y0;
        for (let x = 0; x < w; x++) {
          const fx = Math.min(sw - 1, Math.max(0, x / n - .5)), x0 = fx | 0, x1 = Math.min(sw - 1, x0 + 1), a = fx - x0, i = (y * w + x) * 4; let t = 0;
          for (let k = 0; k < 3; k++) { const p = (sm[(y0 * sw + x0) * 3 + k] * (1 - a) + sm[(y0 * sw + x1) * 3 + k] * a) * (1 - b) + (sm[(y1 * sw + x0) * 3 + k] * (1 - a) + sm[(y1 * sw + x1) * 3 + k] * a) * b, v = Math.min(1, d[i + k] / Math.max(40, p) * 1.04); d[i + k] = 255 * (v > .8 ? 1 - (1 - v) * .6 : v * v * (1.1)); t += v; }
          if (mode === 'ink') { const z = Math.min(1, Math.max(0, (t / 3 - .62) / .16)); d[i] = d[i + 1] = d[i + 2] = z * 255; }
        }
      }
    }
    g.putImageData(I, 0, 0);
  }
  if (!turns) return c; const o = document.createElement('canvas'), odd = turns % 2; o.width = odd ? c.height : c.width; o.height = odd ? c.width : c.height; const g = o.getContext('2d'); g.translate(o.width / 2, o.height / 2); g.rotate(turns * Math.PI / 2); g.drawImage(c, -c.width / 2, -c.height / 2); return o;
}
