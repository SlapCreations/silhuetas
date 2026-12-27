(function () {
  const $ = i => document.getElementById(i), { max, min, round, floor } = Math, cv = $('cv'), cx = cv.getContext('2d'), nf = (x, d = 1) => x.toLocaleString('pt-PT', { maximumFractionDigits: d, minimumFractionDigits: d });
  let img = null, name = 'Silhueta', style = 'tracos', view = 'sil', brush = null, A = null, pl = null, B = null, run = 0, touchedH = false;
  // ---------- histórico: cada passo guarda tudo o que o utilizador pode mudar, e o resultado já calculado ----------
  const CTL = ['detail', 'dark', 'thr', 'bg', 'cont', 'w', 'h', 't', 'lw', 'base'], MAXH = 60, masks = new WeakMap(); let hist = [], pos = -1, live = false;
  const vals = () => Object.fromEntries(CTL.map(i => [i, $(i).type === 'checkbox' ? $(i).checked : $(i).value]));
  const snap = () => ({ A, edit: A.edit, seed: A.seed, style, name, touchedH, v: vals(), res: null });
  const same = (a, b) => a.A === b.A && a.edit === b.edit && a.seed === b.seed && a.style === b.style && CTL.every(i => a.v[i] === b.v[i]);
  function commit() { live = false; if (!A) return; const n = snap(); if (pos >= 0 && same(hist[pos], n)) return; hist = hist.slice(max(0, pos + 2 - MAXH), pos + 1); hist.push(n); pos = hist.length - 1; labels(); }
  function settle() { if (live || pos < 0) return; const n = snap(); n.res = { pl, B, ink: A.ink }; hist[pos] = n; } // as medidas podem ter sido ajustadas durante o cálculo
  function go(d) {
    if (st || !A) return; if (live) commit(); if (!hist[pos + d]) return; clearTimeout(timer); pos += d; const h = hist[pos]; run++;
    A = h.A; A.edit = h.edit; A.seed = h.seed; A.mask = masks.get(h.seed) || null; name = h.name; touchedH = h.touchedH;
    for (const i of CTL) if ($(i).type === 'checkbox') $(i).checked = h.v[i]; else $(i).value = h.v[i];
    setStyle(h.style, false); note(); say(''); if (h.res) { ({ pl, B } = h.res); A.ink = h.res.ink; $('busy').hidden = true; report(); paint(); } else update();
  }
  // A: {w,h,rgba,gray,edit(0/1 desenhar/2 apagar),seed(1 pessoa/2 fundo),mask,flow}
  const num = (i, a, b) => { const v = parseFloat(String($(i).value).replace(',', '.')); return Number.isFinite(v) ? max(a, min(b, v)) : a; };
  async function load(file) {
    const u = URL.createObjectURL(file), im = new Image(); im.src = u;
    try { await im.decode(); } catch { say('Não consegui abrir esta imagem. Experimenta em JPG ou PNG.', 1); return; } finally { setTimeout(() => URL.revokeObjectURL(u), 1000); }
    say(''); name = 'Silhueta_' + (file.name || 'foto').replace(/\.[^.]+$/, '').normalize('NFD').replace(/[^\w-]+/g, '_').slice(0, 40); await setImage(im);
  }
  async function setImage(im) {
    const iw = im.naturalWidth || im.width, ih = im.naturalHeight || im.height, probe = draw(im, iw, ih, 400), drawing = Imagem.isDrawing(probe.data), c = draw(im, iw, ih, drawing ? 1600 : 1400);
    img = im; A = { w: c.width, h: c.height, rgba: c.data, gray: Imagem.gray(c.data), edit: new Uint8Array(c.width * c.height), seed: new Uint8Array(c.width * c.height), mask: null, flow: null, photo: c }; A.drawing = drawing; pl = B = null; touchedH = false; brush = null; view = 'sil';
    setStyle(drawing ? 'desenho' : 'tracos', false); note(); commit();
    $('empty').hidden = true; cv.hidden = false; $('tools').hidden = false; await update();
  }
  function note() { $('note').textContent = A.drawing ? 'Reconheci um desenho a preto e branco: uso os traços tal como estão.' : 'Reconheci uma foto. Se o recorte falhar, corrige com os pincéis por baixo da imagem.'; }
  function draw(im, iw, ih, m) { const s = min(2.5, m / max(iw, ih)), c = document.createElement('canvas'); c.width = max(2, round(iw * s)); c.height = max(2, round(ih * s)); const x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, c.width, c.height); return x.getImageData(0, 0, c.width, c.height); }
  function ink() {
    const { w, h, gray, edit, seed } = A, n = w * h, o = new Float32Array(n);
    if (style === 'desenho') { const t = 1 - $('thr').value / 100; for (let i = 0; i < n; i++) o[i] = max(0, min(1, 0.5 + (1 - t - gray[i]) * 1.2)); }
    else {
      const useMask = style === 'cheia' || $('bg').checked; if (useMask && !A.mask) { A.auto = A.auto || Imagem.segment(A.rgba, w, h, null); A.mask = masks.get(seed) || Imagem.segment(A.rgba, w, h, seed, A.auto); masks.set(seed, A.mask); }
      const M = useMask ? A.mask : null;
      if (style === 'cheia') for (let i = 0; i < n; i++) o[i] = M.soft[i];
      else {
        const g = Imagem.normalize(gray, M), sc = max(w, h) / 860 * 1.5; A.flow = A.flow || Imagem.flowLines(gray, w, h, sc);
        const d = $('detail').value / 100, hi = 0.034 * Math.pow(0.16, d), lo = hi * 0.5, b = Imagem.blur(g, w, h, sc * 1.3), dk = $('dark').value / 100, inn = M ? Motor.edt(M.map(v => v ? 0 : 1), w, h).d : null, m = new Uint8Array(n);
        for (let i = 0; i < n; i++) if ((!M || inn[i] > max(2.9, sc * 2)) && A.flow[i] > lo) m[i] = 1;
        const L = Imagem.labels(m, w, h), pk = new Float32Array(L.n + 1); for (let i = 0; i < n; i++) if (m[i]) pk[L.l[i]] = max(pk[L.l[i]], A.flow[i]);
        const minA = (1.2 - d) * 90 * sc; for (let i = 0; i < n; i++) if (m[i] && (pk[L.l[i]] < hi || L.area[L.l[i]] < minA)) m[i] = 0;
        const D = new Uint8Array(n); for (let i = 0; i < n; i++) if ((!M || M[i]) && b[i] < dk) D[i] = 1; const LD = Imagem.labels(D, w, h); for (let i = 0; i < n; i++) if (D[i] && LD.area[LD.l[i]] > 60 * sc * sc) m[i] = 1;
        if (M && $('cont').checked) for (let i = 0; i < n; i++) if (M[i] && inn[i] <= max(2.9, sc * 2)) m[i] = 1;
        const s = Imagem.blur(Float32Array.from(m), w, h, sc * 0.55); for (let i = 0; i < n; i++) o[i] = s[i];
      }
    }
    for (let i = 0; i < n; i++) if (edit[i]) o[i] = edit[i] === 1 ? 1 : 0;
    return o;
  }
  const opts = () => ({ W: num('w', 40, 250), H: num('h', 40, 250), minw: num('lw', 0.8, 3), base: $('base').checked, baseH: max(2, num('lw', 0.8, 3) * 1.4) });
  let timer = 0; const later = (ms = 180) => { clearTimeout(timer); timer = setTimeout(update, ms); };
  async function update() {
    if (!A) return; const me = ++run; $('busy').hidden = false; $('go').disabled = $('gostl').disabled = true; labels(); await new Promise(r => setTimeout(r, 20)); if (me !== run) return;
    try {
      const I = ink(); await Motor.tick(); if (me !== run) return;
      if (!touchedH) fitH(I); const p = await Motor.plan(I, A.w, A.h, opts()); if (me !== run) return;
      pl = p; B = p ? Motor.build(p, num('t', 1, 10)) : null; A.ink = I;
    } catch (e) { console.error(e); pl = B = null; say('Não consegui calcular esta silhueta: ' + e.message, 1); }
    $('busy').hidden = true; settle(); report(); paint();
  }
  function fitH(I) { let x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1; for (let i = 0; i < I.length; i++) if (I[i] > 0.5) { const x = i % A.w, y = floor(i / A.w); x0 = min(x0, x); x1 = max(x1, x); y0 = min(y0, y); y1 = max(y1, y); } if (x1 < 0) return; const r = (y1 - y0 + 1) / (x1 - x0 + 1); let W = num('w', 40, 250), H = round(W * r + 1); if (H > 250) { H = 250; W = max(40, round(249 / r)); $('w').value = W; } $('h').value = max(40, H); }
  function report() {
    const u = $('chk'), v = $('verd'); u.innerHTML = ''; $('warn').textContent = ''; $('facts').innerHTML = '';
    if (!B) { v.textContent = A ? 'Não ficou nada para imprimir. Aumenta o detalhe ou desenha com o pincel.' : 'À espera de uma foto.'; return; }
    const c = B.check, add = (k, t) => { const l = document.createElement('li'); l.className = k; const b = document.createElement('b'); b.textContent = k === 'ok' ? '✓' : k === 'av' ? '!' : '✕'; const s = document.createElement('span'); s.textContent = t; l.append(b, s); u.append(l); return k; }, R = [];
    R.push(add(c.closed ? 'ok' : 'no', c.closed ? 'Malha fechada' : `Malha com ${c.open} arestas abertas`));
    R.push(add(c.bodies === 1 ? 'ok' : 'no', c.bodies === 1 ? 'Uma só peça, sem partes soltas' : `${c.bodies} partes soltas`));
    R.push(add(c.thin < 1 ? 'ok' : 'av', c.thin < 1 ? 'Nenhum traço abaixo de 0,8 mm' : `${nf(c.thin)} mm² com menos de 0,8 mm`));
    R.push(add('ok', 'Peça plana: sem ilhas nem zonas suspensas, não precisa de suportes'));
    R.push(add(c.area >= 100 ? 'ok' : 'av', `Primeira camada com ${nf(c.area / 100)} cm² na mesa`));
    R.push(add(c.tris < 3e5 ? 'ok' : 'av', `Malha com ${round(c.tris / 1000)} mil triângulos`));
    const L = pl.bridges.filter(b => b.mm > 0.5), lg = L.reduce((s, b) => max(s, b.mm), 0);
    R.push(add(lg > 10 ? 'av' : 'ok', L.length ? `${L.length} ${L.length === 1 ? 'ponte segura' : 'pontes seguram'} traços soltos, a maior com ${nf(lg)} mm` : 'Sem pontes visíveis'));
    if (pl.dropped) add('av', `${pl.dropped} ${pl.dropped === 1 ? 'ponto pequeno e afastado foi retirado' : 'pontos pequenos e afastados foram retirados'}`);
    const no = R.includes('no'), av = R.includes('av'); v.textContent = no ? 'Não imprimir ainda' : av ? 'Imprimível, com avisos' : 'Pronto a imprimir'; v.style.color = no ? 'var(--red)' : av ? 'var(--yel)' : '#3fb950';
    $('go').disabled = $('gostl').disabled = no;
    for (const [a, b] of [['Largura × altura', `${nf(c.w, 0)} × ${nf(c.h, 0)} mm`], ['Espessura', nf(num('t', 1, 10)) + ' mm'], ['PLA', nf(c.grams, 0) + ' g']]) { const d = document.createElement('div'), t = document.createElement('dt'), e = document.createElement('dd'); t.textContent = a; e.textContent = b; d.append(t, e); $('facts').append(d); }
  }
  // ---------- vista ----------
  let fit = null; // píxeis do ecrã -> análise
  function paint() {
    if (!A) return; const box = $('cvw').getBoundingClientRect(), mm = view === 'sil' && pl, W = mm ? pl.W + 6 : A.w, H = mm ? pl.H + 6 : A.h, s = min((box.width - 30) / W, (box.height - 30) / H), dpr = window.devicePixelRatio || 1; cv.width = max(1, round(W * s * dpr)); cv.height = max(1, round(H * s * dpr)); cv.style.width = W * s + 'px'; cv.style.height = H * s + 'px';
    const k = s * dpr; cx.setTransform(1, 0, 0, 1, 0, 0); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height);
    if (mm) {
      cx.setTransform(k, 0, 0, -k, 3 * k, (pl.H + 3) * k); cx.beginPath(); for (const r of B.rings) { r.forEach((q, i) => i ? cx.lineTo(q[0], q[1]) : cx.moveTo(q[0], q[1])); cx.closePath(); } cx.fillStyle = '#161616'; cx.fill('evenodd');
      if ($('showb').checked) { cx.strokeStyle = '#e5342b'; cx.lineWidth = max(1, pl.minw); cx.lineCap = 'round'; for (const b of pl.bridges) if (b.mm > 0.5) { const X = x => (x - pl.M + 0.5) * pl.p, Y = y => (pl.h - pl.M - y - 0.5) * pl.p; cx.beginPath(); cx.moveTo(X(b.ax), Y(b.ay)); cx.lineTo(X(b.bx), Y(b.by)); cx.stroke(); } }
      const m = pl.map; fit = (x, y) => [((x / s - 3) - m.ox) / m.s + m.x0, ((y / s - 3) - m.oy) / m.s + m.y0]; fit.r = 1 / (s * m.s);
    } else {
      const c = document.createElement('canvas'); c.width = A.w; c.height = A.h; const d = new ImageData(new Uint8ClampedArray(A.rgba), A.w, A.h), M = style !== 'desenho' && (style === 'cheia' || $('bg').checked) ? A.mask : null;
      for (let i = 0; i < A.w * A.h; i++) { if (M && !M[i]) { d.data[4 * i] = d.data[4 * i] * 0.25 + 170; d.data[4 * i + 1] = d.data[4 * i + 1] * 0.25 + 60; d.data[4 * i + 2] = d.data[4 * i + 2] * 0.25 + 60; } if (A.edit[i]) { const e = A.edit[i] === 1 ? [31, 111, 235] : [240, 200, 40]; for (let j = 0; j < 3; j++) d.data[4 * i + j] = e[j]; } }
      c.getContext('2d').putImageData(d, 0, 0); cx.setTransform(k, 0, 0, k, 0, 0); cx.imageSmoothingQuality = 'high'; cx.drawImage(c, 0, 0); fit = (x, y) => [x / s, y / s]; fit.r = 1 / s;
    }
    cx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  // ---------- pincéis ----------
  let st = null; const COL = { add: '#1f6feb', del: '#f1c40f', keep: '#3fb950', drop: '#e5342b' };
  cv.addEventListener('pointerdown', e => { if (!brush || !A || !fit) return; e.preventDefault(); try { cv.setPointerCapture(e.pointerId); } catch {} const L = brush === 'add' || brush === 'del' ? 'edit' : 'seed'; A[L] = A[L].slice(); st = { L, v: brush === 'add' || brush === 'keep' ? 1 : 2, x: e.offsetX, y: e.offsetY }; stamp(e.offsetX, e.offsetY); });
  cv.addEventListener('pointermove', e => { if (st) stamp(e.offsetX, e.offsetY); });
  const end = () => { if (!st) return; if (st.L === 'seed') A.mask = null; st = null; commit(); later(60); }; cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
  function stamp(x, y) {
    const r = +$('bs').value / 2; cx.strokeStyle = COL[brush]; cx.lineWidth = 2 * r; cx.lineCap = 'round'; cx.beginPath(); cx.moveTo(st.x, st.y); cx.lineTo(x + 0.01, y); cx.stroke();
    const [ax, ay] = fit(st.x, st.y), [bx, by] = fit(x, y), R = max(0.7, r * fit.r), n = max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / max(0.5, R / 2))), a = A[st.L];
    for (let i = 0; i <= n; i++) { const X = ax + (bx - ax) * i / n, Y = ay + (by - ay) * i / n; for (let v = max(0, floor(Y - R)); v <= min(A.h - 1, Y + R + 1); v++) for (let u = max(0, floor(X - R)); u <= min(A.w - 1, X + R + 1); u++) if (Math.hypot(u + 0.5 - X, v + 0.5 - Y) <= R) a[v * A.w + u] = st.v; }
    st.x = x; st.y = y;
  }
  // ---------- controlos ----------
  const NOTE = { tracos: 'Desenha os contornos e pinta de preto o cabelo e as zonas escuras.', cheia: 'Só a forma da pessoa, toda a preto. É a mais resistente.', desenho: 'Para uma imagem que já é um desenho a preto e branco.' };
  function setStyle(s, user = true) { style = s; for (const b of document.querySelectorAll('[data-s]')) b.setAttribute('aria-pressed', b.dataset.s === s); for (const e of document.querySelectorAll('[data-for]')) e.hidden = e.dataset.for !== s; $('stnote').textContent = NOTE[s]; if (s === 'desenho' && (brush === 'keep' || brush === 'drop')) brush = null; labels(); if (user) { commit(); later(0); } }
  const H = { add: 'Pinta por cima para acrescentar traços.', del: 'Pinta por cima do que queres tirar.', keep: 'Pinta zonas da pessoa que ficaram de fora.', drop: 'Pinta zonas do fundo que ficaram dentro.' };
  function labels() {
    for (const i of ['detail', 'dark', 'thr']) $(i + '_o').textContent = $(i).value; const seg = style !== 'desenho' && (style === 'cheia' || $('bg').checked);
    for (const b of document.querySelectorAll('[data-view]')) b.setAttribute('aria-pressed', b.dataset.view === view); for (const b of document.querySelectorAll('[data-b]')) { b.setAttribute('aria-pressed', b.dataset.b === brush); if (b.dataset.b === 'keep' || b.dataset.b === 'drop') b.hidden = !seg; }
    $('undo').disabled = pos < 1 && !live; $('redo').disabled = live || pos >= hist.length - 1; cv.classList.toggle('brush', !!brush); $('thint').textContent = brush ? H[brush] : view === 'foto' && seg ? 'A vermelho está o fundo que vai ser retirado.' : 'Escolhe um pincel para retocar.';
  }
  document.querySelectorAll('[data-s]').forEach(b => b.onclick = () => setStyle(b.dataset.s));
  document.querySelectorAll('[data-view]').forEach(b => b.onclick = () => { view = b.dataset.view; labels(); paint(); });
  document.querySelectorAll('[data-b]').forEach(b => b.onclick = () => { brush = brush === b.dataset.b ? null : b.dataset.b; if (brush === 'keep' || brush === 'drop') view = 'foto'; labels(); paint(); });
  $('undo').onclick = () => go(-1); $('redo').onclick = () => go(1);
  addEventListener('keydown', e => { if (!(e.metaKey || e.ctrlKey) || e.altKey) return; const k = e.key.toLowerCase(); if (k === 'z') { e.preventDefault(); go(e.shiftKey ? 1 : -1); } else if (k === 'y') { e.preventDefault(); go(1); } });
  for (const i of ['detail', 'dark', 'thr']) { $(i).oninput = () => { live = true; labels(); later(); }; $(i).onchange = () => { commit(); later(0); }; }
  for (const i of ['bg', 'cont', 'base']) $(i).onchange = () => { commit(); labels(); later(0); };
  $('showb').onchange = paint; for (const i of ['w', 'h', 't', 'lw']) { $(i).oninput = () => { if (i === 'h' || i === 'w') touchedH = true; live = true; labels(); later(450); }; $(i).onchange = e => { const x = e.target; x.value = num(i, +x.min, +x.max); commit(); later(0); }; }
  $('fit').onclick = () => { if (A && A.ink) { fitH(A.ink); commit(); later(0); } };
  document.querySelectorAll('.file-in').forEach(f => f.onchange = () => { if (f.files[0]) load(f.files[0]); f.value = ''; });
  addEventListener('dragover', e => { e.preventDefault(); $('cvw').classList.add('over'); }); addEventListener('dragleave', e => { if (!e.relatedTarget) $('cvw').classList.remove('over'); }); addEventListener('drop', e => { e.preventDefault(); $('cvw').classList.remove('over'); const f = e.dataTransfer.files[0]; if (f) load(f); });
  addEventListener('paste', e => { const f = [...(e.clipboardData?.files || [])][0]; if (f) load(f); }); addEventListener('resize', () => paint()); $('f').onsubmit = e => e.preventDefault();
  function say(t, err) { $('msg').textContent = t; $('msg').className = err ? 'err' : ''; if (err) $('warn').textContent = t; }
  function save(data, fn, type) { const a = document.createElement('a'), u = URL.createObjectURL(new Blob([data], { type })); a.href = u; a.download = fn; a.click(); setTimeout(() => URL.revokeObjectURL(u), 60000); say(`Guardado: ${fn}`); }
  function thumb() { const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d'), s = 480 / max(pl.W, pl.H); x.fillStyle = '#fff'; x.fillRect(0, 0, 512, 512); x.setTransform(s, 0, 0, -s, 256 - s * pl.W / 2, 256 + s * pl.H / 2); x.beginPath(); for (const r of B.rings) { r.forEach((q, i) => i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1])); x.closePath(); } x.fillStyle = '#161616'; x.fill('evenodd'); return Uint8Array.from(atob(c.toDataURL('image/png').split(',')[1]), q => q.charCodeAt(0)); }
  const make3MF = () => Motor.write3MF(B.mesh, { title: name, thumb: thumb() }), fname = () => `${name}_${round(B.check.w)}x${round(B.check.h)}x${$('t').value}`;
  $('go').onclick = async () => { $('go').disabled = true; say('A preparar o ficheiro…'); try { save(await make3MF(), fname() + '.3mf', 'model/3mf'); } catch (e) { say('Não consegui criar o ficheiro: ' + e.message, 1); } $('go').disabled = false; };
  $('gostl').onclick = () => save(Motor.stl(B.mesh), fname() + '.stl', 'model/stl');
  setStyle('tracos', false);
  window.App = { load, make3MF, stl: () => Motor.stl(B.mesh), state: () => ({ A, pl, B, style }), update };
})();
