import * as store from './store.js';
import { esc, icon, dec, num, plural, sheet, toast } from './ui.js';

export const KIND = { tv: 'Сериал', movie: 'Фильм', ova: 'OVA', ona: 'ONA', special: 'Спешл', tv_special: 'Спешл', music: 'Клип', pv: 'Проморолик', cm: 'Реклама' };
export const STATE = { released: 'вышел', ongoing: 'выходит', anons: 'анонс' };
export const poster = a => (a.poster ? a.poster.mainUrl : a.posterUrl) || '';
export const label = a => a.russian || a.name;
export const pic = (a, cls = '') => `<span class="ph ${cls}">${poster(a) ? `<img src="${esc(poster(a))}" alt="" loading="lazy">` : ''}</span>`;

export function epText(a) {
  if (a.status === 'anons') return 'Анонс';
  if (a.kind === 'movie') return 'Фильм';
  if (a.status === 'ongoing') return `${a.episodesAired || 0} из ${a.episodes || '?'} эп`;
  return `${a.episodes || '?'} эп`;
}

export function row(a, text) {
  const avg = store.average(a), e = store.get(a.id);
  return `<a class="row" href="#/anime/${a.id}">${pic(a)}
    <span class="tx"><b>${esc(label(a))}</b>
      <span class="sub">${esc(epText(a))}${avg ? ` • ${dec(avg)}${icon('star', 'full')}` : ''}${e ? ` • <em class="c-${store.group(e.status)}">${store.statusName(e.status)}</em>` : ''}</span>
      <span class="about">${esc(text)}</span></span>
    <button class="dots" data-act="menu" data-id="${a.id}" aria-label="Добавить в список">${icon('dots')}</button></a>`;
}

export const card = (a, sub) => `<a class="card" href="#/anime/${a.id}">${pic(a)}<b>${esc(label(a))}</b><small>${sub}</small></a>`;

/** Оценка хранится по десятибалльной шкале Shikimori, а показывается пятью звёздами. */
export const stars = score => `<span class="stars">${[1, 2, 3, 4, 5].map(i => {
  const v = score / 2 - i + 1;
  return `<i class="${v >= 1 ? 'on' : v > 0 ? 'half' : ''}">${icon('star')}${v > 0 && v < 1 ? icon('star') : ''}</i>`;
}).join('')}</span>`;

export function statusSheet(a) {
  const e = store.get(a.id);
  sheet(`<h3>${esc(label(a))}</h3>
    ${store.STATUSES.map(([s, n]) => `<button class="opt ${e && store.group(e.status) === s ? 'on' : ''}" data-do="${s}"><i class="dot b-${s}"></i>${n}</button>`).join('')}
    ${e ? '<button class="opt red" data-do="remove">Убрать из списка</button>' : ''}`, (act, _, close) => {
    if (act === 'remove') store.remove(String(a.id)); else store.update(a, { status: act });
    close();
  });
}

export function scoreSheet(a) {
  const e = store.get(a.id), now = e ? e.score : 0;
  sheet(`<h3>${esc(label(a))}</h3><div class="rate">${[1, 2, 3, 4, 5].map(i =>
    `<button data-do="${i}" class="${now >= i * 2 ? 'on' : now === i * 2 - 1 ? 'half' : ''}" aria-label="${i} из 5">${icon('star')}</button>`).join('')}</div>
    ${now ? '<button class="opt red" data-do="0">Убрать оценку</button>' : ''}`, (act, _, close) => {
    store.update(a, { score: Number(act) * 2 });
    close();
  });
}

export const avatar = (url, cls = '') => `<span class="ava ${cls}">${url ? `<img src="${esc(url)}" alt="">` : icon('user')}</span>`;
export const count = (n, a, b, c) => `${num(n)} ${plural(n, a, b, c)}`;
export const loader = '<div class="load"><i></i></div>';
export const failed = '<div class="fail"><p>Не удалось загрузить</p><button class="btn" data-act="retry">Повторить</button></div>';
export const saveFailed = () => toast('Память телефона заполнена, отметка не сохранена');
