export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const $ = (s, el = document) => el.querySelector(s);
export const node = html => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };

const P = {
  home: '<path d="M4 11 12 4l8 7v9h-5.5v-6h-5v6H4z"/>',
  mark: '<path d="M6 4h12v16.5l-6-4.6-6 4.6z"/>',
  user: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="10" r="3"/><path d="M6.2 18.4c1.2-2 3.2-3 5.8-3s4.6 1 5.8 3"/>',
  search: '<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5.5 5.5"/>',
  gear: '<path d="M10.2 5.3L10.4 2.7L13.6 2.7L13.8 5.3L15.4 6.0L17.4 4.3L19.7 6.6L18.0 8.6L18.7 10.2L21.3 10.4L21.3 13.6L18.7 13.8L18.0 15.4L19.7 17.4L17.4 19.7L15.4 18.0L13.8 18.7L13.6 21.3L10.4 21.3L10.2 18.7L8.6 18.0L6.6 19.7L4.3 17.4L6.0 15.4L5.3 13.8L2.7 13.6L2.7 10.4L5.3 10.2L6.0 8.6L4.3 6.6L6.6 4.3L8.6 6.0Z"/><circle cx="12" cy="12" r="2.8"/>',
  back: '<path d="M20 12H4.5M11 5l-7 7 7 7"/>',
  dots: '<g fill="currentColor" stroke="none"><circle cx="12" cy="5.5" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="12" cy="18.5" r="1.7"/></g>',
  sliders: '<path d="M3 8h9M18 8h3M3 16h3M12 16h9"/><circle cx="15" cy="8" r="2.6"/><circle cx="9" cy="16" r="2.6"/>',
  check: '<circle cx="12" cy="12" r="9"/><path d="m8 12.3 2.8 2.8L16.2 9.5"/>',
  star: '<path d="m12 3.5 2.6 5.5 6 .8-4.4 4.2 1.1 6L12 17.1 6.7 20l1.1-6L3.4 9.8l6-.8z"/>',
  chat: '<path d="M12 4c5 0 9 3.3 9 7.5S17 19 12 19c-1 0-2-.1-2.9-.4L4 20l1.3-3.6C3.9 15.1 3 13.4 3 11.5 3 7.3 7 4 12 4zM8 10h8M8 13.5h5"/>',
  chart: '<path d="M6 20v-7M12 20V4M18 20V9" stroke-width="3"/>',
  pen: '<path d="m4 20 1-4.5L16 4.5 19.5 8l-11 11z"/>',
  next: '<path d="m9 5 7 7-7 7"/>',
  play: '<path d="M7 4.5v15l12-7.5z" fill="currentColor"/>',
  close: '<path d="M5 5l14 14M19 5 5 19"/>',
  minus: '<path d="M5 12h14"/>', plus: '<path d="M5 12h14M12 5v14"/>',
  send: '<path d="M4 12 20 4l-5 16-3.5-6.5z"/>',
};
export const icon = (n, cls = '') => `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${P[n]}</svg>`;

export const plural = (n, a, b, c) => {
  const x = Math.abs(n) % 100, y = x % 10;
  return x > 10 && x < 20 ? c : y === 1 ? a : y > 1 && y < 5 ? b : c;
};
export const num = n => Number(n).toLocaleString('ru-RU');
export const short = n => (n < 1000 ? String(n) : (n < 10000 ? (n / 1000).toFixed(1).replace('.0', '').replace('.', ',') : num(Math.round(n / 1000))) + ' тыс.');
export const dec = (n, d = 1) => n.toFixed(d).replace('.', ',');
export function when(t) {
  const d = new Date(t), y = d.getFullYear() !== new Date().getFullYear();
  const day = d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', ...(y ? { year: 'numeric' } : {}) }).replace(' г.', '');
  return `${day} в ${d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}`;
}

export function toast(text) {
  $('.toast')?.remove();
  const el = node(`<div class="toast" role="status">${esc(text)}</div>`);
  document.body.append(el);
  setTimeout(() => el.remove(), 2600);
}

/** Нижняя шторка. Возвращает функцию закрытия. */
export function sheet(html, onClick) {
  const el = node(`<div class="shade"><div class="sheet" role="dialog" aria-modal="true"><i class="grip"></i>${html}</div></div>`);
  const close = () => { el.classList.remove('on'); setTimeout(() => el.remove(), 200); };
  el.addEventListener('click', e => {
    if (e.target === el) return close();
    const b = e.target.closest('[data-do]');
    if (b) onClick(b.dataset.do, b, close, el);
  });
  document.body.append(el);
  requestAnimationFrame(() => el.classList.add('on'));
  return close;
}
export const closeOverlays = () => document.querySelectorAll('.shade,.gallery').forEach(x => x.remove());

export function gallery(urls, at) {
  const el = node(`<div class="gallery"><button class="sq" aria-label="Закрыть">${icon('close')}</button>
    <div class="reel">${urls.map(u => `<div><img src="${esc(u)}" alt="" loading="lazy"></div>`).join('')}</div></div>`);
  el.addEventListener('click', e => { if (e.target.tagName !== 'IMG') el.remove(); });
  document.body.append(el);
  const reel = $('.reel', el);
  reel.scrollLeft = reel.clientWidth * at;
}

/* Текст с Shikimori приходит готовой разметкой. Оставляем только безопасное. */
const KEEP = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'S', 'DEL', 'BR', 'P', 'UL', 'OL', 'LI', 'BLOCKQUOTE']);
const safeUrl = u => { try { const x = new URL(u, 'https://shikimori.io'); return /^https?:$/.test(x.protocol) ? x.href : ''; } catch { return ''; } };
export function clean(html) {
  const doc = new DOMParser().parseFromString(html || '', 'text/html');
  const walk = from => {
    let out = '';
    for (const n of from.childNodes) {
      if (n.nodeType === 3) { out += esc(n.data); continue; }
      if (n.nodeType !== 1) continue;
      const c = n.classList, tag = n.tagName;
      if (['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'SVG', 'FORM'].includes(tag) || c.contains('b-replies') || c.contains('marker')) continue;
      if (c.contains('b-spoiler_block') || c.contains('b-spoiler')) {
        const label = n.querySelector(':scope > span, :scope > label');
        const body = n.cloneNode(true);
        body.querySelector(':scope > span, :scope > label')?.remove();
        out += `<details class="spoiler"><summary>${esc(label?.textContent.trim() || 'спойлер')}</summary>${walk(body)}</details>`;
      } else if (c.contains('b-spoiler_inline')) out += `<span class="blur" data-act="unblur">${walk(n)}</span>`;
      else if (c.contains('b-quote') || c.contains('b-quote-v2')) {
        const who = n.querySelector('.quoteable'), q = n.querySelector('.quote-content');
        out += `<blockquote>${who ? `<b>${esc(who.textContent.trim())}</b><br>` : ''}${walk(q || n)}</blockquote>`;
      } else if (c.contains('b-mention')) out += `<b class="at">${esc((n.querySelector('span') || n).textContent.trim())}</b>`;
      else if (tag === 'IMG') {
        const u = safeUrl(n.getAttribute('src'));
        if (u) out += `<img src="${esc(u)}" alt="" loading="lazy"${c.contains('smiley') ? ' class="smile"' : ''}>`;
      } else if (tag === 'A') {
        const u = safeUrl(n.getAttribute('href'));
        const inner = walk(n), m = u.match(/^https:\/\/shikimori\.\w+\/animes\/[a-z]*(\d+)/);
        out += m ? `<a href="#/anime/${m[1]}">${inner}</a>`
          : u && !/^https:\/\/shikimori\./.test(u) ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${inner}</a>` : inner;
      } else if (KEEP.has(tag)) out += tag === 'BR' ? '<br>' : `<${tag}>${walk(n)}</${tag}>`;
      else if (tag === 'DIV') out += `<div>${walk(n)}</div>`;
      else out += walk(n);
    }
    return out;
  };
  return walk(doc.body);
}
export const plain = bb => String(bb || '').replace(/\[\/?[^\]]+\]/g, '').replace(/\s+/g, ' ').trim();
