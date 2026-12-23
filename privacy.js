/* Разрешения посетителя. Сейчас внешний сервис один: карта Яндекса. Пока её не разрешили, к Яндексу не уходит ни одного запроса.
   Новый внешний скрипт (Метрика, чат, пиксель) подключайте так же: отдельный ключ в PARTS и загрузка только при T59_consent.ok('ключ'). */
(function(){
  var KEY = 't59-consent', mem = null;
  var PARTS = [['map', 'Карта Яндекса', 'Показывает магазин на живой карте. Яндекс получит ваш IP-адрес и сведения о браузере и сможет сохранить свои cookie. Без разрешения вместо карты показана схема проезда.']];
  function read(){ if (mem) return mem; try { mem = JSON.parse(localStorage.getItem(KEY)); } catch(e){} return mem; }
  function set(v){ mem = v; try { localStorage.setItem(KEY, JSON.stringify(v)); } catch(e){} bar.hidden = true; document.dispatchEvent(new CustomEvent('t59-consent')); }
  function all(on){ var v = { t: new Date().toISOString().slice(0, 10) }; PARTS.forEach(function(p){ v[p[0]] = on; }); return v; }

  /* журнал нажатий прежней версии сайта больше не ведётся: стираем то, что он успел записать */
  try { localStorage.removeItem('t59-ab-log'); localStorage.removeItem('t59-ab-n'); } catch(e){}

  var bar = document.createElement('section'); bar.className = 'ck'; bar.setAttribute('aria-label', 'Cookie и карта'); bar.hidden = !!read();
  bar.innerHTML = '<p>Показать карту Яндекса? Яндекс получит ваш IP-адрес и сможет сохранить свои cookie. Сам сайт работает без cookie. <a href="docs.html#cookie">Подробнее</a></p>' +
    '<div><button type="button" data-ck="yes">Принять</button><button type="button" data-ck="no">Отклонить</button><button type="button" class="ck-t" data-ck-open>Настроить</button></div>';
  document.body.insertBefore(bar, document.body.firstChild);

  var dlg = document.createElement('dialog'); dlg.className = 'ck-d'; dlg.setAttribute('aria-labelledby', 'ckT');
  dlg.innerHTML = '<h2 id="ckT">Настройки cookie</h2>' +
    '<div class="ck-r"><b>Необходимое</b><span>Корзина и этот выбор хранятся в памяти вашего браузера и никуда не отправляются. Работает всегда.</span></div>' +
    PARTS.map(function(p){ return '<label class="ck-r"><input type="checkbox" name="' + p[0] + '"><b>' + p[1] + '</b><span>' + p[2] + '</span></label>'; }).join('') +
    '<div class="ck-a"><button type="button" data-ck-save>Сохранить</button><button type="button" class="ck-t" data-ck-close>Закрыть</button></div>';
  document.body.appendChild(dlg);
  function open(){ var v = read() || {}; dlg.querySelectorAll('input').forEach(function(i){ i.checked = !!v[i.name]; }); if (!dlg.open) dlg.showModal(); }

  document.addEventListener('click', function(e){
    var t = e.target; if (!t.closest) return;
    var b = t.closest('[data-ck]'); if (b){ set(all(b.getAttribute('data-ck') === 'yes')); return; }
    if (t.closest('[data-ck-open]')){ open(); return; }
    if (t === dlg || t.closest('[data-ck-close]')){ dlg.close(); return; }
    if (t.closest('[data-ck-save]')){ var v = all(false); dlg.querySelectorAll('input').forEach(function(i){ v[i.name] = i.checked; }); set(v); dlg.close(); }
  });
  /* Escape закрывает только это окно, а не страницу товара под ним */
  window.addEventListener('keydown', function(e){ if (e.key === 'Escape' && dlg.open){ e.preventDefault(); e.stopImmediatePropagation(); dlg.close(); } }, true);

  window.T59_consent = { ok: function(k){ var v = read(); return !!(v && v[k]); }, allow: function(k){ var v = all(false), o = read() || {}; PARTS.forEach(function(p){ v[p[0]] = !!o[p[0]]; }); v[k] = true; set(v); }, open: open };
})();
