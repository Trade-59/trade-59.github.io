/* Вход и сохранение. Своего сервера у сайта нет: правки записываются в репозиторий через GitHub,
   и право на запись при каждом сохранении проверяет GitHub, а не эта страница.
   Ключ доступа в код не попадает: владелец вводит его один раз, на устройстве он лежит зашифрованным паролем. */
(function () {
  'use strict';
  const REPO = 'Trade-59/trade-59.github.io', BRANCH = 'main', API = 'https://api.github.com/repos/' + REPO;
  const FILES = { catalog: ['data/catalog.js', 'window.T59_DATA='], site: ['data/site.js', 'window.T59_SITE='] };
  const VAULT = 't59-admin-key', ROUNDS = 600000;
  let token = '';

  class Fail extends Error { constructor(msg, code) { super(msg); this.code = code; } }

  async function api(path, opt = {}) {
    let r;
    try {
      r = await fetch(API + path, { method: opt.method || 'GET', cache: 'no-store', credentials: 'omit',
        headers: { Authorization: 'Bearer ' + token, Accept: opt.raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
        body: opt.body ? JSON.stringify(opt.body) : undefined });
    } catch (e) { throw new Fail('Нет связи с GitHub. Проверьте интернет и попробуйте ещё раз.', 0); }
    if (r.ok) return opt.raw ? r.text() : r.json();
    if (r.status === 401) throw new Fail('Ключ не подходит или его срок закончился. Создайте новый.', 401);
    if (r.status === 429 || (r.status === 403 && r.headers.get('x-ratelimit-remaining') === '0')) throw new Fail('Слишком много запросов. Подождите несколько минут.', 429);
    if (r.status === 403 || r.status === 404) throw new Fail('У этого ключа нет права менять сайт. Нужен доступ Contents: Read and write к репозиторию ' + REPO + '.', 403);
    throw new Fail('GitHub ответил ошибкой ' + r.status + '. Попробуйте ещё раз.', r.status);
  }

  /* ---------- ключ на устройстве: AES-GCM, пароль через PBKDF2 ---------- */
  const b64 = (u) => { let s = ''; new Uint8Array(u).forEach((c) => { s += String.fromCharCode(c); }); return btoa(s); };
  const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  async function derive(password, salt) {
    const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ROUNDS }, k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function remember(password) {
    const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
    const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await derive(password, salt), new TextEncoder().encode(token));
    localStorage.setItem(VAULT, JSON.stringify({ salt: b64(salt), iv: b64(iv), data: b64(data) }));
  }
  const saved = () => { try { return !!JSON.parse(localStorage.getItem(VAULT)).data; } catch (e) { return false; } };
  async function unlock(password) {
    const v = JSON.parse(localStorage.getItem(VAULT));
    try { token = new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(v.iv) }, await derive(password, unb64(v.salt)), unb64(v.data))); }
    catch (e) { throw new Fail('Неверный пароль.', 'password'); }
  }
  /* право на запись видно только по записи: создаём пустой объект, в сайт он не попадает */
  const check = () => api('/git/blobs', { method: 'POST', body: { content: '', encoding: 'utf-8' } });

  /* ---------- чтение ---------- */
  function parse(text, name) {
    const p = FILES[name][1], t = text.trim();
    if (!t.startsWith(p)) throw new Fail('Файл ' + FILES[name][0] + ' повреждён, его нужно поправить вручную.', 'format');
    try { return JSON.parse(t.slice(p.length).replace(/;\s*$/, '')); } catch (e) { throw new Fail('Файл ' + FILES[name][0] + ' повреждён, его нужно поправить вручную.', 'format'); }
  }
  const obj = (o) => '{\n' + Object.keys(o).map((k) => JSON.stringify(k) + ':' + JSON.stringify(o[k])).join(',\n') + '\n}';
  function print(name, d) {
    if (name === 'catalog') return FILES.catalog[1] + '\n{"v":1,"types":[\n' + d.types.map((x) => JSON.stringify(x)).join(',\n') + '\n],"items":[\n' + d.items.map((x) => JSON.stringify(x)).join(',\n') + '\n]};\n';
    return FILES.site[1] + '\n{\n' + Object.keys(d).map((k) => JSON.stringify(k) + ':' + (Array.isArray(d[k]) || typeof d[k] !== 'object' ? JSON.stringify(d[k]) : obj(d[k]))).join(',\n') + '\n};\n';
  }
  async function head() { return (await api('/git/ref/heads/' + BRANCH)).object.sha; }
  async function load(commit) {
    commit = commit || await head();
    const [catalog, site] = await Promise.all(['catalog', 'site'].map(async (n) => parse(await api('/contents/' + FILES[n][0] + '?ref=' + commit, { raw: true }), n)));
    return { commit, catalog, site };
  }

  /* ---------- слияние: правки, сделанные за это время в другом месте, не теряются ---------- */
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  function mergeList(base, mine, theirs, key) {
    const map = (l) => new Map(l.map((x) => [x[key], x])), B = map(base), M = map(mine), T = map(theirs);
    const pick = (id) => { const b = B.get(id), m = M.get(id), t = T.get(id); return same(m, b) ? t : m; };
    const order = same(mine.map((x) => x[key]), base.map((x) => x[key])) ? theirs : mine, ids = order.map((x) => x[key]);
    mine.concat(theirs).forEach((x) => { if (!ids.includes(x[key])) ids.push(x[key]); });
    return ids.map(pick).filter(Boolean);
  }
  function mergeObj(base, mine, theirs, deep) {
    const out = {};
    new Set(Object.keys(theirs).concat(Object.keys(mine))).forEach((k) => {
      const plain = [base[k], mine[k], theirs[k]].every((v) => v && typeof v === 'object' && !Array.isArray(v));
      const v = deep && plain ? mergeObj(base[k], mine[k], theirs[k], false) : same(mine[k], base[k]) ? theirs[k] : mine[k];
      if (v !== undefined) out[k] = v;
    });
    return out;
  }
  function merge(base, mine, theirs) {
    return { catalog: { v: 1, types: mergeList(base.catalog.types, mine.catalog.types, theirs.catalog.types, 'id'), items: mergeList(base.catalog.items, mine.catalog.items, theirs.catalog.items, 'id') },
      site: mergeObj(base.site, mine.site, theirs.site, true) };
  }

  /* ---------- запись одним коммитом: данные и новые фото вместе ---------- */
  async function publish(base, mine, photos, message, step) {
    for (let attempt = 0; attempt < 3; attempt++) {
      step('Проверяю, что изменилось на сайте');
      const now = await head(), theirs = now === base.commit ? base : await load(now), next = merge(base, mine, theirs), tree = [];
      ['catalog', 'site'].forEach((n) => { if (!same(next[n], theirs[n])) tree.push({ path: FILES[n][0], mode: '100644', type: 'blob', content: print(n, next[n]) }); });
      const used = JSON.stringify(next.catalog), list = Object.keys(photos).filter((p) => !photos[p].done && used.includes(JSON.stringify(p)));
      for (let i = 0; i < list.length; i++) {
        step('Загружаю фото ' + (i + 1) + ' из ' + list.length);
        const f = photos[list[i]];
        for (const [path, blob] of [[list[i], f.big], [list[i].replace('img/p/', 'img/s/'), f.small]]) {
          f.sha = f.sha || {};
          if (!f.sha[path]) f.sha[path] = (await api('/git/blobs', { method: 'POST', body: { content: b64(await blob.arrayBuffer()), encoding: 'base64' } })).sha;
          tree.push({ path, mode: '100644', type: 'blob', sha: f.sha[path] });
        }
      }
      if (!tree.length) return { commit: now, catalog: next.catalog, site: next.site };
      step('Сохраняю');
      const parent = await api('/git/commits/' + now);
      const t = await api('/git/trees', { method: 'POST', body: { base_tree: parent.tree.sha, tree } });
      const c = await api('/git/commits', { method: 'POST', body: { message, tree: t.sha, parents: [now] } });
      try { await api('/git/refs/heads/' + BRANCH, { method: 'PATCH', body: { sha: c.sha, force: false } }); }
      catch (e) { if (e.code === 422 || e.code === 409) continue; throw e; } /* кто-то сохранил раньше: повторяем поверх его правок */
      return { commit: c.sha, catalog: next.catalog, site: next.site };
    }
    throw new Fail('Сайт сейчас меняет кто-то ещё. Нажмите «Опубликовать» ещё раз.', 'busy');
  }

  /* сайт обновился, когда отдаёт те же данные, что мы записали */
  async function live(d) {
    const [c, s] = await Promise.all(['catalog', 'site'].map((n) => fetch('../' + FILES[n][0] + '?t=' + Date.now(), { cache: 'no-store' }).then((r) => r.text()).then((t) => parse(t, n))));
    return same(c, d.catalog) && same(s, d.site);
  }
  const history = async () => (await api('/commits?sha=' + BRANCH + '&path=data&per_page=30')).map((c) => ({ sha: c.sha, text: c.commit.message.split('\n')[0], date: c.commit.author.date, who: c.author ? c.author.login : c.commit.author.name }));

  window.Store = { REPO, saved, unlock, remember, check, load, publish, live, history, same,
    use(t) { token = t; }, lock() { token = ''; }, forget() { token = ''; localStorage.removeItem(VAULT); } };
})();
