/* Управление сайтом: формы правят копию data/catalog.js и data/site.js, «Опубликовать» записывает их через Store.
   Весь текст выводится через textContent и value, поэтому код в названиях товаров не выполняется. */
(function () {
  'use strict';
  const app = document.getElementById('app');
  if (window.top !== window.self) { app.textContent = 'Откройте управление сайтом в отдельной вкладке.'; return; }

  /* ---------- мелочи ---------- */
  function h(tag, props, ...kids) {
    const e = document.createElement(tag);
    Object.entries(props || {}).forEach(([k, v]) => {
      if (v == null || v === false) return;
      if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k === 'class') e.className = v;
      else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'hidden') e[k] = v;
      else e.setAttribute(k, v === true ? '' : v);
    });
    kids.flat(9).forEach((c) => { if (c != null && c !== false) e.append(c); });
    return e;
  }
  const copy = (x) => JSON.parse(JSON.stringify(x));
  const rub = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0') + '\u00a0₽';
  const clean = (t) => String(t).replace(/[\s\u00a0]+/g, ' ').trim();
  const num = (t) => { const d = String(t).replace(/[^\d-]/g, ''); return d && d !== '-' ? parseInt(d, 10) : 0; };
  const TR = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya' };
  const slug = (t) => t.toLowerCase().replace(/[а-яё]/g, (c) => TR[c]).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'x';
  function freeId(t, list) { const s = slug(t); let id = s, n = 2; while (list.some((x) => x.id === id)) id = s + '-' + n++; return id; }
  const PATHS = { x: 'M6 6l12 12M18 6L6 18', up: 'M12 19V5M6 11l6-6 6 6', left: 'M15 5l-7 7 7 7', plus: 'M12 5v14M5 12h14' };
  function icon(n) {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', PATHS[n]); s.append(p); return s;
  }
  const ib = (n, label, onclick) => h('button', { type: 'button', class: 'ib', 'aria-label': label, title: label, onclick }, icon(n));
  const addBtn = (t, onclick) => h('button', { type: 'button', class: 'add', onclick }, icon('plus'), t);

  /* ---------- данные ---------- */
  let base = null, cur = null, photos = {}, listState = { q: '', cat: '', n: 60 };
  const shot = (p) => (photos[p] ? photos[p].url : '../' + p.replace('img/p/', 'img/s/'));
  const SECTIONS = { shop: 'Контакты и часы', ratings: 'Рейтинги', texts: 'Тексты', benefits: 'Плашки на главной', delivery: 'Доставка', payment: 'Оплата', info: 'Окна «Гарантия», «Рассрочка», «Доставка»', tradein: 'Трейд-ин', repair: 'Ремонт' };
  function changes() {
    const out = [], B = new Map(base.catalog.items.map((i) => [i.id, i])), C = new Map(cur.catalog.items.map((i) => [i.id, i]));
    C.forEach((i, id) => { if (!B.has(id)) out.push('Новый товар: ' + (i.name || 'без названия')); else if (!Store.same(i, B.get(id))) out.push('Изменён товар: ' + i.name); });
    B.forEach((i, id) => { if (!C.has(id)) out.push('Удалён товар: ' + i.name); });
    if (!Store.same(base.catalog.types, cur.catalog.types)) out.push('Виды техники');
    Object.keys(SECTIONS).forEach((k) => { if (!Store.same(base.site[k], cur.site[k])) out.push(SECTIONS[k]); });
    return out;
  }
  let timer = 0;
  function touch() { clearTimeout(timer); timer = setTimeout(bar, 150); }
  window.addEventListener('beforeunload', (e) => { if (cur && changes().length) e.preventDefault(); });

  /* ---------- проверка перед публикацией ---------- */
  const LOCKED = { ip18pro: 1, ipduo: 1 }; /* на них держится первый экран сайта */
  function problems() {
    const out = [], names = {}, add = (t, to) => out.push([t, to]);
    cur.catalog.items.forEach((i) => {
      const to = '#/item/' + i.id, n = i.name || 'Товар без названия';
      if (!i.name) add('Товар без названия', to);
      else if (names[i.name.toLowerCase()]) add(n + ': такое название уже есть у другого товара', to);
      names[i.name.toLowerCase()] = 1;
      if (!cur.catalog.types.some((t) => t.id === i.cat)) add(n + ': выберите вид техники', to);
      if (!i.brand) add(n + ': укажите бренд', to);
      if (i.vars) {
        if (!i.vars.length) add(n + ': добавьте хотя бы один вариант', to);
        if (i.vars.some((v) => !(v[3] > 0))) add(n + ': у каждого варианта нужна цена', to);
        i.vars.forEach((v) => { if (v[2] && !i.colors.some((c) => c[0] === v[2])) add(n + ': цвета «' + v[2] + '» нет в списке цветов', to); });
        if (new Set(i.vars.map((v) => v.slice(0, 3).join('|'))).size !== i.vars.length) add(n + ': варианты не должны повторяться', to);
        [0, 1, 2].forEach((k) => { if (i.vars.some((v) => v[k]) && i.vars.some((v) => !v[k])) add(n + ': заполните ' + ['память', 'SIM', 'цвет'][k] + ' у всех вариантов или ни у одного', to); });
      }
      if (!(i.mem && i.mem.length) && !(i.price > 0)) add(n + ': укажите цену', to);
      (i.mem || []).forEach((m) => { if (!m[0] || !(m[1] > 0)) add(n + ': у каждого варианта нужны название и цена', to); });
      (i.sim || []).forEach((s) => { if (!s[0]) add(n + ': назовите версию SIM', to); });
      if (!i.colors.length) add(n + ': добавьте хотя бы один цвет', to);
      if (i.colors.length > 1 && i.colors.some((c) => !c[0])) add(n + ': если цветов несколько, назовите каждый', to); /* один цвет без названия — выбора цвета нет */
      if ([i.colors, i.mem || [], i.sim || []].some((l) => new Set(l.map((x) => x[0])).size !== l.length)) add(n + ': названия цветов и вариантов не должны повторяться', to);
      if (i.photos && Object.keys(i.photos).length && i.colors[0] && !(i.photos[i.colors[0][0]] || []).length) add(n + ': добавьте фото первому цвету, он показывается в каталоге', to);
      if (i.id === 'ip18pro' && !((i.mem || []).length && (i.sim || []).length)) add(n + ': на первом экране нужны варианты памяти и SIM', to);
    });
    cur.catalog.types.forEach((t) => { if (!t.label) add('Вид техники без названия', '#/types'); });
    const s = cur.site.shop;
    if (!/^\+7\d{10}$/.test(s.tel) || !/^\+7\d{10}$/.test(s.tel2)) add('Телефон должен быть в виде +7 и ещё 10 цифр', '#/shop');
    if (![s.tg, s.wa, s.map].every((u) => /^https:\/\/\S+\.\S+/.test(u))) add('Ссылки на Telegram, WhatsApp и карту должны начинаться с https://', '#/shop');
    if (![s.open, s.close].every((t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t))) add('Укажите часы работы', '#/shop');
    if (!s.addr || !s.city) add('Укажите город и адрес', '#/shop');
    cur.site.ratings.forEach((r) => { if (!(r.v >= 1 && r.v <= 5) || !/^https:\/\//.test(r.href)) add('Рейтинг: оценка от 1 до 5 и ссылка с https://', '#/shop'); });
    if (Object.values(cur.site.texts).some((t) => !t)) add('Есть пустой текст', '#/texts');
    if (!cur.site.tradein.Apple.length) add('В трейд-ин нужна хотя бы одна модель Apple', '#/tradein');
    Object.values(cur.site.tradein).flat().forEach((m) => { if (!m[0] || !(m[1] > 0) || !m[2].length) add('Трейд-ин: у модели «' + (m[0] || 'без названия') + '» нужны цена и память', '#/tradein'); });
    return out.filter((x, i) => out.findIndex((y) => y[0] === x[0] && y[1] === x[1]) === i);
  }

  /* ---------- поля ---------- */
  let ids = 0;
  function field(label, o, k, opt = {}) {
    const num0 = opt.type === 'num', v = o[k] == null ? '' : o[k];
    const set = (e) => { const t = e.target.value; o[k] = num0 ? num(t) : opt.long ? t.replace(/\s+$/, '') : clean(t); if (opt.optional && !o[k]) delete o[k]; if (opt.after) opt.after(); touch(); };
    const el = opt.long ? h('textarea', { rows: opt.long, value: v, oninput: set })
      : opt.options ? h('select', { onchange: set }, opt.options.map((x) => h('option', { value: x[0] }, x[1])))
        : h('input', { type: opt.type && !num0 ? opt.type : 'text', inputmode: num0 ? 'numeric' : null, value: num0 && v === 0 && !opt.zero ? '' : v, placeholder: opt.ph, list: opt.list, oninput: set });
    if (opt.options) el.value = v;
    if (!opt.hint) return h('label', { class: 'f' }, h('span', {}, label), el);
    const id = 'h' + ++ids; el.setAttribute('aria-describedby', id);
    return h('div', { class: 'f' }, h('label', { class: 'f' }, h('span', {}, label), el), h('small', { id }, opt.hint));
  }
  /* список строк [a, b, …]: правка, порядок, добавление, удаление */
  function rows(list, cols, add, opt = {}) {
    const box = h('div', { class: 'rows' });
    function draw() {
      box.replaceChildren(...list.map((r, n) => h('div', { class: 'row c' + cols.length },
        cols.map((c) => h('input', { type: 'text', 'aria-label': c.t, placeholder: c.t, class: c.num ? 'n' : null, inputmode: c.num ? 'numeric' : null, value: c.get ? c.get(r) : c.num && !r[c.i] && !c.zero ? '' : r[c.i],
          oninput: (e) => { const v = c.num ? num(e.target.value) : clean(e.target.value); if (c.set) c.set(r, v); else r[c.i] = v; changed(); } })),
        ib('up', 'Выше', () => { if (n) { list.splice(n - 1, 0, list.splice(n, 1)[0]); changed(); draw(); } }),
        ib('x', 'Удалить', () => { list.splice(n, 1); changed(); draw(); }))),
      addBtn(add, () => { list.push(opt.make()); changed(); draw(); const i = box.querySelectorAll('.row'); i[i.length - 1].querySelector('input').focus(); }));
    }
    function changed() { if (opt.after) opt.after(); touch(); }
    draw(); return box;
  }
  const lines = (label, get, set, n) => h('label', { class: 'f' }, h('span', {}, label), h('textarea', { rows: n || 4, value: get().join('\n'), oninput: (e) => { set(e.target.value.split('\n').map(clean).filter(Boolean)); touch(); } }));
  const card = (t, ...kids) => h('section', { class: 'card' }, t && h('h2', {}, t), kids);
  const page = (t, note, ...kids) => [h('h1', {}, t), note && h('p', { class: 'note' }, note), ...kids];

  /* ---------- окно ---------- */
  function modal(title, body, acts) {
    const d = h('dialog', {}, h('h2', {}, title), body, h('div', { class: 'acts' }, acts(() => d.close())));
    d.addEventListener('close', () => d.remove()); document.body.append(d); d.showModal(); return d;
  }
  const confirmBox = (title, text, yes, fn) => modal(title, h('p', {}, text), (close) => [h('button', { type: 'button', class: 'b red', onclick: () => { close(); fn(); } }, yes), h('button', { type: 'button', class: 'b', onclick: close }, 'Отмена')]);

  /* ---------- товары ---------- */
  const KIND = { phones: 'phone', tablets: 'tablet', laptops: 'laptop', watch: 'watch', audio: 'buds', dyson: 'dryer', consoles: 'console', tv: 'tv', vr: 'vr', drones: 'drone', photo: 'camera', transport: 'scooter', home: 'robot' };
  const firstPhoto = (i) => { const p = i.photos && i.colors[0] && i.photos[i.colors[0][0]]; return p && p[0]; };
  const thumb = (i) => { const p = firstPhoto(i); return h('span', { class: 'th' }, p ? h('img', { src: shot(p), alt: '', loading: 'lazy' }) : h('i', {}, 'нет фото')); };
  function newItem(src) {
    const it = src ? copy(src) : { id: '', cat: listState.cat || cur.catalog.types[0].id, brand: '', name: '', k: 'phone', pop: 50, price: 0, specs: [], colors: [['Чёрный', '#1F2023']], hidden: true };
    if (src) { it.name = clean(src.name + ' копия'); it.hidden = true; }
    it.k = src ? src.k : KIND[it.cat] || 'console'; it.id = freeId(src ? it.name : 'tovar-' + Date.now().toString(36), cur.catalog.items);
    cur.catalog.items.unshift(it); touch(); location.hash = '#/item/' + it.id;
  }
  function viewItems() {
    const box = h('div', { class: 'list' }), found = h('span', { class: 'found' });
    const types = cur.catalog.types;
    function draw() {
      const q = clean(listState.q).toLowerCase().split(' ').filter(Boolean);
      const l = cur.catalog.items.filter((i) => (!listState.cat || i.cat === listState.cat) && q.every((w) => (i.name + ' ' + i.brand).toLowerCase().includes(w)));
      found.textContent = 'Найдено: ' + l.length;
      box.replaceChildren(...[...l.slice(0, listState.n).map((i) => h('div', { class: 'it' + (i.hidden ? ' off' : '') },
        h('a', { class: 'it-a', href: '#/item/' + i.id }, thumb(i), h('span', { class: 'it-n' }, h('b', {}, i.name || 'Без названия'), h('small', {}, (types.find((t) => t.id === i.cat) || { label: '—' }).label + (i.hidden ? ' · скрыт с сайта' : '')))),
        i.mem && i.mem.length ? h('a', { class: 'it-p', href: '#/item/' + i.id }, (i.mem.length > 1 ? 'от ' : '') + rub(i.mem[0][1]))
          : h('label', { class: 'it-e' }, h('input', { type: 'text', inputmode: 'numeric', 'aria-label': 'Цена: ' + i.name, value: i.price || '', oninput: (e) => { i.price = num(e.target.value); touch(); } }), '₽'))),
      l.length > listState.n && h('button', { type: 'button', class: 'b wide', onclick: () => { listState.n += 60; draw(); } }, 'Показать ещё'),
      !l.length && h('p', { class: 'note' }, 'Ничего не нашлось.')].filter(Boolean));
    }
    draw();
    return [h('div', { class: 'top' }, h('h1', {}, 'Товары'), h('button', { type: 'button', class: 'b', onclick: () => newItem() }, 'Добавить товар')),
      h('div', { class: 'flt' }, h('input', { type: 'search', placeholder: 'Название или бренд', 'aria-label': 'Поиск товара', value: listState.q, oninput: (e) => { listState.q = e.target.value; listState.n = 60; draw(); } }),
        (() => { const s = h('select', { 'aria-label': 'Вид техники', onchange: (e) => { listState.cat = e.target.value; listState.n = 60; draw(); } }, h('option', { value: '' }, 'Все виды'), types.map((t) => h('option', { value: t.id }, t.label))); s.value = listState.cat; return s; })(), found), box];
  }
  function viewItem(id) {
    const i = cur.catalog.items.find((x) => x.id === id); if (!i) { location.hash = '#/items'; return []; }
    i.mem = i.mem || []; i.sim = i.sim || []; const lock = LOCKED[i.id];
    /* пустые списки в файл не пишем */
    const tidy = () => { if (V) { price.hidden = true; ['mem', 'sim'].forEach((k) => { if (!i[k].length) delete i[k]; }); return; } ['mem', 'sim'].forEach((k) => { if (!lists[k].length) delete i[k]; else i[k] = lists[k]; }); if (lists.mem.length) i.price = lists.mem[0][1]; price.hidden = !!lists.mem.length; };
    const lists = { mem: i.mem, sim: i.sim };
    /* vars — таблица [память, SIM, цвет, цена]: из неё собираются списки кнопок и цена «от» */
    const V = i.vars, uniq = (n) => [...new Set(V.map((v) => v[n]).filter(Boolean))], least = (l) => Math.min(...l.map((v) => v[3]));
    const fromVars = () => { if (!V.length) return; const m = uniq(0), s = uniq(1); if (m.length) i.mem = m.map((x) => [x, least(V.filter((v) => v[0] === x))]); else delete i.mem; if (s.length) i.sim = s.map((x) => [x, 0]); else delete i.sim; i.price = least(V); };
    const table = V && h('div', {});
    const drawVars = () => { if (V) table.replaceChildren(rows(V, [{ t: 'Память или размер', i: 0 }, { t: 'SIM', i: 1 }, { t: 'Цвет', i: 2 }, { t: 'Цена, ₽', i: 3, num: true }], 'Добавить вариант', { make: () => { const l = V[V.length - 1] || ['', '', i.colors[0] ? i.colors[0][0] : '', 0]; return l.slice(0, 3).concat(0); }, after: fromVars })); };
    const price = field('Цена, ₽', i, 'price', { type: 'num' });
    const colors = h('div', { class: 'cols' });
    function drawColors() {
      const all = i.photos || {};
      colors.replaceChildren(...i.colors.map((c, n) => {
        const list = () => all[c[0]] || [];
        const put = (l) => { if (l.length) all[c[0]] = l; else delete all[c[0]]; if (Object.keys(all).length) i.photos = all; else delete i.photos; touch(); drawColors(); };
        const file = h('input', { type: 'file', accept: 'image/*', multiple: true, class: 'vh', onchange: async (e) => {
          const fs = [...e.target.files]; lab.classList.add('busy');
          for (const f of fs) { try { const src = await Photo.read(f); all[c[0]] = list().concat(await addPhoto(i, c[0], src, Photo.isWhite(src))); } catch (x) { toast(x.message); } }
          put(list()); } });
        const lab = h('label', { class: 'ph-add', tabindex: '0', onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); file.click(); } } }, file, icon('plus'), h('span', {}, 'Фото'));
        return h('div', { class: 'col' },
          h('div', { class: 'row c2' }, h('input', { type: 'color', 'aria-label': 'Оттенок', value: /^#[0-9a-f]{6}$/i.test(c[1]) ? c[1] : '#888888', oninput: (e) => { c[1] = e.target.value.toUpperCase(); touch(); } }),
            h('input', { type: 'text', 'aria-label': 'Название цвета', placeholder: i.colors.length > 1 ? 'Название цвета' : 'Пусто, если выбора цвета нет', value: c[0], onchange: (e) => { const v = clean(e.target.value), p = all[c[0]];
              if (i.colors.some((x) => x !== c && x[0] === v)) { toast('Такой цвет уже есть'); e.target.value = c[0]; return; }
              if (p) { delete all[c[0]]; all[v] = p; } if (V) { V.forEach((r) => { if (r[2] === c[0]) r[2] = v; }); drawVars(); } c[0] = v; touch(); } }),
            ib('up', 'Выше', () => { if (n) { i.colors.splice(n - 1, 0, i.colors.splice(n, 1)[0]); touch(); drawColors(); } }),
            ib('x', 'Удалить цвет', () => { delete all[c[0]]; if (i.photos && !Object.keys(all).length) delete i.photos; i.colors.splice(n, 1); if (V && V.some((r) => r[2] === c[0])) { V.splice(0, V.length, ...V.filter((r) => r[2] !== c[0])); fromVars(); drawVars(); } touch(); drawColors(); })),
          h('div', { class: 'phs' }, list().map((p, k) => h('figure', {}, h('img', { src: shot(p), alt: '' }), k === 0 && h('figcaption', {}, 'Главное'),
            h('div', { class: 'ph-b' }, k > 0 && ib('left', 'Ближе к началу', () => { const l = list().slice(); l.splice(k - 1, 0, l.splice(k, 1)[0]); put(l); }), ib('x', 'Удалить фото', () => put(list().filter((x) => x !== p)))),
            photos[p] && photos[p].src && h('label', { class: 'bgc' }, h('input', { type: 'checkbox', checked: photos[p].clear, onchange: async (e) => { const l = list().slice(); l[k] = await addPhoto(i, c[0], photos[p].src, e.target.checked); put(l); } }), 'Без белого фона'))), lab));
      }), addBtn('Добавить цвет', () => { let t = 'Новый цвет', k = 2; while (i.colors.some((c) => c[0] === t)) t = 'Новый цвет ' + k++; i.colors.push([t, '#888888']); touch(); drawColors(); }));
    }
    drawColors(); drawVars();
    const out = [h('a', { class: 'back', href: '#/items' }, icon('left'), 'Все товары'), h('h1', {}, i.name || 'Новый товар'),
      card('Основное', h('div', { class: 'g2' }, field('Название', i, 'name', { hint: 'Полностью, как в каталоге: Apple iPhone 17' }), field('Бренд', i, 'brand', { list: 'brands' }),
        field('Вид техники', i, 'cat', { options: cur.catalog.types.map((t) => [t.id, t.label]), after: () => { i.k = KIND[i.cat] || i.k; } }), price,
        field('Метка на карточке', i, 'badge', { optional: true, ph: 'Например, Новинка' }), field('Популярность, 0–100', i, 'pop', { type: 'num', zero: true, hint: 'Чем больше, тем выше в каталоге' })),
      lock ? h('p', { class: 'note' }, 'Товар стоит на первом экране сайта, поэтому его нельзя скрыть или удалить.')
        : h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: !i.hidden, onchange: (e) => { if (e.target.checked) delete i.hidden; else i.hidden = true; touch(); } }), 'Показывать на сайте')),
      card('Цвета и фото', colors),
      V ? card('Варианты и цены', h('p', { class: 'note' }, 'Каждая строка — сочетание, которое есть в продаже. Чего нет в таблице, того нельзя заказать.'), table) : card('Варианты и цены', h('p', { class: 'note' }, 'Память или размер. Если вариантов нет, действует цена выше.'), rows(lists.mem, [{ t: '256 ГБ', i: 0 }, { t: 'Цена, ₽', i: 1, num: true }], 'Добавить вариант', { make: () => ['', 0], after: tidy })),
      !V && card('Версии SIM', h('p', { class: 'note' }, 'Доплата к цене варианта: 0, 3000 или −4000.'), rows(lists.sim, [{ t: 'SIM + eSIM', i: 0 }, { t: 'Доплата, ₽', i: 1, num: true, zero: true }], 'Добавить версию', { make: () => ['', 0], after: tidy })),
      card('Характеристики', rows(i.specs, [{ t: 'Экран', i: 0 }, { t: '6,3″ OLED, 120 Гц', i: 1 }], 'Добавить характеристику', { make: () => ['', ''] })),
      h('div', { class: 'acts' }, h('button', { type: 'button', class: 'b', onclick: () => newItem(i) }, 'Сделать копию'),
        !lock && h('button', { type: 'button', class: 'b del', onclick: () => confirmBox('Удалить товар?', i.name || 'Новый товар', 'Удалить', () => { cur.catalog.items.splice(cur.catalog.items.indexOf(i), 1); touch(); location.hash = '#/items'; }) }, 'Удалить товар')),
      h('datalist', { id: 'brands' }, [...new Set(cur.catalog.items.map((x) => x.brand))].sort().map((b) => h('option', { value: b })))];
    tidy(); return out;
  }
  let seq = 0;
  async function addPhoto(i, color, src, clear) {
    const r = await Photo.make(src, clear), p = 'img/p/' + i.id + '-' + slug(color) + '-' + Date.now().toString(36) + (seq++).toString(36) + '.' + r.ext;
    photos[p] = { big: r.big, small: r.small, url: URL.createObjectURL(r.small), src, clear }; return p;
  }

  /* ---------- остальные разделы ---------- */
  const ICONS = [['iphone', 'Смартфон'], ['tablet', 'Планшет'], ['macbook', 'Ноутбук'], ['watch', 'Часы'], ['audio', 'Наушники'], ['dyson', 'Dyson'], ['console', 'Приставка'], ['tv', 'Телевизор'], ['vr', 'VR-шлем'], ['drone', 'Дрон'], ['camera', 'Камера'], ['scooter', 'Самокат'], ['home', 'Дом'], ['all', 'Плитка']];
  function viewTypes() {
    const T = cur.catalog.types, box = h('div', { class: 'rows' });
    function draw() {
      box.replaceChildren(...T.map((t, n) => { const cnt = cur.catalog.items.filter((i) => i.cat === t.id).length;
        const s = h('select', { 'aria-label': 'Значок', onchange: (e) => { t.ic = e.target.value; touch(); } }, ICONS.concat(ICONS.some((x) => x[0] === t.ic) ? [] : [[t.ic, t.label]]).map((x) => h('option', { value: x[0] }, x[1]))); s.value = t.ic;
        return h('div', { class: 'row c2' }, h('input', { type: 'text', 'aria-label': 'Название', value: t.label, oninput: (e) => { t.label = clean(e.target.value); touch(); } }), s,
          ib('up', 'Выше', () => { if (n) { T.splice(n - 1, 0, T.splice(n, 1)[0]); touch(); draw(); } }),
          ib('x', 'Удалить', () => { if (cnt) toast('Сначала перенесите или удалите товары этого вида: ' + cnt); else { T.splice(n, 1); touch(); draw(); } })); }),
      addBtn('Добавить вид', () => { T.push({ id: freeId('vid-' + Date.now().toString(36), T), label: 'Новый вид', ic: 'all' }); touch(); draw(); }));
    }
    draw(); return page('Виды техники', 'Порядок здесь такой же, как в каталоге. Вид без товаров на сайте не показывается.', card('', box));
  }
  const TEXTS = [['Первый экран', [['heroTitle', 'Заголовок'], ['heroLead', 'Текст под заголовком', 2], ['heroCta', 'Кнопка'], ['heroAsk', 'Ссылка под кнопкой']]], ['Каталог', [['catTitle', 'Заголовок'], ['catLead', 'Текст', 2]]], ['Как купить', [['buyTitle', 'Заголовок'], ['buyLead', 'Текст', 3], ['askTitle', 'Заголовок формы'], ['askLead', 'Текст формы', 2]]],
    ['Трейд-ин', [['tiTitle', 'Заголовок'], ['tiLead', 'Текст', 4]]], ['Ремонт', [['repTitle', 'Заголовок'], ['repLead', 'Текст', 3]]], ['Контакты', [['conTitle', 'Заголовок'], ['conLead', 'Текст', 2]]], ['Страница товара', [['safe', 'Под кнопкой «Купить»', 2], ['perkWarranty', 'Про гарантию'], ['perkDelivery', 'Про доставку'], ['perkInst', 'Про рассрочку']]]];
  const viewTexts = () => page('Тексты', 'Фото на первом экране пока не меняются.', TEXTS.map((g) => card(g[0], g[1].map((f) => field(f[1], cur.site.texts, f[0], { long: f[2] })))));
  /* адрес и часы упоминаются и в текстах: меняем их там же */
  function inTexts(pairs) {
    const fix = (v) => (typeof v === 'string' ? pairs.reduce((a, p) => (p[0] && p[0] !== p[1] ? a.split(p[0]).join(p[1]) : a), v) : Array.isArray(v) ? v.map(fix) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fix(x)])) : v);
    ['texts', 'info'].forEach((k) => { cur.site[k] = fix(cur.site[k]); }); touch();
  }
  function viewShop() {
    const s = cur.site.shop, street = (a) => a.replace(/^(ул|пр|пр-т|пер|б-р)\.\s*/, '');
    const late = (label, k, type, pairs) => h('label', { class: 'f' }, h('span', {}, label), h('input', { type, value: s[k], onchange: (e) => { const old = { ...s }, v = clean(e.target.value); if (!v) { e.target.value = s[k]; return; } s[k] = v; inTexts(pairs(old)); } }));
    const hours = (o) => [['с ' + o.open + ' до ' + o.close, 'с ' + s.open + ' до ' + s.close], [o.open + '–' + o.close, s.open + '–' + s.close]];
    const tel = (o, k, l) => h('label', { class: 'f' }, h('span', {}, l), h('input', { type: 'tel', value: o[k], onchange: (e) => { let d = e.target.value.replace(/\D/g, ''); if (d.length === 11 && d[0] === '8') d = '7' + d.slice(1); if (d.length === 10) d = '7' + d; o[k] = '+' + d; e.target.value = o[k]; touch(); } }));
    return page('Контакты и часы', 'Меняются сразу во всех местах сайта, в том числе в текстах. Точка на карте остаётся прежней.',
      card('Связь', h('div', { class: 'g2' }, tel(s, 'tel', 'Главный телефон'), tel(s, 'tel2', 'Второй телефон'), field('Telegram', s, 'tg'), field('WhatsApp', s, 'wa'))),
      card('Магазин', h('div', { class: 'g2' }, field('Город', s, 'city'), late('Адрес', 'addr', 'text', (o) => [[o.addr, s.addr], [street(o.addr), street(s.addr)]]), field('Как найти', s, 'near'), field('Ссылка на карту', s, 'map'), late('Открываемся', 'open', 'time', hours), late('Закрываемся', 'close', 'time', hours))),
      card('Рейтинги', cur.site.ratings.map((r) => h('div', { class: 'g3' }, h('label', { class: 'f' }, h('span', {}, r.where), h('input', { type: 'text', inputmode: 'decimal', value: String(r.v).replace('.', ','), oninput: (e) => { r.v = parseFloat(e.target.value.replace(',', '.')) || 0; touch(); } })), field('Сколько оценок', r, 'count'), field('Ссылка на отзывы', r, 'href')))));
  }
  function viewBuy() {
    const S = cur.site, cols = [{ t: 'Название', i: 0 }, { t: 'Пояснение', i: 1 }, { t: 'Цена или условие', i: 2 }];
    return page('Доставка и оплата', '',
      card('Плашки на главной', Object.values(S.benefits).map((b) => h('div', { class: 'g3' }, field('Заголовок', b, 0), field('Крупно', b, 1), field('Пояснение', b, 2)))),
      card('Получение', Object.entries(S.delivery).map(([k, d]) => h('div', { class: 'g3' }, field('Способ', d, 0), k === 'pickup' ? h('div', { class: 'f' }, h('span', {}, 'Пояснение'), h('p', { class: 'ro' }, 'Адрес и часы из раздела «Контакты»')) : field('Пояснение', d, 1), field('Цена', d, 2)))),
      card('Оплата', rows(S.payment, cols, 'Добавить способ', { make: () => ['', '', ''] })),
      [['warranty', 'Окно «Гарантия»'], ['inst', 'Окно «Рассрочка»'], ['deliv', 'Окно «Доставка»']].map(([k, t]) => { const d = S.info[k]; return card(t, h('div', { class: 'g2' }, field('Заголовок', d, 't'), field('Крупно', d, 'big')), field('Текст', d, 'p', { long: 2 }), rows(d.li, cols.slice(0, 2), 'Добавить пункт', { make: () => ['', ''] })); }));
  }
  const viewTrade = () => page('Трейд-ин', 'Цена выкупа за устройство в отличном состоянии с минимальной памятью. Следующий объём памяти прибавляет 10%, износ и поломки сайт вычитает сам.',
    Object.entries(cur.site.tradein).map(([b, l]) => card(b, rows(l, [{ t: 'Модель', i: 0 }, { t: 'Цена, ₽', i: 1, num: true }, { t: 'Память через запятую', get: (r) => r[2].join(', '), set: (r, v) => { r[2] = v.split(',').map(clean).filter(Boolean); } }], 'Добавить модель', { make: () => ['', 0, ['128 ГБ', '256 ГБ']] }))));
  function viewRepair() {
    return page('Ремонт', 'Что можно выбрать в заявке на ремонт. Каждый пункт с новой строки.', Object.values(cur.site.repair).map((t) => {
      const list = Object.entries(t.brands), save = () => { t.brands = Object.fromEntries(list.filter((x) => x[0])); touch(); }, box = h('div', { class: 'brs' });
      const draw = () => box.replaceChildren(...list.map((b, n) => h('div', { class: 'br' }, h('div', { class: 'row c1' }, h('input', { type: 'text', 'aria-label': 'Бренд', placeholder: 'Бренд', value: b[0], onchange: (e) => { const v = clean(e.target.value); if (list.some((x) => x !== b && x[0] === v)) { toast('Такой бренд уже есть'); e.target.value = b[0]; return; } b[0] = v; save(); } }),
        ib('x', 'Удалить бренд', () => { if (list.length < 2) return toast('Нужен хотя бы один бренд'); list.splice(n, 1); save(); draw(); })),
      h('textarea', { rows: 4, 'aria-label': 'Модели', placeholder: 'Модели, если нужны', value: b[1].join('\n'), oninput: (e) => { b[1] = e.target.value.split('\n').map(clean).filter(Boolean); save(); } }))),
      addBtn('Добавить бренд', () => { list.push(['', []]); draw(); }));
      draw();
      return h('details', { class: 'card' }, h('summary', {}, t.label), field('Название', t, 'label'), lines('Что может случиться', () => t.probs, (v) => { t.probs = v; }, 6), h('div', { class: 'f' }, h('span', {}, 'Бренды и модели')), box);
    }));
  }
  function viewHistory() {
    const box = h('div', { class: 'list' }, h('p', { class: 'note' }, 'Загрузка…'));
    Store.history().then((l) => box.replaceChildren(...l.map((c, n) => h('div', { class: 'hs' }, h('span', { class: 'it-n' }, h('b', {}, c.text), h('small', {}, new Date(c.date).toLocaleString('ru-RU', { dateStyle: 'long', timeStyle: 'short' }) + ' · ' + c.who)),
      n ? h('button', { type: 'button', class: 'b', onclick: () => confirmBox('Вернуть эту версию?', 'Товары и тексты станут такими, как были тогда. На сайте ничего не изменится, пока вы не нажмёте «Опубликовать».', 'Вернуть', async () => {
        try { const v = await Store.load(c.sha); cur = { catalog: v.catalog, site: v.site }; bar(); location.hash = '#/items'; toast('Версия загружена. Проверьте и опубликуйте.'); } catch (e) { toast(e.code === 403 ? 'Эту версию вернуть нельзя: она сделана до появления админки.' : e.message); } }) }, 'Вернуть') : h('small', {}, 'Сейчас на сайте'))))).catch((e) => box.replaceChildren(h('p', { class: 'note' }, e.message)));
    return page('История', 'Каждая публикация сохраняется, к любой можно вернуться.', box);
  }

  /* ---------- каркас ---------- */
  const NAV = [['items', 'Товары', viewItems], ['types', 'Виды техники', viewTypes], ['texts', 'Тексты', viewTexts], ['shop', 'Контакты и часы', viewShop], ['buy', 'Доставка и оплата', viewBuy], ['tradein', 'Трейд-ин', viewTrade], ['repair', 'Ремонт', viewRepair], ['history', 'История', viewHistory]];
  let main, nav, state, pub, toastEl;
  function toast(t) { if (!toastEl) { toastEl = h('div', { class: 'toast', role: 'status' }); document.body.append(toastEl); } toastEl.textContent = t; toastEl.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => toastEl.classList.remove('on'), 4000); }
  function bar(text) { if (!cur || !pub) return; const n = changes().length; pub.disabled = !n; state.textContent = typeof text === 'string' ? text : n ? 'Не опубликовано: ' + n : 'Всё опубликовано'; }
  function route() {
    if (!cur) return;
    const [, name, id] = location.hash.split('/'), v = NAV.find((x) => x[0] === (name === 'item' ? 'items' : name)) || NAV[0];
    nav.querySelectorAll('a').forEach((a) => { if (a.getAttribute('href') === '#/' + v[0]) { a.setAttribute('aria-current', 'page'); a.scrollIntoView({ block: 'nearest', inline: 'center' }); } else a.removeAttribute('aria-current'); });
    main.replaceChildren(...(name === 'item' ? viewItem(decodeURIComponent(id || '')) : v[2]()).flat(9).filter(Boolean)); window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', route);
  function shell() {
    state = h('span', { class: 'state', role: 'status' }); pub = h('button', { type: 'button', class: 'b red', onclick: askPublish }, 'Опубликовать'); main = h('main', {});
    nav = h('nav', { 'aria-label': 'Разделы' }, NAV.map((n) => h('a', { href: '#/' + n[0] }, n[1])));
    app.className = 'in';
    app.replaceChildren(h('header', {}, h('img', { src: '../img/logo.png', alt: 'Trade59' }), state, h('a', { class: 'site', href: '../', target: '_blank' }, 'Открыть сайт'), pub),
      h('div', { class: 'side' }, nav, h('button', { type: 'button', class: 'out', onclick: () => location.reload() }, 'Выйти')), main);
    bar(); route();
  }
  function askPublish() {
    const bad = problems(), ch = changes(); if (!ch.length) return;
    if (bad.length) { modal('Сначала поправьте', h('ul', {}, bad.slice(0, 12).map((b) => h('li', {}, h('a', { href: b[1], onclick: (e) => e.target.closest('dialog').close() }, b[0])))), (close) => [h('button', { type: 'button', class: 'b', onclick: close }, 'Закрыть')]); return; }
    modal('Опубликовать на сайте?', h('ul', {}, ch.slice(0, 15).map((c) => h('li', {}, c)), ch.length > 15 && h('li', {}, 'и ещё ' + (ch.length - 15))), (close) => [
      h('button', { type: 'button', class: 'b red', onclick: () => { close(); publish(ch); } }, 'Опубликовать'),
      h('button', { type: 'button', class: 'b', onclick: () => { close(); confirmBox('Отменить все правки?', 'Останется то, что сейчас на сайте.', 'Отменить правки', () => { cur = copy({ catalog: base.catalog, site: base.site }); bar(); route(); }); } }, 'Отменить правки')]);
  }
  async function publish(ch) {
    pub.disabled = true; main.inert = true; nav.inert = true;
    try {
      const r = await Store.publish(base, cur, photos, 'Админка: ' + (ch.length > 1 ? ch[0] + ' и ещё ' + (ch.length - 1) : ch[0]).slice(0, 120), (t) => { state.textContent = t; });
      Object.values(photos).forEach((p) => { p.src = p.big = p.small = null; p.done = true; });
      base = r; cur = copy({ catalog: r.catalog, site: r.site }); main.inert = nav.inert = false; route(); bar('Сохранено, сайт обновляется'); wait(r, 0);
    } catch (e) { main.inert = nav.inert = false; bar(); modal('Не опубликовано', h('p', {}, e.message + ' Правки остались на этой странице.'), (close) => [h('button', { type: 'button', class: 'b', onclick: close }, 'Понятно')]); }
  }
  async function wait(r, n) {
    if (base !== r) return;
    let ok = false; try { ok = await Store.live(r); } catch (e) { /* повторим */ }
    if (base !== r || changes().length) return;
    if (ok) { bar('Обновлено на сайте'); return; }
    if (n < 30) setTimeout(() => wait(r, n + 1), 10000); else bar('Сохранено, но сайт ещё не обновился');
  }

  /* ---------- вход ---------- */
  function login(err) {
    const know = Store.saved(), msg = h('p', { class: 'err', role: 'alert' }, err || ''), btn = h('button', { class: 'b red', type: 'submit' }, 'Войти');
    const key = h('input', { type: 'password', autocomplete: 'off', spellcheck: 'false', placeholder: 'github_pat_…' }), pass = h('input', { type: 'password', autocomplete: (know ? 'current' : 'new') + '-password' });
    const f = h('form', { class: 'login', onsubmit: async (e) => {
      e.preventDefault(); msg.textContent = '';
      if (!know && !key.value.trim()) { msg.textContent = 'Вставьте ключ.'; return; }
      if (!know && pass.value.length < 10) { msg.textContent = 'Придумайте пароль не короче 10 символов.'; return; }
      btn.disabled = true; btn.textContent = 'Вхожу…';
      try {
        if (know) await Store.unlock(pass.value); else Store.use(key.value.trim());
        await Store.check(); if (!know) await Store.remember(pass.value);
        base = await Store.load(); cur = copy({ catalog: base.catalog, site: base.site }); pass.value = key.value = ''; shell();
      } catch (x) { Store.lock(); btn.disabled = false; btn.textContent = 'Войти'; if (know && x.code === 401) { Store.forget(); login(x.message); return; } msg.textContent = x.message; }
    } }, h('img', { src: '../img/logo.png', alt: 'Trade59' }), h('h1', {}, 'Управление сайтом'),
    know ? h('label', { class: 'f' }, h('span', {}, 'Пароль'), pass) : [
      h('ol', {}, h('li', {}, h('a', { href: 'https://github.com/settings/personal-access-tokens/new?name=Trade59+admin&description=trade-59.github.io/admin&target_name=Trade-59&expires_in=366&contents=write', target: '_blank', rel: 'noopener noreferrer' }, 'Откройте страницу ключа на GitHub'), ' под аккаунтом владельца сайта.'),
        h('li', {}, 'В «Repository access» выберите «Only select repositories» и ', h('b', {}, 'trade-59.github.io'), '.'), h('li', {}, 'Нажмите «Generate token» и скопируйте ключ сюда.')),
      h('label', { class: 'f' }, h('span', {}, 'Ключ GitHub'), key), h('label', { class: 'f' }, h('span', {}, 'Придумайте пароль для этого устройства'), pass, h('small', {}, 'Ключ хранится только здесь, зашифрованный этим паролем. В следующий раз понадобится один пароль.'))],
    msg, btn, know && h('button', { type: 'button', class: 'out', onclick: () => confirmBox('Войти с новым ключом?', 'Сохранённый на этом устройстве ключ удалится.', 'Удалить ключ', () => { Store.forget(); login(); }) }, 'Забыли пароль или нужен новый ключ'));
    app.className = 'out-page'; app.replaceChildren(f); (know ? pass : key).focus();
  }
  login();
})();
