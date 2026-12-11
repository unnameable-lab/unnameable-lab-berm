// 岸沖1次元のブシネスク型方程式（Madsen–Sørensen型の分散項、砕波・遡上域では非線形長波に切り替え）。
// 格子は岸側60 mが0.23 m、沖へ向かって1.2 mまで粗くし、沖へ約900 m・水深10 mまで取る。前浜勾配は1/25。その沖は観測から、干潮位の少し下の平らな段が汀線から約85 m沖まで続き、平均1/60で桟橋先端の水深6.2 mまで（沖のバーつき）、さらに1/100で10 mまで。
// 有限体積・HLL・静水圧再構成・乾湿、時間は2段ルンゲクッタ。セル境界の値は、沖の滑らかな所では5次の風上補間、
// 砕波帯・遡上域・格子幅の変わる所では勾配制限つきの2次（MUSCL）。ページ本体とnodeの検証で同じものを使う。
let SLOPE0 = 0.04, BERMH = 0.95;
let OFFS = 80, BARD = 27;
function setOff(v) { OFFS = v; }
// 沖の海底。汀線から沖58 mまでは研究室の観測（桟橋の水位計の砂面と港空研のレッド測量、2003〜2004年夏）から：
// 平均汀線から31 m沖で水深0.97 m、40 mで1.15 m、58 m（ch.17）で1.3 mの、干潮位より0.6〜0.7 m低いだけの平らな段（テラス）。
// その沖は港空研の長期観測の平均像（平均勾配およそ1/60、桟橋先端で水深6.2 m、沖のバー1本）につなぐ。BARD=0なら平らな斜面（旧版）
function setBar(d) { BARD = d; }
function offBed(x, zEdge) {
  if (!BARD) { let zz = zEdge + x / OFFS; if (zz < -6) zz = -6 + (x - (-6 - zEdge) * OFFS) / 100; return Math.max(-10, zz); }
  const base = (ss) => ss <= 363 ? zEdge + (-6.2 - zEdge) * (ss - X0) / (363 - X0) : Math.max(-10, -6.2 - (ss - 363) / 100);
  const outer = (ss) => base(ss) + 1.0 * Math.exp(-0.5 * (ss - 250) * (ss - 250) / 900) - 0.5 * Math.exp(-0.5 * (ss - 185) * (ss - 185) / 900);
  const K = [[X0, zEdge], [31, -0.97], [40, -1.15], [58, -1.3], [58 + BARD, -1.35], [150, outer(150)]];
  const lin = (ss) => { if (ss >= 150) return outer(ss); let i = 0; while (i < K.length - 2 && ss > K[i + 1][0]) i++; const f = Math.max(0, Math.min(1, (ss - K[i][0]) / (K[i + 1][0] - K[i][0]))); return K[i][1] + (K[i + 1][1] - K[i][1]) * f; };
  const s = X0 - x; if (s >= 170) return outer(s);
  let acc = 0; for (let k = -4; k <= 4; k++) acc += lin(Math.max(X0, s + k * 1.5)); return acc / 9;
}
function setBeach(s, bh) { SLOPE0 = s; if (bh) BERMH = bh; }
const G = 9.81, LEN = 60, NC = 512, DX = LEN / NC, X0 = 26, TL = 60, HDT = 1 / 120;
// 潮位（平均水位を0として）：論文の図-1・図-2から。大きな干潮から次の大きな干潮まで（約24時間）を1周期とし、その間に満潮が2回、浅い干潮が1回入る
// 大きな干潮 -0.58 m、満潮 +0.25 m前後、間の浅い干潮 -0.08 m
const TC1 = -0.25, TC2 = -0.25, TC4 = -0.08, TLO = TC1 + TC2 + TC4;
function tideLevel(t) { const th = 2 * Math.PI * t / TIDE; return TC1 * Math.cos(th) + TC2 * Math.cos(2 * th) + TC4 * Math.cos(4 * th); }
let THI = 0;
let TIDE = 300;
function setTide(v) { TIDE = v; }
for (let i = 0; i < 2000; i++) THI = Math.max(THI, tideLevel(i * TIDE / 2000));
const NH = 1024, DXH = 2 * DX, JS0 = NH - NC / 2, BMS = 1 / 15, DXMAX = 1.2, STRETCH = 1.03;
function initBed() { const h = new Float32Array(NC), xc = X0 + BERMH / SLOPE0; for (let c = 0; c < NC; c++) { const x = (c + 0.5) * DX; h[c] = x < xc ? (x - X0) * SLOPE0 : Math.max(BERMH - 0.22, BERMH - 0.025 * (x - xc)); } return h; }
function sunamuraC(p, beta) { const H0 = p.a, L0 = 1.56 * p.T * p.T; return (H0 / L0) * Math.pow(beta, 0.27) * Math.pow(0.00018 / L0, -0.67); }
function waveNumber(w, d) { let k = w / Math.sqrt(G * d); for (let i = 0; i < 30; i++) { const m = k * k * d * d, f = G * k * k * d * (1 + BMS * m) / (1 + (BMS + 1 / 3) * m); k *= Math.sqrt(w * w / f); } return k; }
const disp2 = (k, d) => { const m = k * k * d * d; return G * k * k * d * (1 + BMS * m) / (1 + (BMS + 1 / 3) * m); };
function groupSpeed(w, d) { const k = waveNumber(w, d), dk = 1e-3 * k; return (Math.sqrt(disp2(k + dk, d)) - Math.sqrt(disp2(k - dk, d))) / (2 * dk); }
// 造波境界の補正（長波の特性量で与えるため、短い波ほど小さく入る分を戻す。水深10 mでの実測）
let GT = [3, 4, 5, 6, 7, 8, 10, 12, 14, 20], GV = [1.71, 1.24, 1.086, 1.039, 1.021, 1.013, 1.007, 1.004, 1, 1];
function setGain(v) { GV = v; }
function gain(T) { let i = 0; while (i < GT.length - 2 && T > GT[i + 1]) i++; const f = Math.max(0, Math.min(1, (T - GT[i]) / (GT[i + 1] - GT[i]))); return GV[i] + (GV[i + 1] - GV[i]) * f; }
function makeHydro(seed) {
  const st = { u: new Float32Array(NC), d: new Float32Array(NC), bore: new Float32Array(NC), draw: new Float32Array(NC), beta: SLOPE0, t: 0, tw: 0, off: 0, started: false, kinf: 5e-4, disp: 1, bound: 1, hiord: 1, prefill: 1, tsrc: 1, tamp: 1,
    zt: TLO, rlp: TLO, lwv: 0, lw: 0, lastT: 0, dH: new Float32Array(NH), qH: new Float32Array(NH), zH: new Float32Array(NH), brk: new Uint8Array(NH),
    gauge: { crests: [], cur: [], win: false, peak: 0, peakT: 0, low: 0, rising: true, a: 0, T: 0, S: 0, n: 0 } };
  const z = st.zH, zEdge = (0.5 * DX - X0) * SLOPE0, dxj = new Float32Array(NH), xcj = new Float32Array(NH);
  for (let j = JS0; j < NH; j++) { dxj[j] = DXH; xcj[j] = (j - JS0 + 0.5) * DXH; }
  { let xe = 0, w = DXH; for (let j = JS0 - 1; j >= 0; j--) { w = Math.min(DXMAX, w * STRETCH); dxj[j] = w; xcj[j] = xe - 0.5 * w; xe -= w; } }
  for (let j = 0; j < JS0; j++) z[j] = offBed(xcj[j], zEdge);
  // 5次補間を使える所：格子幅が一様な区間
  const hiOK = new Uint8Array(NH);
  for (let j = 3; j < JS0 - 3; j++) { let ok = 1; for (let k = -2; k <= 2; k++) if (Math.abs(dxj[j + k] - dxj[j]) > 1e-5) ok = 0; hiOK[j] = ok; }
  st.hiOK = hiOK;
  const wLf = new Float32Array(NH), wRf = new Float32Array(NH), dLf = new Float32Array(NH), dRf = new Float32Array(NH), uLf = new Float32Array(NH), uRf = new Float32Array(NH);
  const up5 = (a, b, c, d, e) => (2 * a - 13 * b + 47 * c + 27 * d - 3 * e) / 60;
  st.xc = xcj; st.dx = dxj; st.xoff = xcj[0] - 0.5 * dxj[0];
  const F1 = new Float32Array(NH + 1), FL = new Float32Array(NH + 1), FR = new Float32Array(NH + 1);
  const sw = new Float32Array(NH), sd = new Float32Array(NH), su = new Float32Array(NH), uu = new Float32Array(NH), eta = new Float32Array(NH);
  const Rd = new Float32Array(NH), Rq = new Float32Array(NH), ta = new Float32Array(NH), tb = new Float32Array(NH), tc = new Float32Array(NH), tr = new Float32Array(NH), cp = new Float32Array(NH), dpp = new Float32Array(NH);
  const d1 = new Float32Array(NH), q1 = new Float32Array(NH);
  const ph = [1.3 + seed, 4.1 + seed * 0.7];
  // 入射波の成分。M=0：規則波＋波群（2成分）、M=1：規則波＋不規則波（JONSWAP型スペクトル、24成分）。Gで混ぜる割合を決め、全体のエネルギーは波高aの規則波と同じにする
  let ckey = '', clist = [];
  function comps(p) {
    const key = p.a + '|' + p.T + '|' + (p.G || 0) + '|' + (p.M || 0) + '|' + (p.L || 0);
    if (key === ckey) return clist;
    ckey = key; clist = [];
    const w1 = 2 * Math.PI / p.T, add = (A, w, phs) => clist.push({ A, w, ph: phs, g: gain(2 * Math.PI / w), k: 0, kd: -1 });
    if (!p.M) { const th = (p.G || 0) * Math.PI / 4; add(0.5 * p.a * Math.cos(th), w1, ph[0]); add(0.5 * p.a * Math.sin(th), w1 * (1 + p.T / TL), ph[1]); if (p.L) add(p.L, 2 * Math.PI / TL, 0.7); return clist; }
    const th = (p.G || 0) * Math.PI / 2; add(0.5 * p.a * Math.cos(th), w1, ph[0]);
    if (th > 0) {
      let sd = Math.floor(seed * 1000) + 12345; const rnd = () => { sd = (sd * 1664525 + 1013904223) % 4294967296; return sd / 4294967296; };
      const N = 24, fp = 1 / p.T, f0 = 0.65 * fp, f1 = Math.max(1.08 * fp, Math.min(2.0 * fp, 1 / 3.5)), df = (f1 - f0) / N, tmp = []; let sum = 0;
      for (let i = 0; i < N; i++) { const f = f0 + (i + 0.2 + 0.6 * rnd()) * df, sg = f < fp ? 0.07 : 0.09, S = Math.pow(f / fp, -5) * Math.exp(-1.25 * Math.pow(fp / f, 4)) * Math.pow(3.3, Math.exp(-((f - fp) * (f - fp)) / (2 * sg * sg * fp * fp))); tmp.push([f, S, 2 * Math.PI * rnd()]); sum += S; }
      const sc = 0.5 * p.a * Math.sin(th) / Math.sqrt(sum);
      for (const [f, S, phs] of tmp) add(sc * Math.sqrt(S), 2 * Math.PI * f, phs);
    }
    return clist;
  }
  function level(t) { return st.tamp * tideLevel(t); }
  const mm = (a, b) => { if (a * b <= 0) return 0; const c = 0.5 * (a + b), m = Math.min(2 * Math.abs(a), 2 * Math.abs(b), Math.abs(c)); return c > 0 ? m : -m; };
  function rates(t, d, q, p) {
    const lv = level(t + st.off);
    for (let j = 0; j < NH; j++) uu[j] = d[j] > 1e-3 ? q[j] / d[j] : 0;
    const brk = st.brk; brk.fill(0);
    for (let j = 0; j < NH; j++) eta[j] = d[j] > 1e-3 ? z[j] + d[j] - lv : 0;
    if (st.disp || st.hiord) for (let j = 1; j < NH - 1; j++) {
      const D = lv - z[j];
      if (D < 0.3 || d[j] < 0.15 || (d[j] - D) > 0.55 * D || Math.abs(eta[j + 1] - eta[j - 1]) > 0.7 * dxj[j]) { const a = Math.max(0, j - 8), b = Math.min(NH - 1, j + 8); for (let k = a; k <= b; k++) brk[k] = 1; }
    }
    for (let j = 0; j < NH; j++) {
      const w = z[j] + d[j];
      if (st.hiord && hiOK[j] && !brk[j]) {
        const w0 = z[j - 2] + d[j - 2], w1 = z[j - 1] + d[j - 1], w3 = z[j + 1] + d[j + 1], w4 = z[j + 2] + d[j + 2];
        wRf[j] = up5(w0, w1, w, w3, w4); wLf[j] = up5(w4, w3, w, w1, w0);
        dRf[j] = up5(d[j - 2], d[j - 1], d[j], d[j + 1], d[j + 2]); dLf[j] = up5(d[j + 2], d[j + 1], d[j], d[j - 1], d[j - 2]);
        uRf[j] = up5(uu[j - 2], uu[j - 1], uu[j], uu[j + 1], uu[j + 2]); uLf[j] = up5(uu[j + 2], uu[j + 1], uu[j], uu[j - 1], uu[j - 2]);
        continue;
      }
      let a = 0, b = 0, c = 0;
      if (!(j === 0 || j === NH - 1 || d[j] < 0.02 || d[j - 1] < 0.02 || d[j + 1] < 0.02)) {
        const gl = 2 * dxj[j] / (dxj[j - 1] + dxj[j]), gr = 2 * dxj[j] / (dxj[j + 1] + dxj[j]);
        a = mm((w - z[j - 1] - d[j - 1]) * gl, (z[j + 1] + d[j + 1] - w) * gr); b = mm((d[j] - d[j - 1]) * gl, (d[j + 1] - d[j]) * gr); c = mm((uu[j] - uu[j - 1]) * gl, (uu[j + 1] - uu[j]) * gr);
      }
      wRf[j] = w + 0.5 * a; wLf[j] = w - 0.5 * a; dRf[j] = d[j] + 0.5 * b; dLf[j] = d[j] - 0.5 * b; uRf[j] = uu[j] + 0.5 * c; uLf[j] = uu[j] - 0.5 * c;
    }
    for (let i = 0; i <= NH; i++) {
      let dL, uL, zL, dR, uR, zR;
      if (i === 0) {
        zR = z[0]; dR = d[0]; uR = uu[0]; zL = zR;
        const d0 = Math.max(0.5, lv - zR), cl = comps(p); let ei = 0, qi = 0;
        for (const c of cl) { if (c.A === 0) continue; if (Math.abs(c.kd - d0) > 2e-3) { c.k = waveNumber(c.w, d0); c.kd = d0; } const e = c.A * c.g * Math.sin(c.w * t + c.ph); ei += e; qi += e * c.w / c.k; }
        // 波群に拘束された長周期波（Longuet-Higgins・Stewart）を境界で与える（2成分の波群のときだけ）
        let eb = 0, ub = 0;
        if (st.bound && !p.M && cl[1].A > 0) {
          const w1 = cl[0].w, w2 = cl[1].w, cgv = groupSpeed(w1, d0), nn = cgv * waveNumber(w1, d0) / w1, A1 = cl[0].A, A2 = cl[1].A;
          eb = -G * A1 * A2 * Math.cos((w2 - w1) * t + ph[1] - ph[0]) * (2 * nn - 0.5) / Math.max(1, G * d0 - cgv * cgv); ub = eb * cgv / d0;
        }
        ei += eb; const ui = qi / d0 + ub;
        const Rp = ui + 2 * Math.sqrt(G * Math.max(0.1, d0 + ei)), Rm = uR - 2 * Math.sqrt(G * dR), cg = Math.max(0.5, (Rp - Rm) / 4);
        uL = (Rp + Rm) / 2; dL = cg * cg / G;
      } else if (i === NH) {
        zL = z[NH - 1]; dL = d[NH - 1]; uL = uu[NH - 1]; zR = zL; dR = dL; uR = -uL;
      } else {
        dL = dRf[i - 1]; zL = wRf[i - 1] - dL; uL = uRf[i - 1];
        dR = dLf[i]; zR = wLf[i] - dR; uR = uLf[i];
      }
      const zm = Math.max(zL, zR), a = Math.max(0, dL + zL - zm), b = Math.max(0, dR + zR - zm);
      let f1 = 0, f2 = 0;
      if (a > 1e-6 || b > 1e-6) {
        const cL = Math.sqrt(G * a), cR = Math.sqrt(G * b), sL = Math.min(uL - cL, uR - cR), sR = Math.max(uL + cL, uR + cR);
        const a1 = a * uL, a2 = a * uL * uL + 0.5 * G * a * a, b1 = b * uR, b2 = b * uR * uR + 0.5 * G * b * b;
        if (sL >= 0) { f1 = a1; f2 = a2; } else if (sR <= 0) { f1 = b1; f2 = b2; }
        else { const k = 1 / (sR - sL); f1 = (sR * a1 - sL * b1 + sL * sR * (b - a)) * k; f2 = (sR * a2 - sL * b2 + sL * sR * (b1 - a1)) * k; }
      }
      F1[i] = f1; FL[i] = f2 + 0.5 * G * (dL * dL - a * a); FR[i] = f2 + 0.5 * G * (dR * dR - b * b);
    }
    for (let j = 0; j < NH; j++) {
      const zl = wLf[j] - dLf[j], zr = wRf[j] - dRf[j];
      Rd[j] = -(F1[j + 1] - F1[j]) / dxj[j];
      Rq[j] = -(FL[j + 1] - FR[j]) / dxj[j] - G * 0.5 * (dLf[j] + dRf[j]) * (zr - zl) / dxj[j];
    }
    if (!st.disp) return;
    for (let j = 0; j < NH; j++) {
      const D = Math.max(0, lv - z[j]);
      if (j < 2 || j > NH - 3 || brk[j]) { ta[j] = 0; tb[j] = 1; tc[j] = 0; tr[j] = Rq[j]; continue; }
      const dx = 0.25 * (dxj[j - 1] + 2 * dxj[j] + dxj[j + 1]), Dx = -(z[j + 1] - z[j - 1]) / (2 * dx), al = (BMS + 1 / 3) * D * D / (dx * dx), be = D * Dx / (6 * dx);
      ta[j] = -al + be; tb[j] = 1 + 2 * al; tc[j] = -al - be;
      const exxx = (eta[j + 2] - 2 * eta[j + 1] + 2 * eta[j - 1] - eta[j - 2]) / (2 * dx * dx * dx), exx = (eta[j + 1] - 2 * eta[j] + eta[j - 1]) / (dx * dx);
      tr[j] = Rq[j] + BMS * G * D * D * D * exxx + 2 * BMS * G * D * D * Dx * exx;
    }
    cp[0] = tc[0] / tb[0]; dpp[0] = tr[0] / tb[0];
    for (let j = 1; j < NH; j++) { const m = tb[j] - ta[j] * cp[j - 1]; cp[j] = tc[j] / m; dpp[j] = (tr[j] - ta[j] * dpp[j - 1]) / m; }
    Rq[NH - 1] = dpp[NH - 1];
    for (let j = NH - 2; j >= 0; j--) Rq[j] = dpp[j] - cp[j] * Rq[j + 1];
  }
  function sub(t, p, dt) {
    const d = st.dH, q = st.qH;
    rates(t, d, q, p);
    for (let j = 0; j < NH; j++) { d1[j] = Math.max(0, d[j] + dt * Rd[j]); q1[j] = d1[j] < 1e-4 ? 0 : q[j] + dt * Rq[j]; }
    rates(t + dt, d1, q1, p);
    for (let j = 0; j < NH; j++) {
      let dn = 0.5 * d[j] + 0.5 * (d1[j] + dt * Rd[j]), qn = 0.5 * q[j] + 0.5 * (q1[j] + dt * Rq[j]);
      if (dn < 1e-4) { dn = Math.max(dn, 0); qn = 0; }
      else { let u = qn / dn; u = u / (1 + dt * 0.01 * Math.abs(u) / dn); u = Math.max(-8, Math.min(8, u)); qn = u * dn; }
      if (st.kinf > 0 && dn > 0 && z[j] > st.zt + 0.02) { const dk = Math.max(0, dn - st.kinf * dt); qn *= dk / dn; dn = dk; }
      d[j] = dn; q[j] = qn;
    }
    // 潮は沖から波として入れず、静水面より低い所の水位を一様に上げ下げする（潮の流れを作らない）
    if (st.tsrc) { const l0 = level(t + st.off), dl = level(t + dt + st.off) - l0; if (dl !== 0) for (let j = 0; j < NH; j++) if (d[j] > 0.01 && z[j] < l0) d[j] = Math.max(0, d[j] + dl); }
  }
  // 沖の水深3 m以深を、線形理論の進行波（浅水変形つき）であらかじめ満たす。沖から波が届くのを待たずに済む
  function fill(p) {
    const lv = level(st.t), cl = comps(p), d0 = Math.max(0.5, lv - z[0]), cg0 = cl.map((c) => groupSpeed(c.w, d0)), phi = cl.map(() => 0);
    let xp = st.xoff;
    for (let j = 0; j < JS0; j++) {
      const D = lv - z[j]; if (D < 2.5) break;
      const tp = Math.min(1, (D - 2.5) / 1.5), sm = tp * tp * (3 - 2 * tp); let e = 0, q = 0;
      for (let i = 0; i < cl.length; i++) { const c = cl[i], k = waveNumber(c.w, D); phi[i] += k * (xcj[j] - xp); if (c.A === 0) continue; const ei = c.A * Math.sqrt(cg0[i] / groupSpeed(c.w, D)) * sm * Math.sin(c.w * st.tw + c.ph - phi[i]); e += ei; q += ei * c.w / k; }
      xp = xcj[j]; st.dH[j] = D + e; st.qH[j] = q;
    }
  }
  st.refill = function (p) { if (st.started) fill(p); };
  st.step = function (t, zs, p) {
    for (let j = JS0; j < NH; j++) { const c = (j - JS0) * 2; z[j] = 0.5 * (zs[c] + zs[c + 1]); }
    if (!st.started) { st.t = Math.max(0, t - HDT); st.tw = 0; for (let j = 0; j < NH; j++) { st.dH[j] = Math.max(0, level(st.t) - z[j]); st.qH[j] = 0; } st.started = true; }
    let n = 0; while (st.t < t && n < 12) { st.off = st.t - st.tw; sub(st.tw, p, HDT); st.t += HDT; st.tw += HDT; n++; }
    if (st.t < t) st.t = t;
    st.post(zs);
  };
  // 潮を止めたまま波だけ先へ進める（沖から波が届くまでの早送り）
  st.ff = function (sec, zs, p) {
    for (let j = JS0; j < NH; j++) { const c = (j - JS0) * 2; z[j] = 0.5 * (zs[c] + zs[c + 1]); }
    if (!st.started) { st.tw = 0; for (let j = 0; j < NH; j++) { st.dH[j] = Math.max(0, level(st.t) - z[j]); st.qH[j] = 0; } st.started = true; if (st.prefill) fill(p); }
    const n = Math.round(sec / HDT); st.off = st.t - st.tw;
    for (let i = 0; i < n; i++) { sub(st.tw, p, HDT); st.tw += HDT; st.off = st.t - st.tw; }
    st.post(zs);
  };
  st.post = function (zs) {
    const d = st.d, lv = level(st.t);
    for (let c = 0; c < NC; c++) {
      const j = JS0 + (c >> 1), dc = st.dH[j], d4 = dc * dc * dc * dc;
      d[c] = dc;
      st.u[c] = dc > 2e-3 ? Math.max(-4, Math.min(4, 1.41421 * dc * st.qH[j] / Math.sqrt(d4 + Math.max(d4, 1.6e-7)))) : 0;
      const dl = st.dH[Math.max(j - 1, 0)], dr = st.dH[Math.min(j + 1, NH - 1)];
      st.bore[c] = dc > 0.03 && Math.abs(dl - dr) > 0.25 * dc ? 1 : 0;
      st.draw[c] = dc * (1 + 5 * Math.max(0, 1 - dc / 0.15));
    }
    let cs = NC - 1; for (let c = 0; c < NC; c++) if (zs[c] >= lv) { cs = c; break; }
    const c0 = Math.max(cs - 8, 0), c1 = Math.min(cs + 25, NC - 1);
    st.beta = Math.min(0.2, Math.max(0.02, (zs[c1] - zs[c0]) / ((c1 - c0) * DX)));
    let rz = lv; for (let c = 0; c < NC; c++) { if (d[c] > 0.01) rz = zs[c] + d[c]; else break; }
    const dtm = Math.max(1e-3, st.t - st.lastT); st.lastT = st.t;
    st.rlp += (rz - st.rlp) * Math.min(1, dtm / 20);
    st.zt += (st.rlp - st.zt) * Math.min(1, dtm / 30);
    // 汀線の長周期成分：汀線と沖側(x=0)の水位をそれぞれ2段の低域通過にかけ、その差の変動を見る（潮を打ち消す）
    const k5 = Math.min(1, dtm / 5), so = zs[0] + d[0];
    if (st.s1 === undefined) { st.s1 = rz; st.s2 = rz; st.o1 = so; st.o2 = so; st.lwm = 0; }
    st.s1 += (rz - st.s1) * k5; st.s2 += (st.s1 - st.s2) * k5; st.o1 += (so - st.o1) * k5; st.o2 += (st.o1 - st.o2) * k5;
    const dev = st.s2 - st.o2; st.lwm += (dev - st.lwm) * Math.min(1, dtm / 60);
    st.lwv += ((dev - st.lwm) * (dev - st.lwm) - st.lwv) * Math.min(1, dtm / 90); st.lw = Math.sqrt(2 * st.lwv);
    const g = st.gauge, v = d[Math.floor(X0 / DX)], win = lv > 0.1;
    // 遡上域の波（論文の定義）：満潮前後に平均汀線の水位計で、砂面から測った波峰高 as と、波峰から次の波峰までの時間 Ts を一波ごとに求めて平均する
    // 波峰の数え方は論文に書かれていないので、峰から3割（最低3 cm）下がったら一波と数える
    if (win) {
      if (!g.win) { g.cur = []; g.peak = v; g.peakT = st.t; g.low = v; g.rising = true; }
      if (g.rising) { if (v > g.peak) { g.peak = v; g.peakT = st.t; } else if (v < g.peak - Math.max(0.03, 0.3 * g.peak)) { g.cur.push([g.peakT, g.peak]); g.rising = false; g.low = v; } }
      else { if (v < g.low) g.low = v; else if (v > g.low + Math.max(0.03, 0.3 * g.cur[g.cur.length - 1][1])) { g.rising = true; g.peak = v; g.peakT = st.t; } }
    } else if (g.win && g.cur.length > 2) {
      // 直近2回の満潮ぶんを合わせて平均する
      const sets = g.prev ? [g.prev, g.cur] : [g.cur]; let s2 = 0, n = 0, span = 0, gaps = 0;
      for (const cs of sets) { for (const k of cs) s2 += k[1]; n += cs.length; span += cs[cs.length - 1][0] - cs[0][0]; gaps += cs.length - 1; }
      g.a = s2 / n; g.T = span / gaps; g.S = g.a / g.T; g.n = n; g.crests = g.cur; g.prev = g.cur;
    }
    g.win = win;
  };
  return st;
}
if (typeof module !== 'undefined') module.exports = { setBar, setOff, setTide, tide: () => TIDE, setBeach, setGain, gain, groupSpeed, slope: () => SLOPE0, THI, TLO, tideLevel: (t) => tideLevel(t), sunamuraC, waveNumber, G, LEN, NC, DX, NH, DXH, JS0, X0, TL, initBed, makeHydro };
