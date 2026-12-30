import * as api from './api.js';
import * as store from './store.js';
import { go, back } from './router.js';
import { $, esc, icon, node, num, short, dec, when, plural, toast, sheet, gallery, clean, plain } from './ui.js';
import { KIND, STATE, poster, label, pic, epText, row, card, stars, statusSheet, scoreSheet, avatar, count, loader, failed } from './parts.js';

const known = new Map();                       // тайтлы, которые уже приходили с сервера
const remember = list => { list.forEach(a => known.set(String(a.id), a)); return list; };
const find = id => known.get(String(id)) || store.get(id)?.a;
const who = () => {
  const p = store.profile(), u = api.me();
  return { name: p.name || u?.name || 'Профиль', avatar: p.avatar || u?.avatar || '', status: p.status, since: p.since };
};

function acts(el, map) {
  el.addEventListener('click', e => {
    const b = e.target.closest('[data-act]');
    if (!b || !el.contains(b) || !map[b.dataset.act]) return;
    e.preventDefault(); e.stopPropagation();
    map[b.dataset.act](b);
  });
}
const menu = b => { const a = find(b.dataset.id); if (a) statusSheet(a); };

/** Список, который догружается при прокрутке. next(page) возвращает { html, more }. */
function endless(box, next) {
  let page = 1, on = false, done = false, gen = 0;
  const tail = node('<div class="tail"></div>');
  const io = new IntersectionObserver(x => x[0].isIntersecting && step(), { rootMargin: '900px' });
  async function step() {
    if (on || done) return;
    on = true;
    const g = gen;
    tail.innerHTML = loader;
    try {
      const r = await next(page);
      if (g !== gen) return;
      tail.insertAdjacentHTML('beforebegin', r.html);
      page++; done = !r.more; tail.innerHTML = '';
    } catch {
      if (g !== gen) return;
      done = true; tail.innerHTML = failed;
      $('button', tail).onclick = () => { done = false; step(); };
    }
    on = false;
    if (!done) { io.unobserve(tail); io.observe(tail); }
  }
  const reset = () => { gen++; page = 1; on = done = false; box.replaceChildren(tail); step(); };
  box.append(tail);
  io.observe(tail);
  return { reset };
}

/* ---------- Главная ---------- */

const TABS = [
  ['my', 'Моя вкладка'], ['new', 'Аниме', { status: 'ongoing,released', order: 'aired_on' }],
  ['ongoing', 'Онгоинги', { status: 'ongoing', order: 'popularity' }], ['popular', 'Популярное', { order: 'popularity' }],
  ['movie', 'Фильмы', { kind: 'movie', order: 'popularity' }], ['anons', 'Анонсы', { status: 'anons', order: 'popularity' }],
];

function myFeed() {
  const seen = new Set();
  const w = store.taste();
  const top = Object.entries(w).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const norm = Math.max(0.01, ...top.map(x => x[1]));
  const mine = store.all().map(e => e.id).join(',');
  return async page => {
    if (!top.length) {
      const l = remember(await api.list({ order: 'popularity', page, excludeIds: mine }));
      return { list: l, more: l.length === 20 };
    }
    const sets = await api.lists(top.map(([g]) => ({ genre: g, order: 'popularity', page, limit: 12, excludeIds: mine })));
    const list = remember(sets.flat()).filter(a => !seen.has(a.id) && seen.add(a.id));
    const rank = a => a.genres.reduce((s, g) => s + Math.max(-1, Math.min(1, (w[g.id] || 0) / norm)), 0) / Math.sqrt(a.genres.length || 1) + store.average(a);
    list.sort((a, b) => rank(b) - rank(a));
    return { list, more: sets.some(s => s.length === 12) };
  };
}

export function home() {
  let tab = store.all().length ? 'my' : 'new', feed = myFeed();
  const el = node(`<main class="home"><header class="top"><img class="logo" src="icons/mark.svg" alt="Анитека">
      <span class="sp"></span><a class="ic" href="#/settings" aria-label="Настройки">${icon('gear')}</a><a class="me" href="#/profile" aria-label="Профиль"></a></header>
    <div class="tabs"><a href="#/search?f=1" aria-label="Фильтры">${icon('sliders')}</a>${TABS.map(t => `<button data-act="tab" data-t="${t[0]}">${t[1]}</button>`).join('')}</div>
    <div class="rows"></div></main>`);
  const mark = () => el.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === tab));
  const face = () => { $('.me', el).innerHTML = avatar(who().avatar); };
  const box = endless($('.rows', el), async page => {
    let r;
    if (tab === 'my') r = await feed(page);
    else {
      const list = remember(await api.list({ ...TABS.find(t => t[0] === tab)[2], page }));
      r = { list, more: list.length === 20 };
    }
    return { html: r.list.map(a => row(a, plain(a.description))).join(''), more: r.more };
  });
  acts(el, {
    menu,
    tab: b => {
      tab = b.dataset.t; feed = myFeed(); mark();
      b.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
      box.reset();
    },
  });
  mark(); face();
  return { el, nav: 'home', refresh() { face(); marks(el); } };
}

/** Обновляет строки списка после смены статуса, не перезагружая страницу. */
function marks(el) {
  el.querySelectorAll('.row').forEach(r => {
    const a = find($('.dots', r).dataset.id);
    if (a) r.replaceWith(node(row(a, plain(a.description))));
  });
}

/* ---------- Поиск ---------- */

const ORDERS = [['popularity', 'По популярности'], ['ranked', 'По рейтингу'], ['aired_on', 'По дате выхода'], ['name', 'По алфавиту']];

export function search(q) {
  const f = { search: q.get('q') || '', genre: q.get('genre') || '', kind: '', status: '', season: '', order: 'popularity' };
  let names = [], timer;
  const el = node(`<main><header class="top"><button class="sq" data-act="back" aria-label="Назад">${icon('back')}</button>
      <label class="field">${icon('search')}<input type="search" placeholder="Поиск аниме" enterkeyhint="search" autocomplete="off" value="${esc(f.search)}"></label>
      <button class="sq" data-act="filters" aria-label="Фильтры">${icon('sliders')}</button></header>
    <div class="chips on-top"></div><div class="rows"></div></main>`);
  const input = $('input', el);
  const active = () => f.search || f.genre || f.kind || f.status || f.season || f.order !== 'popularity';
  const box = endless($('.rows', el), async page => {
    const o = { ...f, page };
    if (!o.kind) delete o.kind;
    const list = remember(await api.list(o));
    const html = list.map(a => row(a, plain(a.description))).join('');
    return { html: html || (page === 1 ? '<p class="none">Ничего не найдено</p>' : ''), more: list.length === 20 };
  });
  function chips() {
    const on = [
      ...f.genre.split(',').filter(Boolean).map(g => ['genre:' + g, (names.find(n => n.id === g) || {}).russian || '…']),
      f.kind && ['kind', KIND[f.kind]], f.status && ['status', { ongoing: 'Выходит', released: 'Вышло', anons: 'Анонс' }[f.status]],
      f.season && ['season', f.season], f.order !== 'popularity' && ['order', ORDERS.find(o => o[0] === f.order)[1]],
    ].filter(Boolean);
    const rec = active() ? [] : store.recent();
    $('.chips', el).innerHTML = on.map(([k, n]) => `<button data-act="off" data-k="${k}">${esc(n)}${icon('close')}</button>`).join('') +
      rec.map(r => `<button data-act="again" data-q="${esc(r)}">${esc(r)}</button>`).join('') +
      (rec.length ? `<button data-act="forget" aria-label="Очистить историю">${icon('close')}</button>` : '');
  }
  const run = () => { chips(); box.reset(); };
  const need = async () => { if (!names.length) names = await api.genres(); };
  async function filters() {
    try { await need(); } catch { return toast('Не удалось загрузить жанры'); }
    const d = { ...f }, set = new Set(f.genre.split(',').filter(Boolean)), y = new Date().getFullYear() + 1;
    const pills = (k, list) => `<div class="chips">${list.map(([v, n]) => `<button data-do="set" data-k="${k}" data-v="${v}" class="${d[k] === String(v) ? 'on' : ''}">${n}</button>`).join('')}</div>`;
    const years = [...Array(12)].map((_, i) => [y - i, y - i]).concat([['2010_2015', '2010–2015'], ['2000_2009', '2000–2009'], ['1960_1999', 'до 2000']]);
    const gs = kind => `<div class="chips">${names.filter(g => g.kind === kind && !['12', '539'].includes(g.id)).sort((a, b) => a.russian.localeCompare(b.russian, 'ru'))
      .map(g => `<button data-do="genre" data-v="${g.id}" class="${set.has(g.id) ? 'on' : ''}">${esc(g.russian)}</button>`).join('')}</div>`;
    sheet(`<div class="scroll"><h4>Сортировка</h4>${pills('order', ORDERS)}
      <h4>Статус</h4>${pills('status', [['ongoing', 'Выходит'], ['released', 'Вышло'], ['anons', 'Анонс']])}
      <h4>Тип</h4>${pills('kind', [['tv', 'Сериал'], ['movie', 'Фильм'], ['ova', 'OVA'], ['ona', 'ONA'], ['special', 'Спешл']])}
      <h4>Год</h4>${pills('season', years)}<h4>Жанр</h4>${gs('genre')}<h4>Аудитория</h4>${gs('demographic')}<h4>Тематика</h4>${gs('theme')}</div>
      <button class="btn wide" data-do="go">Показать</button>`, (act, b, close) => {
      if (act === 'go') { Object.assign(f, d, { search: f.search, genre: [...set].join(',') }); close(); return run(); }
      const { k, v } = b.dataset;
      if (act === 'genre') { b.classList.toggle('on', !set.has(v)); set.has(v) ? set.delete(v) : set.add(v); return; }
      const off = d[k] === v && k !== 'order';
      d[k] = off ? '' : v;
      b.parentElement.querySelectorAll('button').forEach(x => x.classList.toggle('on', !off && x === b));
    });
  }
  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => { f.search = input.value.trim(); run(); }, 450);
  });
  input.addEventListener('keydown', e => { if (e.key === 'Enter') input.blur(); });
  input.addEventListener('change', () => { const v = input.value.trim(); if (v.length > 1) store.addRecent(v); });
  acts(el, {
    back, menu, filters,
    again: b => { input.value = f.search = b.dataset.q; run(); },
    forget: () => { store.clearRecent(); chips(); },
    off: b => {
      const [k, v] = b.dataset.k.split(':');
      f[k] = k === 'genre' ? f.genre.split(',').filter(g => g !== v).join(',') : k === 'order' ? 'popularity' : '';
      run();
    },
  });
  chips();
  if (f.genre) need().then(chips, () => {});
  return {
    el, nav: 'search', refresh() { marks(el); },
    shown() { if (q.get('f')) filters(); else if (!active()) input.focus(); },
  };
}

/* ---------- Тайтл ---------- */

const SEASON = { winter: 'Зима', spring: 'Весна', summer: 'Лето', fall: 'Осень' };
const ORIGIN = { original: 'оригинальный сюжет', manga: 'манга', web_manga: 'веб-манга', four_koma_manga: 'ёнкома', novel: 'роман', web_novel: 'веб-роман', visual_novel: 'визуальный роман', light_novel: 'ранобэ', game: 'игра', card_game: 'карточная игра', music: 'музыка', radio: 'радио', book: 'книга', picture_book: 'книга с картинками', mixed_media: 'смешанный', other: 'другое' };
const RATING = { g: '0+', pg: '6+', pg_13: '13+', r: '17+', r_plus: '18+', rx: '18+' };
const season = a => {
  const [s, y] = (a.season || '').split('_');
  return SEASON[s] ? `${SEASON[s]} ${y}` : a.airedOn?.year || a.year || '—';
};

export function anime(id) {
  const el = node('<main class="title"></main>');
  let a = null, sim = null, talk = null, open = false;

  const mineHtml = () => {
    const e = store.get(id), total = a.episodes || 0, s = e && store.group(e.status);
    const tiles = `<div class="tiles">
      <button data-act="status" class="${e ? 't-' + s : ''}">${icon(s === 'completed' ? 'check' : 'mark')}<span>${e ? store.statusName(e.status) : 'В список'}</span></button>
      <button data-act="score" class="${e?.score ? 'lit' : ''}" ${a.status === 'anons' ? 'hidden' : ''}>${icon('star', e?.score ? 'full' : '')}<span>${e?.score ? dec(e.score / 2).replace(',0', '') : 'Оценить'}</span></button>
      <a href="#/anime/${id}/comments">${icon('chat')}<span>${num(a.topic?.commentsCount || 0)}</span></a></div>`;
    if (a.status === 'anons') return tiles;
    const n = e?.episodes || 0;
    return `<div class="eps"><button data-act="less" aria-label="Минус серия" ${n ? '' : 'disabled'}>${icon('minus')}</button>
      <button class="n" data-act="exact"><b>${n} из ${total || '?'}</b><small>${plural(total || 0, 'серии', 'серий', 'серий')} просмотрено</small></button>
      <button data-act="more" aria-label="Плюс серия" ${total && n >= total ? 'disabled' : ''}>${icon('plus')}</button></div>${tiles}`;
  };

  function scores() {
    const by = [5, 4, 3, 2, 1].map(s => [s, a.scoresStats.filter(x => Math.ceil(x.score / 2) === s).reduce((n, x) => n + x.count, 0)]);
    const total = by.reduce((n, x) => n + x[1], 0), max = Math.max(1, total);
    const [big, tail] = [dec(store.average(a), 2).slice(0, 3), dec(store.average(a), 2).slice(3)];
    const e = store.get(id);
    const st = store.STATUSES.map(([s, n]) => [s, n, a.statusesStats.find(x => x.status === s)?.count || 0]);
    const all = st.reduce((n, x) => n + x[2], 0);
    return `<h2>Оценки и списки</h2><div class="stack">
      ${total ? `<section class="dist"><div><strong>${big}<sub>${tail}</sub></strong><small>${count(total, 'оценка', 'оценки', 'оценок')}</small></div>
        <ul>${by.map(([s, n]) => `<li>${s}<i><b style="width:${n / max * 100}%"></b></i></li>`).join('')}</ul></section>` : ''}
      <button class="line" data-act="score" ${a.status === 'anons' ? 'hidden' : ''}><b>Ваша оценка</b><span>${e?.score ? stars(e.score) + 'Изменить' : 'Поставить'}</span></button>
      ${all ? `<section><div class="line"><b>В списках у людей</b><span>${short(all)}</span></div>
        <div class="bar">${st.filter(x => x[2]).map(([s, , n]) => `<i class="b-${s}" style="flex:${n}"></i>`).join('')}</div>
        <div class="legend">${st.map(([s, n, c]) => `<span><i class="dot b-${s}"></i>${n} ${short(c)}</span>`).join('')}</div></section>` : ''}</div>`;
  }

  function details() {
    const role = r => a.personRoles.filter(p => p.rolesRu.includes(r)).map(p => p.person.russian || p.person.name).slice(0, 2).join(', ');
    const rows = [
      ['Сезон', season(a)], a.episodes > 1 && ['Эпизоды', `${a.episodes} эп.${a.duration ? ` по ~${a.duration} мин.` : ''}`],
      a.episodes === 1 && a.duration && ['Длительность', `${a.duration} мин.`], ['Выход', `${KIND[a.kind] || '—'}, ${STATE[a.status] || ''}`],
      a.nextEpisodeAt && ['Следующая серия', when(a.nextEpisodeAt)], a.studios.length && ['Студия', a.studios.map(s => s.name).join(', ')],
      role('Режиссёр') && ['Режиссёр', role('Режиссёр')], role('Автор оригинала') && ['Автор оригинала', role('Автор оригинала')],
      ORIGIN[a.origin] && ['Первоисточник', ORIGIN[a.origin]],
    ].filter(Boolean);
    return `<h2>Подробности</h2><div class="stack">${rows.map(([k, v]) => `<div class="line"><span>${k}</span><em>${esc(v)}</em></div>`).join('')}</div>`;
  }

  function franchise() {
    const parts = [...a.chronology].sort((x, y) => (x.airedOn?.date || '9999').localeCompare(y.airedOn?.date || '9999'));
    if (parts.length < 2) return '';
    const cut = !open && parts.length > 4;
    return `<h2>Франшиза <mark>${parts.length}</mark></h2><div class="stack chain">
      ${(cut ? parts.slice(0, 3) : parts).map(p => `<a href="#/anime/${p.id}" class="${p.id === a.id ? 'now' : ''}">${pic(p)}<span><b>${esc(label(p))}</b><small>${KIND[p.kind] || ''}${p.airedOn?.year ? ' · ' + p.airedOn.year : ''}</small></span>${icon('next')}</a>`).join('')}
      ${cut ? `<button class="line" data-act="parts"><b>Все ${count(parts.length, 'часть', 'части', 'частей')}</b>${icon('next')}</button>` : ''}</div>`;
  }

  function videos() {
    const kinds = [['Трейлеры', ['pv', 'cm', 'character_trailer']], ['Превью', ['episode_preview']], ['Опенинги', ['op']], ['Эндинги', ['ed']], ['Клипы', ['op_ed_clip', 'clip', 'other']]]
      .map(([n, k]) => [n, a.videos.filter(v => k.includes(v.kind) && v.url)]).filter(x => x[1].length);
    return kinds.length ? `<h2>Видео</h2><div class="vids">${kinds.map(([n, v]) => `<button data-act="video" data-n="${n}" data-ids="${a.videos.map((x, i) => (v.includes(x) ? i : '')).filter(x => x !== '').join()}">
      ${v[0].imageUrl ? `<img src="${esc(v[0].imageUrl.replace(/^http:/, 'https:').replace(/^\/\//, 'https://'))}" alt="" loading="lazy">` : ''}<span>${icon('play')}${n}</span></button>`).join('')}</div>` : '';
  }

  function draw() {
    const about = clean(a.descriptionHtml);
    el.innerHTML = `<div class="bg" style="background-image:url('${esc(poster(a))}')"></div>
      <header class="float"><button class="sq" data-act="back" aria-label="Назад">${icon('back')}</button></header>
      ${pic(a, 'big')}
      <h1>${esc(label(a))}${RATING[a.rating] ? `<mark>${RATING[a.rating]}</mark>` : ''}</h1><p class="orig">${esc(a.name)}</p>
      <div class="facts"><span><b>${store.average(a) ? dec(store.average(a)) + icon('star', 'full') : '—'}</b><small>${count(a.scoresStats.reduce((n, x) => n + x.count, 0), 'оценка', 'оценки', 'оценок')}</small></span>
        <span><b>${a.kind === 'movie' && a.duration ? a.duration + ' мин' : epText(a)}</b><small>${a.kind === 'movie' ? 'фильм' : a.duration ? `по ${a.duration} мин` : ''}</small></span>
        <span><b>${season(a)}</b><small>${(KIND[a.kind] || '').replace(/^[А-Я]/, c => c.toLowerCase())} · ${STATE[a.status] || ''}</small></span></div>
      <div class="mine">${mineHtml()}</div>
      ${about ? `<div class="desc"><div>${about}</div><button data-act="unfold">ещё</button></div>` : ''}
      <div class="chips">${a.genres.map(g => `<a href="#/search?genre=${g.id}">${esc(g.russian.toLowerCase())}</a>`).join('')}</div>
      ${a.screenshots.length ? `<h2>Кадры <mark>${a.screenshots.length}</mark></h2><div class="strip shots">${a.screenshots.map((s, i) => `<button data-act="shot" data-i="${i}"><img src="${esc(s.x332Url)}" alt="" loading="lazy"></button>`).join('')}</div>` : ''}
      ${videos()}<div class="fr">${franchise()}</div><div class="sc">${scores()}</div>${details()}
      <div class="sim"></div><div class="talk"></div>`;
    const d = $('.desc', el);
    if (d) requestAnimationFrame(() => { if (d.firstElementChild.scrollHeight <= d.firstElementChild.clientHeight + 4) d.classList.add('open'); });
    if (sim) drawSim();
    if (talk) drawTalk();
  }
  const drawSim = () => {
    if (sim.length) $('.sim', el).innerHTML = `<h2>Рекомендуем также</h2><div class="strip">${sim.map(x => card(x, `${icon('star', 'full')} ${dec(store.average(x))} · ${KIND[x.kind] || ''}`)).join('')}</div>`;
  };
  const drawTalk = () => {
    $('.talk', el).innerHTML = `<h2>Комментарии <a href="#/anime/${id}/comments">Показать все</a></h2>${talk.length ? talk.map(c => comment(c)).join('') : '<p class="none">Комментариев пока нет</p>'}`;
  };

  async function load() {
    el.innerHTML = `<header class="float"><button class="sq" data-act="back" aria-label="Назад">${icon('back')}</button></header>${loader}`;
    try { a = await api.title(id); } catch { $('.load', el).outerHTML = failed; return; }
    remember([{ ...known.get(id), ...a }]);
    draw();
    store.touch(a);
    api.similar(a).then(x => { sim = remember(x); drawSim(); }).catch(() => {});
    if (a.topic) api.comments(a.topic.id, 1, 4).then(x => { talk = x.slice(0, 4); drawTalk(); }).catch(() => {});
  }

  const step = d => store.update(a, { episodes: (store.get(id)?.episodes || 0) + d });
  acts(el, {
    back, retry: load, reveal, unblur,
    status: () => statusSheet(a), score: () => scoreSheet(a), more: () => step(1), less: () => step(-1),
    exact: () => sheet(`<h3>Просмотрено серий</h3><input class="num" type="number" inputmode="numeric" min="0" value="${store.get(id)?.episodes || 0}"><button class="btn wide" data-do="ok">Готово</button>`, (_, b, close, box) => {
      store.update(a, { episodes: Math.max(0, parseInt($('input', box).value, 10) || 0) });
      close();
    }),
    unfold: b => b.parentElement.classList.add('open'),
    shot: b => gallery(a.screenshots.map(s => s.originalUrl), Number(b.dataset.i)),
    parts: () => { open = true; $('.fr', el).innerHTML = franchise(); },
    video: b => sheet(`<h3>${b.dataset.n}</h3><div class="scroll">${b.dataset.ids.split(',').map(i => a.videos[i]).filter(v => /^(https?:)?\/\//.test(v.url)).map(v => `<a class="opt" target="_blank" rel="noopener noreferrer" href="${esc(v.url)}">${icon('play')}${esc(v.name || b.dataset.n)}</a>`).join('')}</div>`, () => {}),
  });
  load();
  return {
    el, nav: 'home',
    refresh() { if (a) { $('.mine', el).innerHTML = mineHtml(); $('.sc', el).innerHTML = scores(); } },
  };
}

/* ---------- Комментарии ---------- */

const reveal = b => b.parentElement.classList.add('seen');
const unblur = b => b.classList.add('seen');

function comment(c, reply = false) {
  const html = clean(c.html_body), hide = /class="(spoiler|blur)"/.test(html);
  return `<article class="com">${avatar(c.user?.image?.x80 || c.user?.avatar)}<div><header><b>${esc(c.user?.nickname || 'Гость')}</b><time>${when(c.created_at)}</time></header>
    <div class="body ${hide ? 'hid' : ''}">${hide ? '<button data-act="reveal">Комментарий может содержать спойлер.<b>Нажмите, чтобы прочитать</b></button>' : ''}<div>${html}</div></div>
    ${reply ? `<button class="re" data-act="reply" data-id="${c.id}" data-u="${c.user_id}" data-n="${esc(c.user?.nickname)}">Ответить</button>` : ''}</div></article>`;
}

export function comments(id) {
  let a = null, to = null;
  const el = node(`<main class="talks"><header class="top"><button class="sq" data-act="back" aria-label="Назад">${icon('back')}</button><h1>Комментарии</h1></header><div class="rows"></div></main>`);
  const box = endless($('.rows', el), async page => {
    a ||= await api.title(id);
    if (!a.topic) return { html: '<p class="none">Комментариев пока нет</p>', more: false };
    const l = await api.comments(a.topic.id, page), more = l.length > 20;
    return { html: l.slice(0, 20).map(c => comment(c, !!api.me())).join('') || (page === 1 ? '<p class="none">Комментариев пока нет</p>' : ''), more };
  });
  if (api.me()) {
    el.append(node(`<form class="write"><p hidden></p><textarea rows="1" placeholder="Комментарий"></textarea><button aria-label="Отправить">${icon('send')}</button></form>`));
    const form = $('form', el), area = $('textarea', form);
    area.addEventListener('input', () => { area.style.height = 'auto'; area.style.height = Math.min(140, area.scrollHeight) + 'px'; });
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const text = area.value.trim(), b = $('button', form);
      if (!text || !a?.topic || b.disabled) return;
      b.disabled = true;
      try {
        const r = await api.postComment(a.topic.id, (to ? `[comment=${to.id};${to.u}], ` : '') + text);
        store.addComment({ id: r.id, anime: id, title: label(a), text, t: Date.now() });
        area.value = ''; area.style.height = 'auto'; to = null; $('p', form).hidden = true;
        box.reset();
      } catch { toast('Не удалось отправить'); }
      b.disabled = false;
    });
  }
  acts(el, {
    back, reveal, unblur,
    reply: b => {
      to = { id: b.dataset.id, u: b.dataset.u };
      const p = $('form p', el); p.hidden = false; p.textContent = 'Ответ для ' + b.dataset.n;
      $('textarea', el).focus();
    },
  });
  return { el, nav: '' };
}

/* ---------- Закладки ---------- */

const SORTS = [['updated', 'По дате изменения'], ['score', 'По оценке'], ['name', 'По алфавиту'], ['year', 'По году']];

export function lists(status, q) {
  let tab = status || (store.inList('watching').length ? 'watching' : 'completed'), rated = q.get('rated') || '', sort = q.get('sort') || 'updated';
  const el = node('<main class="marks"></main>');
  function draw() {
    const all = store.inList(tab).filter(e => e.a);
    const show = all.filter(e => !rated || (rated === 'yes') === Boolean(e.score));
    show.sort({ updated: (x, y) => y.updatedAt - x.updatedAt, score: (x, y) => y.score - x.score || y.updatedAt - x.updatedAt, name: (x, y) => label(x.a).localeCompare(label(y.a), 'ru'), year: (x, y) => (y.a.year || 0) - (x.a.year || 0) }[sort]);
    const left = $('.tabs', el)?.scrollLeft || 0, n = all.filter(e => e.score).length;
    el.innerHTML = `<header class="top"><h1>Закладки</h1></header>
      <div class="tabs">${store.STATUSES.map(([s, name]) => `<button data-act="tab" data-t="${s}" class="${s === tab ? 'on' : ''}">${name} <small>${store.inList(s).length}</small></button>`).join('')}</div>
      <div class="chips on-top">${[['', 'Все', all.length], ['yes', 'С оценкой', n], ['no', 'Без оценки', all.length - n]].map(([k, name, c]) => `<button data-act="rated" data-k="${k}" class="${k === rated ? 'on' : ''}">${name} ${c}</button>`).join('')}
        <button data-act="sort">${icon('sliders')}${SORTS.find(s => s[0] === sort)[1]}</button></div>
      <div class="rows">${show.map(e => `<a class="row small" href="#/anime/${e.id}">${pic(e.a)}<span class="tx"><b>${esc(label(e.a))}</b>
        <span class="sub">${e.a.kind === 'movie' ? 'Фильм' : `${e.episodes} из ${e.a.episodes || '?'} эп`}${e.a.year ? ' • ' + e.a.year : ''}</span>${e.score ? stars(e.score) : ''}</span>
        <button class="dots" data-act="menu" data-id="${e.id}" aria-label="Изменить список">${icon('dots')}</button></a>`).join('') || '<p class="none">Здесь пока пусто</p>'}</div>`;
    $('.tabs', el).scrollLeft = left;
  }
  acts(el, {
    menu, tab: b => { tab = b.dataset.t; draw(); }, rated: b => { rated = b.dataset.k; draw(); },
    sort: () => sheet(SORTS.map(([k, n]) => `<button class="opt ${k === sort ? 'on' : ''}" data-do="${k}">${n}</button>`).join(''), (k, _, close) => { sort = k; close(); draw(); }),
  });
  draw();
  return { el, nav: 'lists', refresh: draw, shown() { $('.tabs .on', el)?.scrollIntoView({ inline: 'center', block: 'nearest' }); } };
}

/* ---------- Профиль ---------- */

function gauge(s) {
  const parts = ['planned', 'watching', 'completed', 'on_hold', 'dropped'].map(k => [k, s.by[k]]).filter(x => x[1]);
  const R = 110, L = Math.PI * R, gap = parts.length > 1 ? 24 : 0, room = L - gap * (parts.length - 1);
  // Самым малым долям даём заметную длину, остальное делим по размеру.
  const min = 8, big = parts.map(p => Math.max(min, p[1] / s.total * room)), k = room / big.reduce((a, b) => a + b, 0);
  let at = 0;
  const arcs = parts.map(([c], i) => {
    const len = big[i] * k, r = `<path class="s-${c}" d="M20 130a110 110 0 0 1 220 0" stroke-dasharray="${len} 999" stroke-dashoffset="${-at}"/>`;
    at += len + gap;
    return r;
  }).join('');
  return `<svg class="gauge" viewBox="0 0 260 145" role="img" aria-label="Всего ${s.total}"><path class="s-none" d="M20 130a110 110 0 0 1 220 0"/>${arcs}
    <text x="130" y="108" class="v">${num(s.total)}</text><text x="130" y="130">${plural(s.total, 'релиз', 'релиза', 'релизов')}</text></svg>`;
}

function duration(min) {
  const d = Math.floor(min / 1440), h = Math.floor(min % 1440 / 60);
  return d ? `${count(d, 'день', 'дня', 'дней')}${h ? ' ' + count(h, 'час', 'часа', 'часов') : ''}` : h ? count(h, 'час', 'часа', 'часов') : count(min, 'минута', 'минуты', 'минут');
}

export function profile() {
  let tab = 'stats';
  const el = node('<main class="prof"></main>');
  const panes = {
    stats() {
      const s = store.stats(), max = Math.max(1, ...s.days.map(d => d.n));
      const tag = (n, l) => (l.length ? `<p><b>${n}:</b> ${l.map(g => `<a href="#/search?genre=${g.id}">${esc(g.name)} ${g.pct}%</a>`).join(', ')}</p>` : '');
      const tags = tag('Жанры', s.genres) + tag('Аудитория', s.audience) + tag('Тематика', s.themes);
      return `<section class="box"><h3>В списках</h3>${gauge(s)}<div class="legend two">${store.STATUSES.map(([k, n]) => `<a href="#/lists/${k}"><i class="dot b-${k}"></i>${n} <b>${s.by[k]}</b></a>`).join('')}</div></section>
        <div class="pair"><section class="box"><strong>${num(s.episodes)}</strong><small>${plural(s.episodes, 'серия просмотрена', 'серии просмотрено', 'серий просмотрено')}</small></section>
          <section class="box"><strong>${duration(s.minutes)}</strong><small>время просмотра</small></section></div>
        ${tags ? `<section class="box tags">${tags}</section>` : ''}
        <section class="box"><h3>Динамика просмотра серий</h3><div class="days">${s.days.map(d => `<span><em>${d.n || ''}</em><i style="height:${d.n / max * 90}px"></i><small>${new Date(d.day).getDate()}</small></span>`).join('')}</div></section>`;
    },
    scores() {
      const l = store.all().filter(e => e.score && e.a).sort((a, b) => (b.scoredAt || b.updatedAt) - (a.scoredAt || a.updatedAt));
      return l.length ? `<div class="grid">${l.map(e => `<a class="card" href="#/anime/${e.id}"><span class="rel">${pic(e.a)}<u>${icon('star')}${dec(e.score / 2).replace(',0', '')}</u></span><b>${esc(label(e.a))}</b><small>${when(e.scoredAt || e.updatedAt)}</small></a>`).join('')}</div>` : '<p class="none">Оценок пока нет</p>';
    },
    talk() {
      const l = store.comments();
      return l.length ? l.map(c => `<a class="box said" href="#/anime/${c.anime}/comments"><b>${esc(c.title)}</b><p>${esc(c.text)}</p><small>${when(c.t)}</small></a>`).join('') : '<p class="none">Комментариев пока нет</p>';
    },
  };
  function draw() {
    const u = who();
    el.innerHTML = `<header class="top"><span class="sp"></span><a class="sq" href="#/settings" aria-label="Настройки">${icon('gear')}</a></header>
      <section class="head">${avatar(u.avatar, 'xl')}<h1>${esc(u.name)}</h1><p>на проекте с ${new Date(u.since).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' }).replace(' г.', '')}</p>
        ${u.status ? `<p class="st">${esc(u.status)}</p>` : ''}<button class="btn" data-act="edit">${icon('pen')}Редактировать профиль</button></section>
      <section class="panel"><div class="seg">${[['stats', 'chart', 'Статистика'], ['scores', 'star', 'Оценки'], ['talk', 'chat', 'Комментарии']].map(([k, i, n]) => `<button data-act="tab" data-t="${k}" class="${k === tab ? 'on' : ''}">${icon(i)}${n}</button>`).join('')}</div>
        <div class="pane">${panes[tab]()}</div></section>`;
  }
  acts(el, {
    tab: b => { const x = $('.seg', el).scrollLeft; tab = b.dataset.t; draw(); $('.seg', el).scrollLeft = x; },
    edit() {
      const p = store.profile(); let img = p.avatar;
      sheet(`<h3>Профиль</h3><button class="pick" data-do="pick">${avatar(who().avatar, 'xl')}</button><input type="file" accept="image/*" hidden>
        <input class="txt" name="n" maxlength="30" placeholder="Имя" value="${esc(p.name)}"><input class="txt" name="s" maxlength="80" placeholder="Статус" value="${esc(p.status)}">
        <button class="btn wide" data-do="ok">Сохранить</button>`, (act, b, close, box) => {
        if (act === 'ok') { store.setProfile({ name: $('[name=n]', box).value.trim(), status: $('[name=s]', box).value.trim(), avatar: img }); return close(); }
        const file = $('[type=file]', box);
        file.onchange = async () => {
          if (!file.files[0]) return;
          try { img = await shrink(file.files[0]); b.innerHTML = avatar(img, 'xl'); } catch { toast('Не удалось открыть картинку'); }
        };
        file.click();
      });
    },
  });
  draw();
  return { el, nav: 'profile', refresh: draw };
}

async function shrink(file) {
  const url = URL.createObjectURL(file);
  try {
    const im = new Image(); im.src = url; await im.decode();
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const s = Math.min(im.width, im.height);
    c.getContext('2d').drawImage(im, (im.width - s) / 2, (im.height - s) / 2, s, s, 0, 0, 256, 256);
    return c.toDataURL('image/jpeg', 0.85);
  } finally { URL.revokeObjectURL(url); }
}

/* ---------- Настройки ---------- */

export function settings() {
  const el = node('<main class="set"></main>');
  function draw() {
    const u = api.me();
    el.innerHTML = `<header class="top"><button class="sq" data-act="back" aria-label="Назад">${icon('back')}</button><h1>Настройки</h1></header>
      ${api.canLogin() ? `<h2>Shikimori</h2><div class="stack">${u ? `<div class="line"><b>${esc(u.name)}</b>${avatar(u.avatar)}</div>
        <button class="line" data-act="sync"><b>Синхронизировать</b></button><button class="line red" data-act="logout"><b>Выйти</b></button>` : '<button class="line" data-act="login"><b>Войти</b></button>'}</div>` : ''}
      <h2>Данные</h2><div class="stack"><button class="line" data-act="save"><b>Сохранить копию</b></button><button class="line" data-act="load"><b>Восстановить из копии</b></button>
        <button class="line red" data-act="wipe"><b>Удалить всё</b></button></div><input type="file" accept=".json,application/json" hidden>
      <p class="src">Данные: <a href="https://shikimori.io" target="_blank" rel="noopener">Shikimori</a></p>`;
  }
  const sync = async () => {
    try { await store.pull(); toast('Списки обновлены'); } catch { toast('Не удалось связаться с Shikimori'); }
  };
  acts(el, {
    back, sync,
    login() {
      sheet(`<h3>Вход через Shikimori</h3><a class="btn wide" target="_blank" rel="noopener" href="${esc(api.loginUrl())}">Получить код</a>
        <input class="txt" placeholder="Код" autocomplete="off" autocapitalize="off"><button class="btn wide" data-do="ok">Войти</button>`, async (_, b, close, box) => {
        const code = $('input', box).value.trim();
        if (!code || b.disabled) return;
        b.disabled = true;
        try { await api.login(code); close(); draw(); await sync(); } catch { toast('Код не подошёл'); b.disabled = false; }
      });
    },
    logout() { api.logout(); draw(); },
    async save() {
      const name = `aniteka-${new Date().toLocaleDateString('sv')}.json`, file = new File([store.dump()], name, { type: 'application/json' });
      if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); } catch { /* отменено */ } return; }
      const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    },
    load() {
      const f = $('[type=file]', el);
      f.onchange = async () => {
        if (!f.files[0]) return;
        try { store.restore(await f.files[0].text()); toast('Копия восстановлена'); } catch { toast('Это не копия Анитеки'); }
        f.value = '';
      };
      f.click();
    },
    wipe: () => sheet(`<h3>Удалить все списки и оценки${api.me() ? ' с телефона' : ''}?</h3><button class="opt red" data-do="yes">Удалить</button><button class="opt" data-do="no">Отмена</button>`, (k, _, close) => {
      if (k === 'yes') { store.wipe(); go('#/home'); }
      close();
    }),
  });
  draw();
  return { el, nav: '', refresh: draw };
}
