const $ = (id) => document.getElementById(id);
const canvas = $('c'), msg = $('msg');
function fail(text) { msg.textContent = text; msg.style.display = 'flex'; }
const P = { a: 0.5, T: 8, G: 1, M: 1 };
const PRE = 40;
const KE = 0.001, KB = 5, DEPTH = 1.0;
const VX0 = 2, VX1 = 58, VZ0 = -1.7, VZ1 = 2.0;

async function main() {
  if (!navigator.gpu) return fail('このブラウザではWebGPUが使えません。AndroidはChrome、iPhoneはiOS 26以降のSafari、PCはChromeかEdgeで開くと動きます。');
  const adapter = await navigator.gpu.requestAdapter();
  if (!adapter) return fail('この端末ではWebGPUを使えるGPUが見つかりませんでした。');
  const device = await adapter.requestDevice();
  device.addEventListener('uncapturederror', (e) => fail('描画でエラーが出ました: ' + e.error.message));
  const ctx = canvas.getContext('webgpu');
  const format = navigator.gpu.getPreferredCanvasFormat();
  ctx.configure({ device, format, alphaMode: 'opaque' });

  const NPC = Math.min(innerWidth, innerHeight) < 700 ? 300 : 600, N = NC * NPC, K = DEPTH / NPC;
  const z0 = initBed(), baseArr = new Float32Array(NC);
  for (let c = 0; c < NC; c++) baseArr[c] = z0[c] - DEPTH;
  const initP = new Float32Array(N * 4);
  for (let c = 0; c < NC; c++) for (let j = 0; j < NPC; j++) {
    const o = (c * NPC + j) * 4;
    initP[o] = (c + Math.random()) * DX; initP[o + 1] = baseArr[c] + (j + Math.random()) * K; initP[o + 2] = 0; initP[o + 3] = -1;
  }
  const pbuf = device.createBuffer({ size: initP.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  device.queue.writeBuffer(pbuf, 0, initP);
  const colArr = new Float32Array(NC * 4);
  const colBuf = device.createBuffer({ size: colArr.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  const cntBuf = device.createBuffer({ size: NC * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST });
  const readBuf = device.createBuffer({ size: NC * 4, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
  const baseBuf = device.createBuffer({ size: NC * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  device.queue.writeBuffer(baseBuf, 0, baseArr);
  const ubuf = device.createBuffer({ size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const ud = new Float32Array(16);

  const common = $('common').textContent;
  const mod = (id) => device.createShaderModule({ code: common + $(id).textContent });
  const countPipe = device.createComputePipeline({ layout: 'auto', compute: { module: mod('count'), entryPoint: 'main' } });
  const updPipe = device.createComputePipeline({ layout: 'auto', compute: { module: mod('update'), entryPoint: 'main' } });
  const gm = mod('grains'), cm = mod('columns');
  const grainPipe = device.createRenderPipeline({ layout: 'auto', vertex: { module: gm, entryPoint: 'vs' }, fragment: { module: gm, entryPoint: 'fs', targets: [{ format }] }, primitive: { topology: 'triangle-list' } });
  const colPipe = device.createRenderPipeline({
    layout: 'auto', vertex: { module: cm, entryPoint: 'vs' },
    fragment: { module: cm, entryPoint: 'fs', targets: [{ format, blend: { color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' } } }] },
    primitive: { topology: 'triangle-list' }
  });
  const B = (buffer) => ({ buffer });
  const bg = (pipe, bufs) => device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: bufs.map((b, i) => ({ binding: i, resource: B(b) })) });
  const countBind = bg(countPipe, [pbuf, cntBuf]);
  const updBind = bg(updPipe, [ubuf, pbuf, colBuf, cntBuf, baseBuf]);
  const grainBind = bg(grainPipe, [ubuf, pbuf]);
  const colBind = bg(colPipe, [ubuf, colBuf, cntBuf, baseBuf]);

  let h = Float32Array.from(z0), href = Float32Array.from(z0), hydro = makeHydro(11), simT = 0, refT = 0, pending = false, wantRef = false;
  function onCounts(counts) {
    const raw = new Float32Array(NC);
    for (let c = 0; c < NC; c++) raw[c] = baseArr[c] + counts[c] * K;
    for (let c = 0; c < NC; c++) { let s = 0, n = 0; for (let k = -4; k <= 4; k++) { const cc = c + k; if (cc >= 0 && cc < NC) { s += raw[cc]; n++; } } h[c] = s / n; }
    if (wantRef) { href.set(h); refT = simT; wantRef = false; }
  }
  function resize() {
    const d = Math.min(window.devicePixelRatio || 1, 2.5);
    const w = Math.max(1, Math.floor(canvas.clientWidth * d)), hh = Math.max(1, Math.floor(canvas.clientHeight * d));
    if (canvas.width !== w || canvas.height !== hh) { canvas.width = w; canvas.height = hh; }
    return d;
  }
  function readouts() {
    const g = hydro.gauge, C = sunamuraC(P, hydro.beta);
    $('rC').innerHTML = 'C = ' + C.toFixed(0) + ' → ' + (C > 18 ? '<span class="ero">侵食</span>' : '<span class="acc">堆積</span>');
    $('rS').innerHTML = g.n < 3 ? '<span class="non">次の満潮で計測</span>' : g.n + '波 ／ 波峰高 ' + (g.a * 100).toFixed(0) + ' cm ／ ' + g.T.toFixed(1) + ' 秒 → ' + (g.S * 100).toFixed(1) + ' cm/s';
    if (ffLeft > 0) $('rB').innerHTML = '<span class="non">波を岸まで運んでいます… ' + Math.round(100 * (1 - ffLeft / PRE)) + '%</span>';
    else if (!Q) $('rB').innerHTML = '<span class="non">次の干潮で表示</span>';
    else { const v = Q[Math.floor(X0 / DX)]; $('rB').innerHTML = Math.abs(v) < 0.01 ? '<span class="non">ほぼ0</span>' : v > 0 ? '<span class="acc">岸向き ' + v.toFixed(2) + ' m² → 堆積</span>' : '<span class="ero">沖向き ' + (-v).toFixed(2) + ' m² → 侵食</span>'; }
  }

  let hLow = Float32Array.from(z0), hPrev = null, Q = null, tideNo = 0, map = null;
  const ov = $('ov'), o2 = ov.getContext('2d');
  function atLowTide() {
    Q = new Float32Array(NC); let acc = 0;
    for (let c = NC - 1; c >= 0; c--) { acc += (h[c] - hLow[c]) * DX; Q[c] = acc; }
    hPrev = hLow; hLow = Float32Array.from(h);
  }
  const PILES = [10, 26, 42], GAUGES = [6, 11, 16, 21, 26, 31, 36, 41, 46, 51, 56];
  function drawOverlay() {
    if (!map) return;
    if (ov.width !== map.W || ov.height !== map.H) { ov.width = map.W; ov.height = map.H; }
    o2.clearRect(0, 0, map.W, map.H);
    const X = (x) => (x - VX0) / (VX1 - VX0) * map.W, Y = (zz) => map.bandC - (zz - (VZ0 + VZ1) / 2) * map.bandH / (VZ1 - VZ0), d = map.dpr;
    const surfAt = (x) => { const c = Math.min(NC - 1, Math.max(0, Math.floor(x / DX))); return Math.max(h[c], colArr[c * 4 + 3]); };
    o2.font = (10 * d) + 'px sans-serif';
    // 満潮・干潮の水位
    o2.lineWidth = 1 * d; o2.strokeStyle = 'rgba(255,255,255,.24)'; o2.setLineDash([3 * d, 5 * d]);
    for (const [zz, lab] of [[THI, 'H.W.'], [TLO, 'L.W.']]) { o2.beginPath(); o2.moveTo(0, Y(zz)); o2.lineTo(map.W, Y(zz)); o2.stroke(); o2.fillStyle = '#93a1b3'; o2.textAlign = 'right'; o2.fillText(lab, map.W - 8 * d, Y(zz) - 4 * d); }
    o2.textAlign = 'left';
    // 前の干潮の地形
    if (Q) {
      o2.setLineDash([4 * d, 4 * d]); o2.strokeStyle = 'rgba(255,255,255,.55)'; o2.beginPath();
      for (let c = 0; c < NC; c += 2) { const px = X((c + 0.5) * DX), py = Y(hPrev[c]); if (c === 0) o2.moveTo(px, py); else o2.lineTo(px, py); }
      o2.stroke();
    }
    o2.setLineDash([]);
    // 観測桟橋と水位計
    const yT = Y(1.80), yB = Y(1.68);
    for (const xp of PILES) {
      const x0 = X(xp - 0.4), x1 = X(xp + 0.4), ysf = Y(surfAt(xp)), ybed = Y(h[Math.min(NC - 1, Math.floor(xp / DX))]);
      o2.fillStyle = 'rgb(150,156,166)'; o2.fillRect(x0, yB, x1 - x0, Math.max(0, ysf - yB));
      o2.fillStyle = 'rgb(196,201,209)'; o2.fillRect(x0, yB, (x1 - x0) * 0.28, Math.max(0, ysf - yB));
      if (ybed > ysf) { o2.fillStyle = 'rgba(150,156,166,.3)'; o2.fillRect(x0, ysf, x1 - x0, ybed - ysf); }
      o2.fillStyle = 'rgb(172,178,187)'; o2.fillRect(X(xp - 1.0), yB, X(xp + 1.0) - X(xp - 1.0), 5 * d);
    }
    o2.fillStyle = 'rgb(214,218,224)'; o2.fillRect(0, yT, map.W, yB - yT);
    o2.fillStyle = 'rgb(150,156,166)'; o2.fillRect(0, yB - 2 * d, map.W, 2 * d);
    o2.strokeStyle = 'rgb(178,184,193)'; o2.lineWidth = 1.2 * d; o2.beginPath(); o2.moveTo(0, yT - 12 * d); o2.lineTo(map.W, yT - 12 * d); o2.stroke();
    o2.strokeStyle = 'rgb(150,156,166)'; o2.lineWidth = 1 * d; o2.beginPath();
    for (let xr = Math.ceil(VX0); xr < VX1; xr += 2) { o2.moveTo(X(xr), yT - 12 * d); o2.lineTo(X(xr), yT); }
    o2.stroke();
    for (const xg of GAUGES) {
      const px = X(xg), ysf = Y(surfAt(xg)), main = xg === X0;
      o2.fillStyle = main ? 'rgb(255,236,190)' : 'rgb(232,201,138)'; o2.fillRect(px - 3 * d, yB, 6 * d, 6 * d);
      o2.strokeStyle = main ? 'rgba(255,236,190,.85)' : 'rgba(232,201,138,.5)'; o2.setLineDash([3 * d, 4 * d]); o2.beginPath(); o2.moveTo(px, yB + 7 * d); o2.lineTo(px, ysf); o2.stroke(); o2.setLineDash([]);
      o2.beginPath(); o2.arc(px, ysf, (main ? 3.2 : 2.4) * d, 0, 6.2832); o2.fill();
    }
    // 岸沖漂砂量
    if (!Q) return;
    o2.fillStyle = 'rgba(10,12,16,.6)'; o2.fillRect(0, 60 * d, map.W, 116 * d);
    let qm = 0.05; for (let c = 0; c < NC; c++) qm = Math.max(qm, Math.abs(Q[c]));
    const amp = 40 * d, y0 = 118 * d;
    for (const sign of [1, -1]) {
      o2.fillStyle = sign > 0 ? 'rgba(232,201,138,.75)' : 'rgba(127,196,232,.75)'; o2.beginPath(); o2.moveTo(X(0), y0);
      for (let c = 0; c < NC; c++) { const v = Q[c] * sign > 0 ? Q[c] : 0; o2.lineTo(X((c + 0.5) * DX), y0 - v / qm * amp); }
      o2.lineTo(X(LEN), y0); o2.closePath(); o2.fill();
    }
    o2.strokeStyle = 'rgba(255,255,255,.4)'; o2.lineWidth = 1 * d; o2.beginPath(); o2.moveTo(0, y0); o2.lineTo(map.W, y0); o2.stroke();
    o2.strokeStyle = 'rgba(255,255,255,.5)'; o2.beginPath(); o2.moveTo(X(X0), y0 - amp); o2.lineTo(X(X0), y0 + amp); o2.stroke();
    o2.fillStyle = '#93a1b3';
    o2.fillText('岸沖漂砂量（前の干潮→今の干潮）　上が岸向き・下が沖向き', 8 * d, y0 - amp - 8 * d);
    o2.fillText('平均汀線', X(X0) + 4 * d, y0 + amp + 2 * d);
    o2.fillText('破線：前の干潮の地形', 8 * d, y0 + amp + 14 * d);
  }
  // 早送り中の案内（パネルを畳んでいても見えるよう、画面の中央に出す）
  function drawWaiting() {
    if (!map || ffLeft <= 0) return;
    const d = map.dpr, cx = map.W / 2, cy = map.bandC - map.bandH * 0.18, w = 220 * d, hh = 46 * d, f = 1 - ffLeft / PRE;
    o2.fillStyle = 'rgba(10,16,26,.72)'; o2.fillRect(cx - w / 2, cy - hh / 2, w, hh);
    o2.fillStyle = '#d6dee8'; o2.textAlign = 'center'; o2.font = (12 * d) + 'px sans-serif';
    o2.fillText('沖から波が来ています', cx, cy - 4 * d);
    o2.fillStyle = 'rgba(255,255,255,.18)'; o2.fillRect(cx - 80 * d, cy + 8 * d, 160 * d, 4 * d);
    o2.fillStyle = '#7fc4e8'; o2.fillRect(cx - 80 * d, cy + 8 * d, 160 * d * f, 4 * d);
    o2.textAlign = 'left';
  }
  let prev = performance.now(), frameNo = 0, ffLeft = PRE;
  function frame(now) {
    const dpr = resize();
    const real = Math.min(0.033, (now - prev) / 1000); prev = now;
    const W = canvas.width, Hh = canvas.height;
    const panelH = $('panel').offsetHeight * dpr, topH = (Q ? 176 : 64) * dpr;
    const bandH = Math.max(80, Math.min(Hh - panelH - topH, W * 0.8)), bandC = topH + (Hh - panelH - topH) / 2;
    ud[2] = K; ud[3] = TIDE; ud[4] = 1; ud[5] = 1; ud[6] = KE; ud[7] = KB;
    ud[8] = 2 / (VX1 - VX0); ud[9] = (VX0 + VX1) / 2; ud[10] = (bandH / Hh) * 2 / (VZ1 - VZ0); ud[11] = (VZ0 + VZ1) / 2;
    ud[12] = 1 - 2 * bandC / Hh; ud[13] = 1.6 * dpr / W; ud[14] = 1.6 * dpr / Hh; ud[15] = 0;
    if (ffLeft > 0) { const t0 = performance.now(); do { const sec = Math.min(0.1, ffLeft); hydro.ff(sec, h, P); ffLeft -= sec; } while (ffLeft > 0 && performance.now() - t0 < 7); }
    const steps = 2;
    for (let s = 0; s < steps; s++) {
      if (ffLeft <= 0) { simT += real; hydro.step(simT, h, P); }
      if (!isFinite(hydro.dH[100]) || !isFinite(hydro.qH[NH - 200])) { hydro = makeHydro(11); hydro.step(simT, h, P); }
      if (ffLeft > 0) { const lv = tideLevel(simT); for (let c = 0; c < NC; c++) { const o = c * 4; colArr[o] = 0; colArr[o + 1] = Math.max(0, lv - h[c]); colArr[o + 2] = 0; colArr[o + 3] = h[c] < lv - 0.004 ? lv : -99; } }
      else for (let c = 0; c < NC; c++) { const o = c * 4; colArr[o] = hydro.u[c]; colArr[o + 1] = hydro.d[c]; colArr[o + 2] = hydro.bore[c]; let ds = 0, dn = 0; for (let k = -3; k <= 3; k++) { const cc = c + k; if (cc >= 0 && cc < NC) { ds += hydro.draw[cc]; dn++; } } colArr[o + 3] = ds / dn > 0.004 ? h[c] + ds / dn : -99; }
      ud[0] = real; ud[1] = simT;
      device.queue.writeBuffer(colBuf, 0, colArr);
      device.queue.writeBuffer(ubuf, 0, ud);
      const enc = device.createCommandEncoder();
      enc.clearBuffer(cntBuf);
      let cp = enc.beginComputePass(); cp.setPipeline(countPipe); cp.setBindGroup(0, countBind); cp.dispatchWorkgroups(Math.ceil(N / 64)); cp.end();
      if (ffLeft <= 0) { cp = enc.beginComputePass(); cp.setPipeline(updPipe); cp.setBindGroup(0, updBind); cp.dispatchWorkgroups(Math.ceil(N / 64)); cp.end(); }
      if (s === steps - 1) {
        const rp = enc.beginRenderPass({ colorAttachments: [{ view: ctx.getCurrentTexture().createView(), clearValue: { r: 0.04, g: 0.047, b: 0.063, a: 1 }, loadOp: 'clear', storeOp: 'store' }] });
        rp.setPipeline(colPipe); rp.setBindGroup(0, colBind); rp.draw(6, NC, 0, 0);
        rp.setPipeline(grainPipe); rp.setBindGroup(0, grainBind); rp.draw(6, N);
        rp.setPipeline(colPipe); rp.setBindGroup(0, colBind); rp.draw(6, NC, 0, NC);
        rp.end();
        if (!pending) enc.copyBufferToBuffer(cntBuf, 0, readBuf, 0, NC * 4);
      }
      device.queue.submit([enc.finish()]);
    }
    if (!pending) {
      pending = true;
      readBuf.mapAsync(GPUMapMode.READ).then(() => { onCounts(new Uint32Array(readBuf.getMappedRange())); readBuf.unmap(); pending = false; }, () => { pending = false; });
    }
    const tn = Math.floor(simT / TIDE); if (tn > tideNo) { tideNo = tn; atLowTide(); }
    map = { W, H: Hh, bandC, bandH, dpr }; drawOverlay(); drawWaiting();
    if (frameNo++ % 15 === 0) readouts();
    requestAnimationFrame(frame);
  }
  function bind(id, out, key, fmt) {
    const el = $(id), show = () => { $(out).textContent = fmt(P[key]); };
    el.addEventListener('input', () => { P[key] = parseFloat(el.value); show(); wantRef = true; refT = simT; });
    el.addEventListener('change', () => { hydro.refill(P); });
    show();
  }
  bind('sa', 'oa', 'a', (v) => v.toFixed(2) + ' m');
  bind('sT', 'oT', 'T', (v) => v.toFixed(1) + ' 秒');
  bind('sL', 'oL', 'G', (v) => v.toFixed(2));
  $('reset').addEventListener('click', () => { device.queue.writeBuffer(pbuf, 0, initP); h.set(z0); href.set(z0); refT = simT; hydro = makeHydro(11); ffLeft = PRE; hLow = Float32Array.from(z0); hPrev = null; Q = null; });
  requestAnimationFrame(frame);
}
const panel = $('panel'), tg = $('tg');
function setMin(v) { panel.classList.toggle('min', v); tg.textContent = v ? '▲ 操作' : '▼ 閉じる'; }
setMin(innerHeight < 640);
tg.addEventListener('click', () => setMin(!panel.classList.contains('min')));
$('snd').addEventListener('click', () => {
  const au = $('bgm'), b = $('snd');
  if (au.paused) { const pr = au.play(); if (pr && pr.then) pr.then(() => { b.textContent = '曲を止める'; }, () => { b.textContent = '再生できません'; }); else b.textContent = '曲を止める'; }
  else { au.pause(); b.textContent = '曲を流す'; }
});
main().catch((e) => fail('起動できませんでした: ' + (e && e.message ? e.message : e)));
