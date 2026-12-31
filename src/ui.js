const P = {
  back:'M15 5l-7 7 7 7', edit:'M4 20l1-4L16 5l3 3L8 19l-4 1zM14 7l3 3', eye:'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 100 6 3 3 0 000-6z',
  save:'M12 4v11M7 11l5 5 5-5M5 20h14', plus:'M12 5v14M5 12h14', minus:'M5 12h14', sun:'M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6L19 19M5 19l1.4-1.4M17.6 6.4L19 5',
  moon:'M20 14A8 8 0 1110 4a7 7 0 0010 10z', auto:'M12 3a9 9 0 100 18 9 9 0 000-18zM12 3v18M12 7l6 2M12 12h8M12 17l5-2', undo:'M9 7L4 12l5 5M4 12h10a6 6 0 010 12', x:'M6 6l12 12M18 6L6 18',
  pen:'M4 20c4 0 3-6 7-6s2 5 6 5M14 4l5 5-6 5-4-4 5-6z', mark:'M5 21h14M8 16l-2-3L15 4l5 5-9 7H8z', text:'M5 6V4h14v2M12 4v16M9 20h6', trash:'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13', folder:'M3 6h6l2 3h10v10H3z',
  cam:'M3 8h4l2-3h6l2 3h4v11H3zM12 10a3.5 3.5 0 100 7 3.5 3.5 0 000-7z', more:'M12 5v.01M12 12v.01M12 19v.01', star:'M12 3l2.8 5.800 6.200.9-4.500 4.400 1.100 6.300-5.600-3-5.600 3 1.100-6.300L3 9.700l6.200-.9z',
  find:'M11 4a7 7 0 100 14 7 7 0 000-14zM16 16l5 5', home:'M4 11l8-7 8 7v9h-5v-6H9v6H4z', tools:'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z', sign:'M3 17c3-9 6-13 7-11s-5 10-2 10 3-5 5-5 0 4 2 4 2-1 3-2M3 21h18',
  rotate:'M20 11a8 8 0 10-2 6M20 5v6h-6', up:'M12 19V5M6 11l6-6 6 6', down:'M12 5v14M6 13l6 6 6-6', left:'M19 12H5M11 6l-6 6 6 6', right:'M5 12h14M13 6l6 6-6 6', pic:'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9v.01',
  qr:'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2M20 14v6h-6M20 20v.01', merge:'M7 4v4c0 4 5 3 5 8v4M17 4v4c0 4-5 3-5 8M9 17l3 3 3-3', squeeze:'M4 12h16M12 3v6M9 6l3 3 3-3M12 21v-6M9 18l3-3 3 3', letters:'M4 7V4h3M17 4h3v3M20 17v3h-3M7 20H4v-3M8 9h8M12 9v7', share:'M12 15V4M8 8l4-4 4 4M5 13v7h14v-7',
  file:'M6 3h8l5 5v13H6zM14 3v5h5', copy:'M8 8h12v12H8zM4 16V4h12', invert:'M12 3a9 9 0 100 18V3z', head:'M6 4v16M18 4v16M6 12h12', hand:'M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3',
};
export const icon = n => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${P[n]}"/></svg>`;
export function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'html') e.innerHTML = v;              // only ever used with our own icon markup
    else if (k === 'style') e.style.cssText = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) e.append(k);
  return e;
}
export const btn = (ic, label, onclick, cls = 'ib') => h('button', { class: cls, 'aria-label': label, title: label, html: icon(ic), onclick });
let tt;
export function toast(msg, ms = 2800) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), ms);
}
export let closeSheet = null;
// Small bottom sheet. Resolves to the picked value, or null when dismissed.
export function sheet({ title, body, input, options, menu }) {
  return new Promise(res => {
    const done = v => { wrap.remove(); closeSheet = null; res(v); };
    const field = input && h('input', { class: 'field', type: input.type || 'text', value: input.value || '', placeholder: input.placeholder || '', 'aria-label': title });
    const pick = o => done(input ? (o.value === true ? field.value : null) : o.value);
    const wrap = h('div', { class: 'scrim', onclick: e => e.target === wrap && done(null) },
      h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
        h('h2', {}, title), body && h('p', {}, body), field,
        h('div', { class: menu ? 'opts menu' : 'opts' }, options.map(o => menu && o.icon ? h('button', { class: 'mi ' + (o.cls || ''), onclick: () => pick(o) }, h('span', { class: 'mic', html: icon(o.icon) }), o.label) : h('button', { class: 'big ' + (o.cls || ''), onclick: () => pick(o) }, o.label)))));
    closeSheet = () => done(null); document.getElementById('toast').classList.remove('on');
    document.body.append(wrap);
    if (field) { field.focus(); field.addEventListener('keydown', e => e.key === 'Enter' && done(field.value)); }
  });
}
export const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const size = n => n == null || n < 0 ? '' : n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(0) + ' KB' : (n / 1048576).toFixed(1) + ' MB';
export async function copyText(s) {
  try { await navigator.clipboard.writeText(s); } catch {
    const t = h('textarea', { style: 'position:fixed;opacity:0' }); t.value = s; document.body.append(t); t.select(); document.execCommand('copy'); t.remove();
  }
  toast('Copied');
}
