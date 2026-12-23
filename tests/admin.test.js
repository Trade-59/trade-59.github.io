/* Админка: вход, правка, фото, публикация, слияние. GitHub подменён, наружу ничего не уходит. */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright-core');

const ROOT = path.join(__dirname, '..'), SHOTS = process.env.SHOTS;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const KEY = 'test-key', PASS = 'пароль для теста';
let server, browser, base, override = {};

before(async () => {
  server = http.createServer((q, s) => {
    let p = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html';
    const o = override[p.slice(1)], f = path.join(ROOT, p);
    if (o === undefined && (!f.startsWith(ROOT + path.sep) || !fs.existsSync(f))) { s.writeHead(404).end(); return; }
    s.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); s.end(o === undefined ? fs.readFileSync(f) : o);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); base = 'http://127.0.0.1:' + server.address().port;
  browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' });
});
after(async () => { if (browser) await browser.close(); if (server) server.close(); });

const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const data = (t) => JSON.parse(t.slice(t.indexOf('=') + 1).trim().replace(/;$/, ''));
/* маленький GitHub: коммиты, файлы, отказ чужому ключу и устаревшей записи */
function github() {
  const g = { head: 'c0', commits: { c0: { 'data/catalog.js': read('data/catalog.js'), 'data/site.js': read('data/site.js') } }, blobs: {}, trees: {}, messages: [], n: 0, readonly: false, auth: [] };
  g.handle = async (route) => {
    const r = route.request(), u = new URL(r.url()), p = u.pathname.replace('/repos/Trade-59/trade-59.github.io', ''), m = r.method(), body = r.postData() ? JSON.parse(r.postData()) : null;
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    const send = (status, b) => route.fulfill({ status, headers: cors, contentType: 'application/json', body: typeof b === 'string' ? b : JSON.stringify(b || {}) });
    if (m === 'OPTIONS') return send(204, '');
    g.auth.push(r.headers().authorization);
    if (r.headers().authorization !== 'Bearer ' + KEY) return send(401);
    if (m !== 'GET' && g.readonly) return send(403);
    if (p === '/git/blobs') { const id = 'b' + g.n++; g.blobs[id] = body; return send(201, { sha: id }); }
    if (p === '/git/ref/heads/main') return send(200, { object: { sha: g.head } });
    if (p.startsWith('/contents/')) return send(200, g.commits[u.searchParams.get('ref')][p.slice(10)]);
    if (p.startsWith('/git/commits/')) return send(200, { tree: { sha: 't-' + p.slice(13) } });
    if (p === '/git/trees') { const id = 't' + g.n++; g.trees[id] = body; return send(201, { sha: id }); }
    if (p === '/git/commits') { const id = 'c' + ++g.n, t = g.trees[body.tree], f = { ...g.commits[t.base_tree.slice(2)] }; t.tree.forEach((x) => { f[x.path] = x.content !== undefined ? x.content : g.blobs[x.sha]; }); g.commits[id] = f; f.parent = body.parents[0]; g.messages.push(body.message); return send(201, { sha: id }); }
    if (p === '/git/refs/heads/main') { if (g.race) { const f = g.race; g.race = null; f(); } if (g.commits[body.sha].parent !== g.head) return send(422); g.head = body.sha; return send(200); }
    if (p === '/commits') return send(200, [{ sha: g.head, commit: { message: 'Сейчас', author: { date: '2026-12-23T10:00:00Z', name: 'a' } } }, { sha: 'c0', commit: { message: 'Раньше', author: { date: '2026-12-22T10:00:00Z', name: 'a' } } }]);
    return send(404);
  };
  g.file = (f) => g.commits[g.head][f]; g.catalog = () => data(g.file('data/catalog.js')); g.site = () => data(g.file('data/site.js'));
  g.edit = (name, fn) => { const f = 'data/' + name + '.js', t = g.file(f), d = data(t); fn(d); const id = 'x' + g.n++; g.commits[id] = { ...g.commits[g.head], [f]: t.slice(0, t.indexOf('=') + 1) + JSON.stringify(d) + ';' }; g.head = id; };
  return g;
}
async function open(g, view = { width: 1280, height: 900 }) {
  const ctx = await browser.newContext({ viewport: view, reducedMotion: 'reduce' }), page = await ctx.newPage(); page.problems = [];
  page.on('pageerror', (e) => page.problems.push(String(e))); page.on('console', (m) => { if (m.type() === 'error' && !/status of 4\d\d/.test(m.text())) page.problems.push(m.text()); });
  await ctx.route((u) => u.origin !== base, (r) => (r.request().url().startsWith('https://api.github.com/') ? g.handle(r) : r.abort()));
  await page.goto(base + '/admin/'); return page;
}
async function enter(page, key = KEY, pass = PASS) { await page.fill('.login input >> nth=0', key); await page.fill('.login input >> nth=1', pass); await page.click('.login [type=submit]'); }
const ready = (page) => page.waitForSelector('header .state');
const go = async (page, to) => { await page.evaluate((x) => { location.hash = x; }, to); await page.waitForTimeout(60); };
const label = (page, t) => page.getByLabel(t, { exact: true });
async function publish(page) { await page.click('header .b.red'); await page.click('dialog .b.red'); }
const shot = async (page, n) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, n + '.png') }); };

test('вход: ключ проверяется на запись, хранится зашифрованным, дальше хватает пароля', async () => {
  const g = github(), page = await open(g); await shot(page, 'vhod');
  await enter(page, 'chuzhoy', PASS); await page.waitForFunction(() => /Ключ не подходит/.test(document.querySelector('.err').textContent));
  g.readonly = true; await enter(page); await page.waitForFunction(() => /нет права/.test(document.querySelector('.err').textContent)); assert.equal(await page.evaluate(() => localStorage.length), 0);
  g.readonly = false; await enter(page); await ready(page);
  const store = await page.evaluate(() => JSON.stringify(localStorage) + JSON.stringify(sessionStorage) + document.cookie); assert.ok(!store.includes(KEY)); assert.ok(!store.includes(PASS));
  await page.reload(); await page.fill('.login input', 'не тот пароль'); await page.click('.login [type=submit]'); await page.waitForFunction(() => /Неверный пароль/.test(document.querySelector('.err').textContent));
  await page.fill('.login input', PASS); await page.click('.login [type=submit]'); await ready(page);
  assert.deepEqual(page.problems, []); await page.context().close();
});

test('просмотр всех разделов и товаров ничего не меняет', async () => {
  const g = github(), page = await open(g); await enter(page); await ready(page);
  for (const s of ['types', 'texts', 'shop', 'buy', 'tradein', 'repair', 'history', 'items']) { await go(page, '#/' + s); await shot(page, s); }
  for (const i of g.catalog().items) await page.evaluate((x) => { location.hash = '#/item/' + x; }, i.id);
  await go(page, '#/item/ip17pro'); await shot(page, 'tovar'); await page.waitForTimeout(300);
  assert.equal(await page.textContent('.state'), 'Всё опубликовано'); assert.deepEqual(page.problems, []); await page.context().close();
});

test('цена, тексты и контакты публикуются одним коммитом и видны на сайте', async () => {
  /* товар с выбором памяти и одной ценой для всех цветов */
  const g = github(), flat = g.catalog().items.find((i) => i.mem && i.mem.length > 1 && !i.vars && !i.sim).id, page = await open(g); await enter(page); await ready(page);
  await page.fill('[type=search]', 'steam deck oled 512'); await page.locator('.it-e input').first().fill('61 500');
  await go(page, '#/texts'); await label(page, 'Заголовок').first().fill('Техника <b>в Перми</b>');
  await go(page, '#/shop'); await label(page, 'Главный телефон').fill('8 (912) 000-11-22'); await label(page, 'Адрес').fill('ул. Ленина, 5'); await label(page, 'Город').click(); await label(page, 'Открываемся').fill('09:00');
  await go(page, '#/buy'); await go(page, '#/item/' + flat); await label(page, 'Цена, ₽').nth(1).fill('4990'); await page.waitForTimeout(250);
  await publish(page); await page.waitForFunction(() => /Сохранено|Обновлено/.test(document.querySelector('.state').textContent));
  assert.equal(g.messages.length, 1); const c = g.catalog(), deck = c.items.find((i) => i.id === 'deck'), ip = c.items.find((i) => i.id === flat);
  assert.equal(deck.price, 61500); assert.equal(ip.mem[0][1], 4990); assert.equal(ip.price, 4990); assert.equal(c.items.length, data(read('data/catalog.js')).items.length); assert.equal(g.site().shop.tel, '+79120001122');
  override = { 'data/catalog.js': g.file('data/catalog.js'), 'data/site.js': g.file('data/site.js') };
  try {
    const site = await page.context().newPage(); await site.goto(base + '/'); await site.waitForFunction(() => window.T59);
    assert.equal((await site.textContent('.h1')).replace(/\s+/g, ' ').trim(), 'Техника <b>в Перми</b>');
    const t = await site.textContent('#root'); assert.ok(t.includes('+7 (912) 000-11-22')); assert.ok(!t.includes('114-59-59')); assert.ok(!t.includes('Революции, 22')); assert.ok(t.includes('09:00–22:00'));
    assert.equal(await site.evaluate(() => ITEMS.find((i) => i.id === 'deck').price), 61500);
    await site.goto(base + '/docs.html'); const d = await site.textContent('main'); assert.ok(d.includes('ул. Ленина, 5')); assert.ok(!d.includes('114-59-59'));
  } finally { override = {}; }
  assert.deepEqual(page.problems, []); await page.context().close();
});

test('новый товар с фото: белый фон убирается, файлы попадают в img/p и img/s, товар открывается на сайте', async () => {
  const g = github(), page = await open(g); await enter(page); await ready(page);
  await page.click('text=Добавить товар'); await label(page, 'Название').fill('Тестовый <img src=x onerror=alert(1)>'); await label(page, 'Бренд').fill('Тест'); await label(page, 'Цена, ₽').first().fill('12345'); await label(page, 'Показывать на сайте').check();
  const png = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 1600; c.height = 1400; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 1600, 1400); x.fillStyle = '#234'; x.fillRect(400, 300, 800, 800); x.fillStyle = '#fff'; x.fillRect(700, 600, 200, 200); return c.toDataURL('image/png').split(',')[1]; });
  await page.setInputFiles('[type=file]', { name: 'f.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') }); await page.waitForSelector('figure img');
  assert.equal(await page.isChecked('.bgc input'), true); await shot(page, 'novyy-tovar'); await page.waitForTimeout(200);
  await publish(page); await page.waitForFunction(() => /Сохранено|Обновлено/.test(document.querySelector('.state').textContent));
  const it = g.catalog().items[0], p = it.photos['Чёрный'][0]; assert.match(p, /^img\/p\/[a-z0-9-]+\.webp$/); assert.ok(!it.hidden);
  const big = Buffer.from(g.file(p).content, 'base64'), small = Buffer.from(g.file(p.replace('/p/', '/s/')).content, 'base64');
  const px = await page.evaluate(async (b) => { const im = new Image(); im.src = 'data:image/webp;base64,' + b; await im.decode(); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d'); x.drawImage(im, 0, 0); return [im.width, im.height, [...x.getImageData(im.width / 2, im.height / 2, 1, 1).data]]; }, big.toString('base64'));
  assert.ok(Math.abs(px[0] - 600) < 4 && Math.abs(px[1] - 600) < 4, String(px)); assert.ok(px[2][0] > 245 && px[2][3] === 255); assert.ok(small.length > 0);
  override = { 'data/catalog.js': g.file('data/catalog.js'), [p]: big, [p.replace('/p/', '/s/')]: small };
  try {
    const site = await page.context().newPage(), errs = []; site.on('pageerror', (e) => errs.push(String(e))); site.on('dialog', (d) => { errs.push('dialog'); d.dismiss(); });
    await site.goto(base + '/'); await site.waitForFunction(() => window.T59); await site.evaluate((id) => T59_openPmId(id), it.id); await site.waitForSelector('.pm-gimg');
    assert.equal(await site.textContent('#pmN'), it.name); assert.deepEqual(errs, []);
  } finally { override = {}; }
  assert.deepEqual(page.problems, []); await page.context().close();
});

test('чужие правки за это время сохраняются, даже если успели между проверкой и записью', async () => {
  const g = github(), page = await open(g); await enter(page); await ready(page);
  await page.fill('[type=search]', 'steam deck oled 512'); await page.locator('.it-e input').first().fill('50000'); await page.waitForTimeout(200);
  g.edit('catalog', (d) => { d.items.find((i) => i.id === 'neo').price = 111; }); g.race = () => g.edit('site', (d) => { d.shop.city = 'Другой'; });
  await publish(page); await page.waitForFunction(() => /Сохранено|Обновлено/.test(document.querySelector('.state').textContent));
  const p = (id) => g.catalog().items.find((i) => i.id === id).price; assert.equal(p('deck'), 50000); assert.equal(p('neo'), 111); assert.equal(g.site().shop.city, 'Другой');
  await page.context().close();
});

test('таблица вариантов: цена и списки кнопок собираются из неё, цвет переименовывается вместе', async () => {
  const g = github(); g.edit('catalog', (d) => { const i = d.items.find((x) => x.id === 'np3'); i.vars = [['12/256 ГБ', 'eSIM', 'Black', 50000], ['12/256 ГБ', 'eSIM', 'White', 51000], ['16/512 ГБ', 'eSIM', 'Black', 60000]]; i.mem = [['12/256 ГБ', 50000], ['16/512 ГБ', 60000]]; i.sim = [['eSIM', 0]]; i.price = 50000; i.colors = [['Black', '#2A2B2E'], ['White', '#F2F2F0']]; delete i.photos; }); g.commits.c0 = g.commits[g.head]; g.head = 'c0';
  const page = await open(g); await enter(page); await ready(page); await go(page, '#/item/np3'); await shot(page, 'varianty'); await page.waitForTimeout(200); assert.equal(await page.textContent('.state'), 'Всё опубликовано');
  await page.locator('.c4 .n').first().fill('47000'); await label(page, 'Название цвета').first().fill('Чёрный'); await label(page, 'Название цвета').first().press('Tab'); await page.waitForTimeout(200);
  await publish(page); await page.waitForFunction(() => /Сохранено|Обновлено/.test(document.querySelector('.state').textContent));
  const i = g.catalog().items.find((x) => x.id === 'np3'); assert.equal(i.price, 47000); assert.deepEqual(i.mem, [['12/256 ГБ', 47000], ['16/512 ГБ', 60000]]); assert.deepEqual(i.vars.map((v) => v[2]), ['Чёрный', 'White', 'Чёрный']); assert.equal(i.colors[0][0], 'Чёрный');
  await go(page, '#/item/np3'); await page.locator('.c4 .n').first().fill(''); await page.waitForTimeout(200); await page.click('header .b.red'); assert.match(await page.textContent('dialog'), /нужна цена/);
  assert.deepEqual(page.problems, []); await page.context().close();
});

test('ошибки не дают опубликовать, товар первого экрана не удалить, старую версию можно вернуть', async () => {
  const g = github(); g.edit('catalog', (d) => { const i = d.items.find((x) => x.id === 'neo'); i.colors = [['White', '#F2F2F0']]; delete i.photos; }); g.commits.c0 = g.commits[g.head]; g.head = 'c0';
  const page = await open(g); await enter(page); await ready(page);
  await go(page, '#/item/ip18pro'); assert.equal(await page.locator('text=Удалить товар').count(), 0);
  /* единственный цвет без названия — не ошибка */
  await go(page, '#/item/neo'); await label(page, 'Название цвета').fill(''); await label(page, 'Название цвета').press('Tab'); await page.waitForTimeout(200); await page.click('header .b.red'); assert.match(await page.textContent('dialog'), /Опубликовать на сайте/); await page.keyboard.press('Escape'); await label(page, 'Название цвета').fill('White'); await label(page, 'Название цвета').press('Tab');
  await go(page, '#/item/deck'); await label(page, 'Название').fill(''); await page.waitForTimeout(200); await page.click('header .b.red'); assert.match(await page.textContent('dialog'), /Товар без названия/); await page.click('dialog .b'); assert.equal(g.messages.length, 0);
  await page.click('text=Удалить товар'); await page.click('dialog .b.red'); await page.waitForTimeout(200); await publish(page); await page.waitForFunction(() => /Сохранено|Обновлено/.test(document.querySelector('.state').textContent));
  assert.ok(!g.catalog().items.some((i) => i.id === 'deck'));
  await go(page, '#/history'); await page.click('.hs .b'); await page.click('dialog .b.red'); await page.waitForFunction(() => /Не опубликовано: 1/.test(document.querySelector('.state').textContent)); await publish(page);
  await page.waitForFunction(() => /Сохранено|Обновлено/.test(document.querySelector('.state').textContent)); assert.ok(g.catalog().items.some((i) => i.id === 'deck'));
  assert.deepEqual(page.problems, []); await page.context().close();
});

test('телефон: разделы помещаются по ширине', async () => {
  const g = github(), page = await open(g, { width: 390, height: 844 }); await enter(page); await ready(page);
  for (const s of ['items', 'item/ip17pro', 'types', 'texts', 'shop', 'buy', 'tradein', 'repair', 'history']) { await go(page, '#/' + s); await shot(page, 'tel-' + s.replace('/', '-')); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), s); }
  await page.context().close();
});
