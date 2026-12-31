import { h } from '../ui.js';
import DOMPurify from 'dompurify';
import { marked } from 'marked';
export const clean = html => DOMPurify.sanitize(html, { FORBID_TAGS: ['style', 'form', 'input', 'button', 'iframe', 'link', 'meta', 'base'], FORBID_ATTR: ['srcset', 'class', 'name'], ALLOWED_URI_REGEXP: /^(?:#|blob:|data:image\/)/i });
export async function open(ctx) {
  let src = ctx.text(); const crlf = src.includes('\r\n'); src = src.replace(/\r\n/g, '\n');
  const orig = src, rich = ['md', 'markdown', 'html', 'htm'].includes(ctx.ext), code = !['txt', 'md', 'markdown', 'log', 'text'].includes(ctx.ext); let area;
  function show() {
    let el;
    if (rich) { el = h('article', { class: 'paper prose' }); el.innerHTML = clean(ctx.ext.startsWith('m') ? marked.parse(src) : src); }
    else if (ctx.ext === 'json') { let s = src; try { s = JSON.stringify(JSON.parse(src), null, 2); } catch { /* show it as it is */ } el = h('pre', { class: 'paper code' }, s); }
    else el = h('pre', { class: 'paper ' + (code ? 'code' : 'plain') }, src || 'This file is empty. Tap the pencil to write.');
    ctx.root.replaceChildren(el);
  }
  function edit() { area = h('textarea', { class: 'paper area' + (code ? ' code' : ''), spellcheck: 'false', 'aria-label': 'Text', placeholder: 'Write something lovely…' }); area.value = src; area.addEventListener('input', () => { src = area.value; ctx.dirty(); }); ctx.root.replaceChildren(area); }
  ctx.editing ? edit() : show();
  return { editable: true, mime: 'text/plain', setEdit: v => v ? edit() : show(), bytes: () => src === orig ? ctx.bytes : ctx.encode(crlf ? src.replace(/\n/g, '\r\n') : src), close() { } };
}
