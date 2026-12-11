const H = require('../src/hydro.js'); const { NC, DX, X0 } = H;
const P = Object.assign({ Ke: 0.001, kb: 5, dmin: 0.003, uc: 0.12, cth: 3.43, thc: 0.05, ws: 0.02, dfull: 0.012, kinf: 5e-4, hmix: 0.04, kmix: 0, disp: 1, dur: 450, slope: 0.04, bermh: 0.95, tide: 300, tsrc: 1, tides: 3, diag: 0, seed: 1, offs: 80, pre: 60, bar: 0 }, JSON.parse(process.argv[2] || '{}'));
H.setOff(P.offs); H.setBar(P.bar); H.setBeach(P.slope, P.bermh); H.setTide(P.tide); const TIDE = P.tide; P.dur = P.tide * P.tides + 5;
function run(p) {
  const h = H.initBed(), h0 = Float32Array.from(h), s = new Float32Array(NC), hy = H.makeHydro(P.seed), dt = 1 / 60; hy.kinf = P.kinf; hy.disp = P.disp; hy.tsrc = P.tsrc; hy.ff(P.pre, h, p);
  let hLow = null, qs = []; const et = []; let jg = 0; for (let j = 0; j < H.NH; j++) if (Math.abs(hy.xc[j] - (X0 - 58)) < Math.abs(hy.xc[jg] - (X0 - 58))) jg = j;
  const GX = [X0, X0 + 8], rec = GX.map(() => ({ s: [], u: [] }));
  for (let t = dt; t < P.dur; t += dt) {
    hy.step(t, h, p);
    const ns = new Float32Array(NC), dp = new Float32Array(NC);
    for (let c = 0; c < NC; c++) {
      const u = hy.u[c], d = hy.d[c];
      if (d > P.dmin) { let E = P.Ke * Math.pow(Math.max(0, P.cth * u * u - P.thc), 1.5) * (1 + P.kb * hy.bore[c]) * dt; E = Math.min(E * Math.min(1, d / P.dfull), 0.002); h[c] -= E; s[c] += E; }
      const tau = Math.max(0.3, Math.min(0.5 * d, P.hmix * (1 + P.kmix * hy.bore[c])) / P.ws);
      const dep = (d <= P.dmin || Math.abs(u) < P.uc) ? s[c] : s[c] * Math.min(1, dt / tau);
      dp[c] += dep; s[c] -= dep;
      const f = Math.min(1, Math.abs(u) * dt / DX), mv = s[c] * f, cn = Math.min(NC - 1, Math.max(0, c + (u > 0 ? 1 : -1)));
      ns[c] += s[c] - mv; ns[cn] += mv;
    }
    if (P.diag && t > TIDE && H.tideLevel(t) > 0.1) et.push(hy.zH[jg] + hy.dH[jg] - H.tideLevel(t));
    if (P.diag && t > TIDE) GX.forEach((x, i) => { const c = Math.floor(x / DX); rec[i].s.push(s[c]); rec[i].u.push(hy.u[c]); });
    s.set(ns);
    for (let c = 0; c < NC; c++) if (dp[c] > 0) for (let k = -3; k <= 3; k++) { const cc = Math.min(NC - 1, Math.max(0, c + k)); h[cc] += dp[c] / 7; }
    for (let c = 0; c < NC - 1; c++) { const dh = h[c + 1] - h[c], lim = 0.02; if (dh > lim) { const m = (dh - lim) * 0.25; h[c + 1] -= m; h[c] += m; } else if (dh < -lim) { const m = (-dh - lim) * 0.25; h[c + 1] += m; h[c] -= m; } }
    const k = Math.round(t / TIDE); if (Math.abs(t - k * TIDE) < dt / 2 && k >= 1) { if (hLow) { let acc = 0; for (let c = Math.floor(X0 / DX); c < NC; c++) acc += (h[c] - hLow[c]) * DX; qs.push(acc); } hLow = Float32Array.from(h); }
  }
  const prof = []; for (let x = 8; x <= 52; x += 2) { const c = Math.floor(x / DX); prof.push(Math.round((h[c] - h0[c]) * 100)); }
  let dg = '', dg0 = '';
  if (P.diag) {
    { const n = et.length, w = 750, c = new Float64Array(n + 1); for (let i = 0; i < n; i++) c[i + 1] = c[i] + et[i]; let m = 0, vl = 0, vs = 0; for (let i = 0; i < n; i++) m += et[i] / n; for (let i = 0; i < n; i++) { const lo = Math.max(0, i - w), hi = Math.min(n, i + w + 1), lp = (c[hi] - c[lo]) / (hi - lo); vl += (lp - m) * (lp - m) / n; vs += (et[i] - lp) * (et[i] - lp) / n; } dg0 = '平均汀線の58 m沖（水深' + (-hy.zH[jg]).toFixed(1) + ' m）満潮側の水位変動 m0s=' + vs.toFixed(4) + ' m0l=' + vl.toFixed(4) + ' m²'; }
    const ma = (a, w) => { const o = new Float64Array(a.length), c = new Float64Array(a.length + 1); for (let i = 0; i < a.length; i++) c[i + 1] = c[i] + a[i]; for (let i = 0; i < a.length; i++) { const lo = Math.max(0, i - w), hi = Math.min(a.length, i + w + 1); o[i] = (c[hi] - c[lo]) / (hi - lo); } return o; };
    dg = GX.map((x, i) => { const S = rec[i].s, U = rec[i].u, n = S.length, w1 = Math.round(p.T * 60), w2 = 3600;
      const s1 = ma(S, w1), s2 = ma(S, w2), u1 = ma(U, w1), u2 = ma(U, w2); let f = 0, fh = 0, fi = 0, fs = 0, um = 0, u3 = 0, up = 0, un = 0;
      for (let k = 0; k < n; k++) { f += S[k] * U[k]; fh += (S[k] - s1[k]) * (U[k] - u1[k]); fi += (s1[k] - s2[k]) * (u1[k] - u2[k]); fs += s2[k] * u2[k]; um += U[k]; u3 += U[k] * U[k] * U[k]; if (U[k] > up) up = U[k]; if (U[k] < un) un = U[k]; }
      const sc = TIDE / n; return 'x=' + x + ' 浮遊砂の輸送[m²/潮] 計' + (f * sc).toFixed(2) + ' = 波' + (fh * sc).toFixed(2) + ' + 長周期' + (fi * sc).toFixed(2) + ' + 平均流' + (fs * sc).toFixed(2) + ' + 残' + ((f - fh - fi - fs) * sc).toFixed(2) + ' ｜平均流速' + (um / n * 100).toFixed(0) + 'cm/s 最大 岸' + up.toFixed(1) + ' 沖' + (-un).toFixed(1) + ' m/s'; }).join('\n      ');
  }
  return { prof: prof.join(' '), g: hy.gauge, lw: hy.lw, qs, dg: dg0 + '\n      ' + dg };
}
const custom = process.argv[4] ? JSON.parse(process.argv[4]) : null;
const list = custom ? custom.map((_, i) => 'X' + i) : (process.argv[3] || 'A,B,C,D,E,F,G,H').split(',');
const cases = { A: ['H.5 T6 G0', { a: 0.5, T: 6, G: 0 }], B: ['H.5 T6 G1', { a: 0.5, T: 6, G: 1 }], C: ['H.5 T10 G0', { a: 0.5, T: 10, G: 0 }], D: ['H.5 T10 G1', { a: 0.5, T: 10, G: 1 }],
  E: ['H1 T5 G0', { a: 1.0, T: 5, G: 0 }], F: ['H1 T8 G1', { a: 1.0, T: 8, G: 1 }], G: ['H.3 T5 G0', { a: 0.3, T: 5, G: 0 }], H: ['H.6 T14 G.5', { a: 0.6, T: 14, G: 0.5 }] };
if (custom) custom.forEach((p, i) => { cases['X' + i] = ['H' + p.a + ' T' + p.T + ' G' + p.G + (p.M ? ' 不規則' : '') + (p.L ? ' 長' + p.L : ''), p]; });
for (const k of list) { const [n, p] = cases[k]; const r = run(p); console.log(n.padEnd(20), '遡上波' + r.g.n + '波 as' + (r.g.a * 100).toFixed(0) + 'cm Ts' + r.g.T.toFixed(1) + '秒 as/Ts=' + (r.g.S * 100).toFixed(1) + 'cm/s', 'LW=' + (r.lw * 100).toFixed(0) + 'cm', 'q岸向=' + r.qs.map((v) => v.toFixed(2)).join('/'), '|', r.prof); if (r.dg) console.log('      ' + r.dg); }
