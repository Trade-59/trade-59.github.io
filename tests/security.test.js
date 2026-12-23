/* Защита сайта: корзина, цены, количество, XSS, служебные файлы.
   Всё проверяется на локальной копии, запросы наружу перехватываются. Запуск: cd tests && npm install && npm test
   Нужен Google Chrome; другой путь к браузеру — в переменной CHROME. */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright-core');

const ROOT = path.join(__dirname, '..');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
let server, browser, base;

before(async () => {
  server = http.createServer((q, s) => {
    if (q.url === '/favicon.ico') { s.writeHead(204).end(); return; }
    const p = decodeURIComponent(new URL(q.url, 'http://x').pathname), f = path.join(ROOT, p === '/' ? 'index.html' : p);
    if (!f.startsWith(ROOT + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { s.writeHead(404).end(); return; }
    s.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = 'http://127.0.0.1:' + server.address().port;
  browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' });
});
after(async () => { if (browser) await browser.close(); if (server) server.close(); });

/* mocks: { 'начало адреса': ответ }. Остальные внешние запросы обрываются и попадают в page.external */
async function open(url, { cart, mocks = {} } = {}) {
  const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage(); page.problems = []; page.external = [];
  page.on('pageerror', (e) => page.problems.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') page.problems.push(m.text()); });
  await ctx.route((u) => u.origin !== base, (r) => {
    const u = r.request().url(); page.external.push(u);
    const k = Object.keys(mocks).find((x) => u.startsWith(x)); return k ? r.fulfill(mocks[k]) : r.abort();
  });
  await ctx.addInitScript((c) => {
    if (sessionStorage.seeded) return; sessionStorage.seeded = '1';
    if (c !== null) localStorage.setItem('t59-cart', c);
  }, cart === undefined ? null : typeof cart === 'string' ? cart : JSON.stringify(cart));
  await page.goto(base + url); await page.waitForFunction(() => window.T59);
  return page;
}
const openCart = (page) => page.evaluate(() => window.T59.openCart());
const lines = (page) => page.$$eval('.ci', (a) => a.map((x) => ({ name: x.querySelector('.ci-n').textContent, cfg: x.querySelector('.ci-c').textContent, q: x.querySelector('.qty span').textContent, sum: +x.querySelector('.ci-p').textContent.replace(/\D/g, '') })));
const total = (page) => page.$eval('.cd-tot b', (b) => +b.textContent.replace(/\D/g, ''));
const SWITCH = { name: 'Nintendo Switch 2', cfg: '', brand: 'Nintendo' };
async function sample(page) { return page.evaluate(() => { const i = ITEMS.find((x) => x.id === 'ps5pro'); return { name: i.name, cfg: [i.mem[0] && i.mem[0][0], i.sim.length > 1 && i.sim[0][0], i.colors[0] && i.colors[0][0]].filter(Boolean).join(', ') || i.cfg, price: i.price }; }); }

test('4. цена из памяти браузера не используется, сумма считается по каталогу', async () => {
  let page = await open('/'); const it = await sample(page); await page.context().close();
  page = await open('/', { cart: [{ ...it, price: 1, q: 2 }] }); await openCart(page);
  assert.deepEqual(await lines(page), [{ name: it.name, cfg: it.cfg, q: '2', sum: it.price * 2 }]);
  assert.equal(await total(page), it.price * 2);
  await page.context().close();
});

/* корзина хранит всё сразу, поэтому берём товары со своей таблицей цен — каждый третий, остальные — каждый двадцатый */
test('4. варианты товаров попадают в корзину по цене со страницы товара и переживают перезагрузку', async () => {
  const page = await open('/');
  const bad = await page.evaluate(() => {
    const out = []; let n = 0;
    ITEMS.filter((i, k) => i.id === 'ip18pro' || k % (i.vars ? 3 : 20) === 0).forEach((i) => (i.mem.length ? i.mem : [null]).forEach((m) => (i.sim.length ? i.sim : [null]).forEach((s) => (i.colors.length ? i.colors : [null]).forEach((c) => {
      const cfg = [m && m[0], i.sim.length > 1 && s[0], c && c[0]].filter(Boolean).join(', ') || i.cfg, v = i.vars && i.vars.find((x) => x[0] === (m ? m[0] : '') && x[1] === (s ? s[0] : '') && x[2] === (c ? c[0] : '')), price = i.vars ? (v ? v[3] : 0) : (m ? m[1] : i.price) + (s ? s[1] : 0);
      if (!price) { if (T59.addItem({ name: i.name, cfg, price: 1 }, 1)) out.push(['продаётся вариант, которого нет', i.name, cfg]); return; }
      n++;
      if (!T59.addItem({ name: i.name, cfg, price: 1 }, 1)) { out.push(['не добавлен', i.name, cfg]); return; }
      const saved = JSON.parse(localStorage.getItem('t59-cart')).find((x) => x.name === i.name && x.cfg === cfg);
      if (saved.price !== price || !(price > 0)) out.push([i.name, cfg, saved.price, price]);
    }))));
    window.variants = n; return out;
  });
  assert.deepEqual(bad, []);
  const n = await page.evaluate(() => window.variants); assert.ok(n > 75);
  await page.reload(); await page.waitForFunction(() => window.T59); await openCart(page);
  assert.equal((await lines(page)).length, n);
  await page.context().close();
});

test('каталог: цена на карточке, странице и в списке вариантов совпадает, фото на месте', async () => {
  const page = await open('/');
  const r = await page.evaluate(() => {
    const bad = [], t = { m: 0, s: 0, c: 0 };
    ITEMS.forEach((i) => { const f = T59_first(i); if (T59_price(i, f.m, f.s, f.c) !== i.price) bad.push(['цена', i.id]);
      /* любая кнопка приводит к варианту, который есть в продаже, и сама остаётся выбранной */
      ['m', 's', 'c'].forEach((k) => ({ m: i.mem, s: i.sim, c: i.colors })[k].forEach((_, n) => { const x = T59_fit(i, { ...f, [k]: n }, k); if (x[k] !== n || !T59_price(i, x.m, x.s, x.c)) bad.push(['выбор', i.id, k, n]); })); });
    return { bad, photos: [...new Set(ITEMS.flatMap((i) => Object.values(i.photos || {}).flat()))] };
  });
  assert.deepEqual(r.bad, []);
  assert.deepEqual(r.photos.filter((p) => !fs.existsSync(path.join(ROOT, p)) || !fs.existsSync(path.join(ROOT, p.replace('img/p/', 'img/s/')))), []);
  await page.context().close();
});

test('5. неверное количество отбрасывается, большое ограничено, отрицательной суммы не бывает', async () => {
  let page = await open('/'); const it = await sample(page); await page.context().close();
  for (const q of [-3, 0, 1.5, '2', null, 1e999, {}]) {
    page = await open('/', { cart: [{ ...it, q }] }); await openCart(page);
    assert.equal((await lines(page)).length, 0, 'количество ' + JSON.stringify(q)); await page.context().close();
  }
  page = await open('/', { cart: [{ ...it, q: 500 }, { ...it, q: 3 }] }); await openCart(page);
  assert.deepEqual((await lines(page)).map((l) => l.q), ['9']);
  const r = await page.evaluate((d) => [1, -1, 0.5, NaN].map((q) => T59.addItem(d, q)), it);
  assert.deepEqual(r, [false, false, false, false]);
  assert.equal(await total(page), it.price * 9);
  await page.click('[data-cq="1"]'); assert.equal((await lines(page))[0].q, '9');
  await page.click('[data-cq="-1"]'); assert.equal((await lines(page))[0].q, '8');
  await page.click('[data-rm]'); await page.waitForSelector('.cd-e');
  await page.context().close();
});

test('5. повреждённая корзина и неизвестные товары не ломают сайт', async () => {
  for (const cart of ['{', 'null', '5', '{"a":1}', '[null,1,"x",{}]', JSON.stringify([{ name: 'Бесплатный товар', cfg: '', price: 0, q: 1 }, { ...SWITCH, cfg: 'нет такого', q: 1 }])]) {
    const page = await open('/', { cart }); await openCart(page);
    assert.ok(await page.$('.cd-e'), cart); assert.deepEqual(page.problems, [], cart); await page.context().close();
  }
});

const XSS = '<img src=x onerror="window.pwned=1"><svg onload="window.pwned=1">"\'><b id=inj>';
test('10. код из памяти браузера не попадает в разметку корзины', async () => {
  let page = await open('/'); const it = await sample(page); await page.context().close();
  page = await open('/', { cart: [{ ...it, q: XSS }, { ...it, name: XSS, q: 1 }, { ...it, cfg: XSS, q: 1 }, { ...it, brand: XSS, price: XSS, q: 1 }] });
  await openCart(page); await page.waitForTimeout(200);
  assert.equal((await lines(page)).length, 1); assert.equal(await page.evaluate(() => window.pwned), undefined); assert.equal(await page.$('#inj'), null);
  await page.context().close();
});

test('10. поля заказа, поиск и трейд-ин выводятся текстом, заказ доходит до отправки', async () => {
  const page = await open('/'); const it = await sample(page);
  await page.fill('.hs-q input', XSS); await page.waitForSelector('.hs-sug-on'); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
  await page.evaluate((x) => { document.querySelector('[data-brand="Другое"]').click(); const i = document.querySelector('[data-f="other"]'); i.value = x; i.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('[data-brand="Другое"]').click(); }, XSS);
  assert.equal(await page.$eval('[data-t="give"]', (b) => b.textContent), XSS);
  await page.evaluate((d) => { T59.addItem(d, 2); T59.openCart(); }, it);
  await page.click('[data-dv="courier"]');
  await page.fill('.cd-form [name=tel]', '9000000000'); await page.fill('.cd-form [name=name]', XSS); await page.fill('.cd-form [name=addr]', XSS);
  await page.check('.cd-form [name=agree]'); await page.click('.cd-f [type=submit]'); await page.waitForSelector('.cd-send');
  const text = new URL(await page.getAttribute('[data-ch="wa"]', 'href')).searchParams.get('text');
  assert.ok(text.includes(XSS)); assert.ok(text.replace(/\s/g, '').includes(String(it.price * 2) + '₽'));
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() => window.pwned), undefined); assert.equal(await page.$('#inj'), null); assert.deepEqual(page.problems, []);
  await page.context().close();
});

test('10. адрес товара: код в ссылке не выполняется, настоящий товар открывается', async () => {
  const bad = await open('/#/p/' + encodeURIComponent(XSS)); assert.equal(await bad.evaluate(() => window.pwned), undefined); assert.equal(await bad.$('.pm-page.open'), null); await bad.context().close();
  const ok = await open('/'); await ok.evaluate(() => T59_openPmId('ps5pro')); await ok.waitForSelector('.pm-page.open'); assert.match(ok.url(), /#\/p\/ps5pro$/);
  await ok.context().close();
});

test('10. политика безопасности: чужой код и адреса блокируются, страницы работают без нарушений', async () => {
  for (const url of ['/', '/docs.html']) {
    const page = url === '/' ? await open(url) : await (async () => { const c = await browser.newContext(); const p = await c.newPage(); p.problems = []; p.on('console', (m) => { if (m.type() === 'error') p.problems.push(m.text()); }); p.on('pageerror', (e) => p.problems.push(String(e))); await p.goto(base + url); return p; })();
    await page.waitForTimeout(300); assert.deepEqual(page.problems, [], url);
    const r = await page.evaluate(async (x) => {
      const d = document.createElement('div'); d.innerHTML = x; document.body.appendChild(d);
      const s = document.createElement('script'); s.src = 'https://evil.example/x.js'; const scr = new Promise((ok) => { s.onload = () => ok('loaded'); s.onerror = () => ok('blocked'); }); document.head.appendChild(s);
      const viol = []; document.addEventListener('securitypolicyviolation', (e) => viol.push(e.effectiveDirective));
      await fetch('https://evil.example/?c=1').catch(() => {});
      await new Promise((ok) => setTimeout(ok, 300));
      return { pwned: window.pwned, scr: await scr, viol };
    }, XSS);
    assert.equal(r.pwned, undefined, url); assert.equal(r.scr, 'blocked'); assert.ok(r.viol.includes('connect-src'), url);
    await page.context().close();
  }
});

test('10. карта показывается сразу, политика безопасности её пропускает', async () => {
  /* имитация API карты: скрипт, eval, запрос тайла */
  const cors = { 'access-control-allow-origin': '*' };
  const api = `window.ymaps3={ready:Promise.resolve(),YMap:function(el){this.addChild=function(){};window.evalOk=eval('1+1')===2;fetch('https://core-renderer-tiles.maps.yandex.net/t').then(function(){window.tileOk=true})},YMapDefaultSchemeLayer:function(){},YMapDefaultFeaturesLayer:function(){},YMapMarker:function(){}}`;
  const yes = await open('/', { mocks: { 'https://api-maps.yandex.ru/v3/': { contentType: 'text/javascript', body: api }, 'https://core-renderer-tiles.maps.yandex.net/': { headers: cors, body: 'ok' } } });
  await yes.evaluate(() => document.querySelector('.c5-map').scrollIntoView()); await yes.waitForSelector('.c5-map.c5-ok');
  await yes.waitForFunction(() => window.evalOk && window.tileOk); assert.deepEqual(yes.problems, []); await yes.context().close();
  /* API недоступен — вместо него открывается виджет в рамке */
  const wid = await open('/', { mocks: { 'https://yandex.ru/map-widget/': { contentType: 'text/html', body: 'карта' } } });
  await wid.evaluate(() => document.querySelector('.c5-map').scrollIntoView()); await wid.waitForSelector('.c5-map.c5-widget.c5-ok');
  assert.ok(!wid.problems.some((p) => /Content Security Policy/.test(p))); await wid.context().close();
});

test('12 и 3. в репозитории нет служебных файлов и секретных ключей', () => {
  /* main публикуется целиком, поэтому проверяем всё, что отслеживает git */
  const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(Boolean);
  const FORBIDDEN = /(^|\/)(\.env(\..*)?|\.git|\.htpasswd|id_rsa|id_ed25519|node_modules|\.DS_Store)(\/|$)|\.(pem|key|p12|sql|sqlite|db|bak|old|orig|swp|log|zip|tar|t?gz|rar|7z)$|~$/i;
  assert.deepEqual(files.filter((f) => FORBIDDEN.test(f)), []);
  const SECRET = /-----BEGIN [A-Z ]*PRIVATE KEY|\b(sk|rk)_live_\w{10,}|\bgh[pousr]_\w{30,}|\bgithub_pat_\w{30,}|\bAKIA[0-9A-Z]{16}\b|\b\d{8,10}:AA[\w-]{32,}|\bxox[abp]-\w{10,}|(secret|password|passwd|token)["']?\s*[:=]\s*["'][^"'\s]{8,}["']/i;
  assert.deepEqual(files.filter((f) => /\.(html|js|css|json|md|txt|svg|ya?ml)$/.test(f) && SECRET.test(fs.readFileSync(path.join(ROOT, f), 'utf8'))), []);
});
