/* Mapa de tinta -> peça única imprimível -> malha fechada -> 3MF/STL. Medidas em mm. */
(function () {
  const { max, min, abs, sqrt, round, floor, ceil, hypot } = Math, MINW = 0.8, GAP = 0.3, BED = 256;
  const tick = () => new Promise(r => setTimeout(r));
  // distância exata (Felzenszwalb) ao píxel marcado mais próximo; idx = esse píxel
  function edt(m, w, h, wantIdx) {
    const INF = 1e12, n = w * h, N = max(w, h), f = new Float64Array(N), v = new Int32Array(N), z = new Float64Array(N + 1), g = new Float64Array(n), gi = wantIdx ? new Int32Array(n) : null, d = new Float32Array(n), idx = wantIdx ? new Int32Array(n) : null;
    for (let x = 0; x < w; x++) { let last = -1; for (let y = 0; y < h; y++) { const p = y * w + x; if (m[p]) last = y; g[p] = last < 0 ? INF : y - last; if (gi) gi[p] = last; } last = -1; for (let y = h - 1; y >= 0; y--) { const p = y * w + x; if (m[p]) last = y; if (last >= 0 && last - y < g[p]) { g[p] = last - y; if (gi) gi[p] = last; } } }
    for (let y = 0; y < h; y++) {
      const o = y * w; let k = -1;
      for (let x = 0; x < w; x++) { if (g[o + x] >= INF) continue; f[x] = g[o + x] * g[o + x]; let s = -INF; while (k >= 0) { const q = v[k]; s = (f[x] + x * x - f[q] - q * q) / (2 * (x - q)); if (s <= z[k]) { k--; s = -INF; } else break; } v[++k] = x; z[k] = k ? s : -INF; z[k + 1] = INF; }
      if (k < 0) { for (let x = 0; x < w; x++) d[o + x] = 1e9; continue; }
      for (let x = 0, j = 0; x < w; x++) { while (z[j + 1] < x) j++; const q = v[j]; d[o + x] = sqrt((x - q) ** 2 + f[q]); if (idx) idx[o + x] = gi[o + q] * w + q; }
    }
    return { d, idx };
  }
  const not = m => Uint8Array.from(m, v => v ? 0 : 1);
  function dilate(m, w, h, r) { const d = edt(m, w, h).d; return Uint8Array.from(d, v => v <= r ? 1 : 0); }
  function erode(m, w, h, r) { const d = edt(not(m), w, h).d; return Uint8Array.from(d, v => v > r ? 1 : 0); }
  const open = (m, w, h, r) => { const o = dilate(erode(m, w, h, r), w, h, r); for (let i = 0; i < o.length; i++) o[i] &= m[i]; return o; };
  function thin(m, w, h, maxIt) { // Zhang-Suen, só as passagens precisas para traços finos
    m = Uint8Array.from(m); let L = []; for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) if (m[y * w + x]) L.push(y * w + x);
    for (let ch = true, it = 0; ch && it < maxIt; it++) { ch = false; for (let s = 0; s < 2; s++) { const del = []; for (const p of L) { if (!m[p]) continue; const a = m[p - w], b = m[p - w + 1], c = m[p + 1], d = m[p + w + 1], e = m[p + w], f = m[p + w - 1], g = m[p - 1], i = m[p - w - 1], B = a + b + c + d + e + f + g + i; if (B < 2 || B > 6) continue; const A = (!a && b) + (!b && c) + (!c && d) + (!d && e) + (!e && f) + (!f && g) + (!g && i) + (!i && a); if (A !== 1) continue; if (s ? (a && c && g) || (a && e && g) : (a && c && e) || (c && e && g)) continue; del.push(p); } for (const p of del) m[p] = 0; if (del.length) ch = true; } L = L.filter(p => m[p]); }
    return m;
  }
  // tudo o que for mais fino do que `mm` passa a ter essa largura
  function thicken(m, w, h, r) {
    const inner = edt(not(m), w, h).d, sk = thin(m, w, h, ceil(r) + 3), c = new Uint8Array(m.length); for (let i = 0; i < c.length; i++) c[i] = sk[i] && inner[i] < r + 0.5 ? 1 : 0;
    const d = dilate(c, w, h, r); for (let i = 0; i < d.length; i++) d[i] |= m[i];
    return d;
  }
  function capsule(m, w, h, ax, ay, bx, by, r) { const x0 = max(1, floor(min(ax, bx) - r)), x1 = min(w - 2, ceil(max(ax, bx) + r)), y0 = max(1, floor(min(ay, by) - r)), y1 = min(h - 2, ceil(max(ay, by) + r)), vx = bx - ax, vy = by - ay, q = vx * vx + vy * vy || 1; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const t = max(0, min(1, ((x - ax) * vx + (y - ay) * vy) / q)); if (hypot(x - ax - t * vx, y - ay - t * vy) <= r) m[y * w + x] = 1; } }
  // liga ilhas pelo caminho mais curto; as pequenas e longe são retiradas
  function connect(m, w, h, p, bw, smallMM2, farMM) {
    const { l, n, area } = Imagem.labels(m, w, h), bridges = []; if (n < 2) return { m, bridges, dropped: 0 };
    const { d, idx } = edt(m, w, h, true), E = new Map();
    const test = (a, b) => { const A = l[idx[a]], B = l[idx[b]]; if (A === B) return; const k = A < B ? A * (n + 1) + B : B * (n + 1) + A, i = idx[a], j = idx[b], c = hypot(i % w - j % w, floor(i / w) - floor(j / w)), e = E.get(k); if (!e || c < e.c) E.set(k, { c, i, j, A, B }); };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const q = y * w + x; if (x + 1 < w) test(q, q + 1); if (y + 1 < h) test(q, q + w); }
    const up = Int32Array.from({ length: n + 1 }, (_, i) => i), root = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
    let T = []; for (const e of [...E.values()].sort((a, b) => a.c - b.c)) { const a = root(e.A), b = root(e.B); if (a !== b) { up[a] = b; T.push(e); } }
    const big = area.indexOf(max(...area)), gone = new Uint8Array(n + 1); let dropped = 0;
    for (let ch = true; ch;) { ch = false; const deg = new Int32Array(n + 1); T.forEach(e => { deg[e.A]++; deg[e.B]++; }); T = T.filter(e => { const leaf = deg[e.A] === 1 && e.A !== big ? e.A : deg[e.B] === 1 && e.B !== big ? e.B : 0; if (leaf && e.c * p > farMM && area[leaf] * p * p < smallMM2) { gone[leaf] = 1; deg[e.A]--; deg[e.B]--; dropped++; ch = true; return false; } return true; }); }
    for (let i = 0; i < m.length; i++) if (gone[l[i]]) m[i] = 0;
    for (const e of T) { const s = { ax: e.i % w, ay: floor(e.i / w), bx: e.j % w, by: floor(e.j / w), mm: e.c * p }; bridges.push(s); capsule(m, w, h, s.ax, s.ay, s.bx, s.by, bw / 2 / p); }
    return { m, bridges, dropped };
  }
  function fillHoles(m, w, h, a) { const v = not(m), L = Imagem.labels(v, w, h); for (let i = 0; i < m.length; i++) if (v[i] && L.area[L.l[i]] < a) m[i] = 1; }
  /* ink: Float32 (0..1) w0*h0. o: {W,H,minw,base,baseH} */
  async function plan(ink, w0, h0, o) {
    let x0 = w0, x1 = -1, y0 = h0, y1 = -1; for (let y = 0; y < h0; y++) for (let x = 0; x < w0; x++) if (ink[y * w0 + x] > 0.5) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0) return null; x1++; y1++;
    const minw = max(MINW, o.minw), W = o.W, H = o.H, p = max(0.12, sqrt(W * H / 1.5e6)), M = 4, w = round(W / p) + 2 * M, h = round(H / p) + 2 * M;
    // o engrossar acrescenta até minw/2 por lado: reserva essa margem
    const mg = minw / 2, ub = o.base ? H - o.baseH * 0.5 : H - mg, s = min((W - 2 * mg) / (x1 - x0), (ub - mg) / (y1 - y0)), ox = (W - s * (x1 - x0)) / 2, oy = ub - s * (y1 - y0);
    let m = new Uint8Array(w * h); const src = s / p > 1.3 ? Imagem.blur(ink, w0, h0, 0.7) : ink;
    const at = (x, y) => x < 0 || y < 0 || x >= w0 || y >= h0 ? 0 : src[y * w0 + x];
    for (let y = M; y < h - M; y++) for (let x = M; x < w - M; x++) { const u = ((x - M + 0.5) * p - ox) / s + x0 - 0.5, v = ((y - M + 0.5) * p - oy) / s + y0 - 0.5, i = floor(u), j = floor(v), a = u - i, b = v - j; if ((at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b > 0.5) m[y * w + x] = 1; }
    await tick();
    m = thicken(m, w, h, minw / 2 / p); await tick();
    if (o.base) { const r = o.baseH / 2 / p, y = h - M - r - 0.5; capsule(m, w, h, M + r - 0.5, y, w - M - r - 0.5, y, r); }
    const c = connect(m, w, h, p, max(1, minw), 6, o.far ?? 8); m = c.m; await tick();
    // fendas mais finas do que o bico fecham sozinhas; assim o resultado é previsível
    const cl = erode(dilate(m, w, h, GAP / 2 / p), w, h, GAP / 2 / p); for (let i = 0; i < m.length; i++) m[i] |= cl[i]; fillHoles(m, w, h, 0.3 / p / p);
    // arredonda pontas com menos de 0,8 mm; se alguma ligação ceder, volta a ligar
    m = open(m, w, h, (MINW / 2 + 0.02) / p); if (Imagem.labels(m, w, h).n > 1) { const e = connect(m, w, h, p, max(1, minw), 1, 0.5); m = e.m; c.bridges.push(...e.bridges); }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (x < M || y < M || x >= w - M || y >= h - M) m[y * w + x] = 0;
    return { m, w, h, p, M, W, H, minw, bridges: c.bridges, dropped: c.dropped, map: { s, ox, oy, x0, y0 } };
  }
  // ---------- contornos (marching squares) ----------
  function rdp(P, eps) { const n = P.length; if (n < 8) return P; const keep = new Uint8Array(n); const cut = (a, b) => { const st = [[a, b]]; while (st.length) { const [i, j] = st.pop(), A = P[i], B = P[j % n], vx = B[0] - A[0], vy = B[1] - A[1], q = hypot(vx, vy); let md = eps, mi = -1; for (let k = i + 1; k < j; k++) { const d = q > 1e-9 ? abs((P[k][0] - A[0]) * vy - (P[k][1] - A[1]) * vx) / q : hypot(P[k][0] - A[0], P[k][1] - A[1]); if (d > md) { md = d; mi = k; } } if (mi > 0) { keep[mi] = 1; st.push([i, mi], [mi, j]); } } }; const h = n >> 1; keep[0] = keep[h] = 1; cut(0, h); cut(h, n); return P.filter((_, i) => keep[i]); }
  function outline(pl, eps) {
    const { w, h, p, M } = pl, F = Imagem.blur(pl.m, w, h, 1.3), th = 0.5, nx = new Map(), pt = new Map(), H = h - M;
    const key = (x, y, v) => (y * w + x) * 2 + v, V = (x, y, v) => { const k = key(x, y, v); if (!pt.has(k)) { const a = F[y * w + x], b = v ? F[(y + 1) * w + x] : F[y * w + x + 1], t = max(0.02, min(0.98, (th - a) / (b - a))); pt.set(k, [(x + (v ? 0 : t) - M + 0.5) * p, (H - (y + (v ? t : 0)) - 0.5) * p]); } return k; };
    const seg = (a, b) => nx.set(b, a);
    for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) {
      const a = F[y * w + x] > th, b = F[y * w + x + 1] > th, c = F[(y + 1) * w + x + 1] > th, d = F[(y + 1) * w + x] > th, s = a | b << 1 | c << 2 | d << 3; if (!s || s === 15) continue;
      const T = () => V(x, y, 0), R = () => V(x + 1, y, 1), B = () => V(x, y + 1, 0), L = () => V(x, y, 1);
      switch (s) { // interior sempre à esquerda (com Y para cima)
        case 1: seg(T(), L()); break; case 2: seg(R(), T()); break; case 3: seg(R(), L()); break; case 4: seg(B(), R()); break; case 6: seg(B(), T()); break; case 7: seg(B(), L()); break;
        case 8: seg(L(), B()); break; case 9: seg(T(), B()); break; case 11: seg(R(), B()); break; case 12: seg(L(), R()); break; case 13: seg(T(), R()); break; case 14: seg(L(), T()); break;
        case 5: seg(T(), R()); seg(B(), L()); break; case 10: seg(R(), B()); seg(L(), T()); break;
      }
    }
    const out = []; while (nx.size) { const s = nx.keys().next().value; let k = s; const P = []; while (nx.has(k)) { P.push(pt.get(k)); const q = nx.get(k); nx.delete(k); k = q; } if (P.length > 2) { const q = rdp(P, eps); if (q.length > 2) out.push(q); } }
    return out;
  }
  const area = P => { let a = 0; for (let i = 0, j = P.length - 1; i < P.length; j = i++) a += P[j][0] * P[i][1] - P[i][0] * P[j][1]; return a / 2; };
  function mesh(rings, T, W, H) {
    const v = [], t = []; let n = 0, extra = 0;
    for (const r of rings) for (const q of r) { v.push(q[0] - W / 2, q[1] - H / 2, 0, q[0] - W / 2, q[1] - H / 2, T); q.id = n++; }
    const g = libtess.gluEnum, G = new libtess.GluTesselator(); let cur = [];
    G.gluTessCallback(g.GLU_TESS_VERTEX_DATA, d => cur.push(d)); G.gluTessCallback(g.GLU_TESS_BEGIN, () => {}); G.gluTessCallback(g.GLU_TESS_EDGE_FLAG, () => {}); G.gluTessCallback(g.GLU_TESS_ERROR, e => { throw Error('triangulação ' + e); });
    G.gluTessCallback(g.GLU_TESS_COMBINE, c => { extra++; v.push(c[0] - W / 2, c[1] - H / 2, 0, c[0] - W / 2, c[1] - H / 2, T); return n++; });
    G.gluTessProperty(g.GLU_TESS_WINDING_RULE, libtess.windingRule.GLU_TESS_WINDING_ODD); G.gluTessNormal(0, 0, 1);
    G.gluTessBeginPolygon(); for (const r of rings) { G.gluTessBeginContour(); for (const q of r) G.gluTessVertex([q[0], q[1], 0], q.id); G.gluTessEndContour(); } G.gluTessEndPolygon();
    for (let i = 0; i < cur.length; i += 3) { const [a, b, c] = [cur[i], cur[i + 1], cur[i + 2]]; t.push(2 * a + 1, 2 * b + 1, 2 * c + 1, 2 * a, 2 * c, 2 * b); }
    for (const r of rings) for (let i = 0; i < r.length; i++) { const a = r[i].id, b = r[(i + 1) % r.length].id; t.push(2 * a, 2 * b, 2 * b + 1, 2 * a, 2 * b + 1, 2 * a + 1); }
    return { v, t, extra };
  }
  // ---------- verificação (as mesmas regras do /verificar-impressao-3d que se aplicam a uma peça plana) ----------
  function check(pl, rings, me, T) {
    const { m, w, h, p } = pl, E = new Map(), nv = me.v.length / 3; let open_ = 0, vol = 0; const up = Int32Array.from({ length: nv }, (_, i) => i), root = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
    for (let i = 0; i < me.t.length; i += 3) { const q = [me.t[i], me.t[i + 1], me.t[i + 2]], c = q.map(j => [me.v[3 * j], me.v[3 * j + 1], me.v[3 * j + 2]]); for (let k = 0; k < 3; k++) { const a = q[k], b = q[(k + 1) % 3], key = a * nv + b; E.set(key, (E.get(key) || 0) + 1); up[root(a)] = root(b); } vol += (c[0][0] * (c[1][1] * c[2][2] - c[1][2] * c[2][1]) - c[0][1] * (c[1][0] * c[2][2] - c[1][2] * c[2][0]) + c[0][2] * (c[1][0] * c[2][1] - c[1][1] * c[2][0])) / 6; }
    for (const [k, c] of E) { const a = floor(k / nv), b = k % nv; if (c !== 1 || E.get(b * nv + a) !== 1) open_++; }
    const S = new Set(); for (const i of new Set(me.t)) S.add(root(i));
    // paredes finas: abertura com 0,8 mm; tolera meio píxel e os cantos arredondados
    const op = dilate(open(m, w, h, max(1, MINW / 2 / p - 0.75)), w, h, 1.5), thinM = m.map((v, i) => v && !op[i] ? 1 : 0), L = Imagem.labels(thinM, w, h); let thinA = 0; for (let i = 1; i <= L.n; i++) if (L.area[i] * p * p > 0.08) thinA += L.area[i] * p * p;
    let bx = [1e9, -1e9, 1e9, -1e9]; for (const r of rings) for (const q of r) bx = [min(bx[0], q[0]), max(bx[1], q[0]), min(bx[2], q[1]), max(bx[3], q[1])];
    const A = rings.reduce((s, r) => s + area(r), 0);
    return { closed: open_ === 0 && me.extra === 0 && vol > 0, open: open_, bodies: S.size, thin: thinA, area: A, vol, grams: vol * 1.24 / 1000, tris: me.t.length / 3, w: bx[1] - bx[0], h: bx[3] - bx[2] };
  }
  // acerta a medida pedida ao décimo (correção até 1,5 %, invisível)
  function exact(R, W, H) { for (const [k, S] of [[0, W], [1, H]]) { let a = 1e9, b = -1e9; for (const r of R) for (const q of r) { a = min(a, q[k]); b = max(b, q[k]); } if (abs(b - a - S) < S * 0.015) for (const r of R) for (const q of r) q[k] = (q[k] - a) * S / (b - a); } return R; }
  function build(pl, T) { let r, me, c; for (const eps of [0.025, 0.01, 0]) { r = exact(outline(pl, eps), pl.W, pl.H); me = mesh(r, T, pl.W, pl.H); c = check(pl, r, me, T); if (c.closed) break; } return { rings: r, mesh: me, check: c }; }
  // ---------- ficheiros ----------
  function stl(me) { const n = me.t.length / 3, b = new DataView(new ArrayBuffer(84 + 50 * n)); b.setUint32(80, n, true); let o = 84; for (let i = 0; i < n; i++) { const c = [0, 1, 2].map(k => [0, 1, 2].map(a => me.v[3 * me.t[3 * i + k] + a])), u = [0, 1, 2].map(a => c[1][a] - c[0][a]), v = [0, 1, 2].map(a => c[2][a] - c[0][a]); let N = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const l = hypot(...N) || 1; for (const x of [...N.map(x => x / l), ...c.flat()]) { b.setFloat32(o, x, true); o += 4; } o += 2; } return new Uint8Array(b.buffer); }
  async function write3MF(me, { title, thumb, color }) {
    const f = x => +x.toFixed(4), v = [], t = [], md = (k, x) => `<metadata key="${k}" value="${x}"/>\n`, H1 = '<?xml version="1.0" encoding="UTF-8"?>\n'; title = title.replace(/[<>&"]/g, '');
    for (let i = 0; i < me.v.length; i += 3) v.push(`<vertex x="${f(me.v[i])}" y="${f(me.v[i + 1])}" z="${f(me.v[i + 2])}"/>`);
    for (let i = 0; i < me.t.length; i += 3) t.push(`<triangle v1="${me.t[i]}" v2="${me.t[i + 1]}" v3="${me.t[i + 2]}"/>`);
    const S = structuredClone(window.P2S_CONFIG); S.filament_colour = S.filament_multi_colour = [color || '#161616'];
    const z = new JSZip();
    z.file('[Content_Types].xml', H1 + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/><Default Extension="png" ContentType="image/png"/></Types>');
    z.file('_rels/.rels', H1 + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>' + (thumb ? '<Relationship Target="/Metadata/plate_1.png" Id="rel-2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/thumbnail"/>' : '') + '</Relationships>');
    z.file('3D/3dmodel.model', `${H1}<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:BambuStudio="http://schemas.bambulab.com/package/2021">\n<metadata name="Application">BambuStudio-${S.version}</metadata>\n<metadata name="BambuStudio:3mfVersion">1</metadata>\n<metadata name="Title">${title}</metadata>\n<resources>\n<object id="1" type="model"><mesh><vertices>\n${v.join('\n')}\n</vertices><triangles>\n${t.join('\n')}\n</triangles></mesh></object>\n<object id="2" name="${title}" type="model"><components><component objectid="1"/></components></object>\n</resources>\n<build>\n<item objectid="2" transform="1 0 0 0 1 0 0 0 1 ${BED / 2} ${BED / 2} 0" printable="1"/>\n</build>\n</model>\n`);
    z.file('Metadata/model_settings.config', `${H1}<config>\n<object id="2">\n${md('name', title)}${md('extruder', 1)}<part id="1" subtype="normal_part">\n${md('name', title)}${md('matrix', '1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1')}${md('extruder', 1)}</part>\n</object>\n<plate>\n${md('plater_id', 1)}${md('plater_name', 'Silhueta')}${md('locked', 'false')}${thumb ? md('thumbnail_file', 'Metadata/plate_1.png') : ''}<model_instance>\n${md('object_id', 2)}${md('instance_id', 0)}</model_instance>\n</plate>\n</config>\n`);
    z.file('Metadata/project_settings.config', JSON.stringify(S, null, 1)); if (thumb) z.file('Metadata/plate_1.png', thumb);
    return z.generateAsync({ type: 'uint8array', compression: 'DEFLATE', compressionOptions: { level: 6 } });
  }
  window.Motor = { MINW, edt, plan, build, stl, write3MF, tick };
})();
