// Android's web view does not reliably hand app files to background workers.
// So the page loads everything first and gives each worker one self-contained script.
const get = async p => { const r = await fetch(p); if (!r.ok) throw Error('Missing app file: ' + p); return r; };
const TYPE = { wasm: 'application/wasm' };
export async function workerUrl(scripts, files = [], edit = s => s) {
  const map = {};
  await Promise.all(files.map(async f => { const n = f.split('/').pop(), b = await (await get(f)).arrayBuffer(); map[n] = URL.createObjectURL(new Blob([b], { type: TYPE[n.split('.').pop()] || 'application/octet-stream' })); }));
  const text = await Promise.all(scripts.map(async s => (await get(s)).text()));
  const start = `{const m=${JSON.stringify(map)},f=self.fetch.bind(self);self.fetch=(u,o)=>{const n=String(u&&u.url||u).split(/[?#]/)[0].split('/').pop();return f(m[n]||u,m[n]?undefined:o)}}\n`;
  return URL.createObjectURL(new Blob([start, ...text.map(t => edit(t) + '\n;\n')], { type: 'text/javascript' }));
}
let pdf;
// Falls back to the plain path, where the reader can still work without a background worker.
export const readyPdf = lib => pdf ||= workerUrl(['pdf.worker.mjs']).then(u => { lib.GlobalWorkerOptions.workerSrc = u; }, () => { lib.GlobalWorkerOptions.workerSrc = 'pdf.worker.mjs'; });
