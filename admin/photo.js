/* Подготовка фото в браузере: размер, белый фон, WebP. Возвращает { big, small } для img/p и img/s. */
(function () {
  'use strict';
  const MAX = 1200, SMALL = 560;
  function canvas(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
  async function read(file) {
    const url = URL.createObjectURL(file), img = new Image();
    try { img.src = url; await img.decode(); } catch (e) { throw new Error('Не удалось открыть «' + file.name + '». Подойдут JPG, PNG или WebP.'); } finally { URL.revokeObjectURL(url); }
    const k = Math.min(1, MAX / Math.max(img.naturalWidth, img.naturalHeight)), c = canvas(img.naturalWidth * k, img.naturalHeight * k), x = c.getContext('2d', { willReadFrequently: true });
    x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, c.width, c.height);
    return c;
  }
  const light = (d, i) => Math.min(d[i], d[i + 1], d[i + 2]);
  /* фон белый, если белые все четыре угла */
  function isWhite(c) {
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, w = c.width, h = c.height;
    return [0, w - 1, (h - 1) * w, h * w - 1].every((p) => d[p * 4 + 3] > 250 && light(d, p * 4) > 240);
  }
  /* убираем только белое, связанное с краем: белые детали внутри товара остаются */
  function cut(src) {
    const w = src.width, h = src.height, out = canvas(w, h), x = out.getContext('2d', { willReadFrequently: true }); x.drawImage(src, 0, 0);
    const im = x.getImageData(0, 0, w, h), d = im.data, seen = new Uint8Array(w * h), st = new Int32Array(w * h); let n = 0;
    const add = (p) => { if (!seen[p] && light(d, p * 4) >= 238) { seen[p] = 1; st[n++] = p; } };
    for (let i = 0; i < w; i++) { add(i); add((h - 1) * w + i); }
    for (let j = 0; j < h; j++) { add(j * w); add(j * w + w - 1); }
    while (n) { const p = st[--n], i = p % w; if (i) add(p - 1); if (i < w - 1) add(p + 1); if (p >= w) add(p - w); if (p < w * (h - 1)) add(p + w); }
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let p = 0; p < w * h; p++) {
      const i = p % w, j = (p - i) / w, q = p * 4;
      if (seen[p]) { d[q + 3] = 0; continue; }
      /* край товара: вычитаем примесь белого, чтобы не было светлой каймы */
      if ((i && seen[p - 1]) || (i < w - 1 && seen[p + 1]) || (j && seen[p - w]) || (j < h - 1 && seen[p + w])) {
        const a = Math.max(.15, Math.min(1, (255 - light(d, q)) / 90));
        for (let k = 0; k < 3; k++) d[q + k] = Math.max(0, Math.min(255, (d[q + k] - 255 * (1 - a)) / a));
        d[q + 3] = Math.round(255 * a);
      }
      if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < y0) y0 = j; if (j > y1) y1 = j;
    }
    if (x1 < 0) return src;
    x.putImageData(im, 0, 0);
    const t = canvas(x1 - x0 + 1, y1 - y0 + 1); t.getContext('2d').drawImage(out, -x0, -y0); return t;
  }
  function encode(c, clear) {
    return new Promise((ok, no) => c.toBlob((b) => {
      if (b && b.type === 'image/webp') return ok(b);
      c.toBlob((f) => (f ? ok(f) : no(new Error('Браузер не смог сохранить фото.'))), clear ? 'image/png' : 'image/jpeg', .88); /* Safari не пишет WebP */
    }, 'image/webp', .86));
  }
  async function make(src, clear) {
    const c = clear ? cut(src) : src, d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let alpha = false;
    for (let i = 3; i < d.length; i += 4) if (d[i] < 250) { alpha = true; break; }
    const k = Math.min(1, SMALL / Math.max(c.width, c.height)), s = canvas(c.width * k, c.height * k), x = s.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, s.width, s.height);
    const [big, small] = await Promise.all([encode(c, alpha), encode(s, alpha)]);
    return { big, small, ext: { 'image/webp': 'webp', 'image/png': 'png', 'image/jpeg': 'jpg' }[big.type] };
  }
  window.Photo = { read, isWhite, make };
})();
