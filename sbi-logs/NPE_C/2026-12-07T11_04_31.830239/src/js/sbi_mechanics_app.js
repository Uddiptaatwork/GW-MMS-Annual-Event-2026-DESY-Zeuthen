// Interactive Explorer #3a: Live Neural SBI Trainers Under the Hood
// Tab 1: Joint-Slice ABC | Tab 2: Live NPE (4-Layer RealNVP Flow + Train/Val NLL)
// Tab 3: Live NLE (Conditional Neural Likelihood + Prior Swap + Train/Val NLL)
// Tab 4: Live NRE (Joint-vs-Marginal Binary Classifier + Train/Val BCE)
(() => {
  const U = window.gwUtils;
  const byId = id => document.getElementById('sbm-' + id);
  if (!U || !byId('app')) return;

  let activeTab = 'flow'; // start on the eye-catching Live NPE Flow tab (or switch freely across all 4)
  let animRaf = null;
  let runningTab = null;

  function stopAnim() {
    runningTab = null;
    if (animRaf) { cancelAnimationFrame(animRaf); animRaf = null; }
    if (byId('fl-train')) byId('fl-train').textContent = '▶ Train NPE';
    if (byId('nle-train')) byId('nle-train').textContent = '▶ Train NLE';
    if (byId('nre-train')) byId('nre-train').textContent = '▶ Train NRE';
  }

  // Shared physical GW forward model for NLE & NRE: (cos iota in [0.05,1], d_L in [15,72]) -> (s_+, s_x)
  const X_MIN = 0.05, X_MAX = 1.0, Y_MIN = 15, Y_MAX = 72;
  const SIG_P = 0.12, SIG_C = 0.16;
  const TRUE_CI = 0.82, TRUE_DL = 40.5;
  const fwdGW = (ci, dL) => [(40 / dL) * 0.5 * (1 + ci * ci), (40 / dL) * ci];
  const OBS_GW = (() => { const [sp, sc] = fwdGW(TRUE_CI, TRUE_DL); return { dp: sp, dc: sc }; })();

  // Helper: draw 68% HPD contour outline of a GRID x GRID density on ctx
  function drawHpdOutline(ctx, grid, G, x0, x1, y0, y1, toX, toY, color) {
    const dx = (x1 - x0) / G, dy = (y1 - y0) / G;
    const sorted = Array.from(grid).sort((a, b) => b - a);
    let acc = 0, thr = sorted[0];
    for (const v of sorted) { acc += v * dx * dy; if (acc <= 0.68) thr = v; else break; }
    ctx.fillStyle = color;
    for (let j = 1; j < G - 1; j++) {
      for (let i = 1; i < G - 1; i++) {
        const v = grid[j * G + i];
        if (v >= thr && (
          grid[j * G + i - 1] < thr || grid[j * G + i + 1] < thr ||
          grid[(j - 1) * G + i] < thr || grid[(j + 1) * G + i] < thr
        )) {
          const px = toX(x0 + (i + 0.5) * dx), py = toY(y0 + (j + 0.5) * dy);
          ctx.fillRect(px - 1.3, py - 1.3, 2.6, 2.6);
        }
      }
    }
  }

  function exactPosteriorGrid(G, priorKind) {
    const dx = (X_MAX - X_MIN) / G, dy = (Y_MAX - Y_MIN) / G;
    const logP = new Float64Array(G * G);
    let maxL = -Infinity;
    for (let j = 0; j < G; j++) {
      const y = Y_MIN + (j + 0.5) * dy;
      for (let i = 0; i < G; i++) {
        const x = X_MIN + (i + 0.5) * dx;
        const [sp, sc] = fwdGW(x, y);
        let lp = -0.5 * (((OBS_GW.dp - sp) / SIG_P) ** 2 + ((OBS_GW.dc - sc) / SIG_C) ** 2);
        if (priorKind === 'vol') lp += 2 * Math.log(y);
        else if (priorKind === 'em') lp += -0.5 * ((y - 40.5) / 2.4) ** 2;
        logP[j * G + i] = lp;
        if (lp > maxL) maxL = lp;
      }
    }
    const p = new Float64Array(G * G);
    let sum = 0;
    for (let k = 0; k < p.length; k++) { p[k] = Math.exp(logP[k] - maxL); sum += p[k]; }
    const norm = Math.max(1e-18, sum * dx * dy);
    for (let k = 0; k < p.length; k++) p[k] /= norm;
    return p;
  }

  function drawStar(ctx, px, py) {
    ctx.fillStyle = U.cssColor('--truth'); ctx.strokeStyle = U.cssColor('--panel'); ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? 8 : 3.5;
      const ang = -Math.PI / 2 + (i * Math.PI) / 5;
      const x = px + r * Math.cos(ang), y = py + r * Math.sin(ang);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }

  // Shared loss-curve renderer (Train solid + Held-out Val dashed + optional horizontal reference line)
  function drawLossChart(canvasId, trHist, valHist, yLabel, refVal, refCol, trCol) {
    const [ctx, W, H] = U.fitCanvas(byId(canvasId));
    const m = { left: 58, right: 16, top: 12, bottom: 42 };
    const pw = W - m.left - m.right, ph = H - m.top - m.bottom;
    const n = Math.max(30, trHist.length);
    const all = trHist.concat(valHist);
    if (Number.isFinite(refVal)) all.push(refVal);
    let lo = Math.min(...all), hi = Math.max(...all);
    if (!(hi > lo + 1e-3)) { lo -= 0.5; hi += 0.5; }
    const pad = 0.1 * (hi - lo);
    lo -= pad; hi += pad;
    const toX = i => m.left + (i / (n - 1)) * pw;
    const toY = v => m.top + ph * (1 - (v - lo) / (hi - lo));
    const fin = U.drawAxes(ctx, m, W, H, toX, toY, U.niceTicks(0, n, 5), U.niceTicks(lo, hi, 4), 'Adam step', yLabel, { plainLabels: true });
    ctx.save(); ctx.beginPath(); ctx.rect(m.left, m.top, pw, ph); ctx.clip();
    if (Number.isFinite(refVal)) {
      ctx.strokeStyle = refCol; ctx.lineWidth = 1.4; ctx.setLineDash([5, 4]);
      ctx.beginPath(); ctx.moveTo(m.left, toY(refVal)); ctx.lineTo(W - m.right, toY(refVal)); ctx.stroke();
      ctx.setLineDash([]);
    }
    if (trHist.length > 1) {
      ctx.strokeStyle = trCol; ctx.lineWidth = 2.2;
      ctx.beginPath();
      trHist.forEach((v, i) => (i === 0 ? ctx.moveTo(toX(i), toY(v)) : ctx.lineTo(toX(i), toY(v))));
      ctx.stroke();
    }
    if (valHist.length > 1) {
      ctx.strokeStyle = U.cssColor('--truth'); ctx.lineWidth = 2.0; ctx.setLineDash([6, 4]);
      ctx.beginPath();
      valHist.forEach((v, i) => (i === 0 ? ctx.moveTo(toX(i), toY(v)) : ctx.lineTo(toX(i), toY(v))));
      ctx.stroke(); ctx.setLineDash([]);
    }
    ctx.restore(); fin();
  }

  // =========================================================================
  // TAB 1: Joint-Slice ABC
  // =========================================================================
  const S = {
    xobs: { g: 'slice1', l: String.raw`Observed summary \(x_{\mathrm{obs}}\)`, min: 0.6, max: 4.8, step: 0.05, v: 2.35 },
    eps:  { g: 'slice2', l: String.raw`ABC tolerance \(\epsilon\)`, min: 0.05, max: 1.10, step: 0.01, v: 0.24 },
    npool:{ g: 'slice2', l: String.raw`Simulation pool \(N\)`, min: 400, max: 5000, step: 200, v: 2200 },
  };
  let slSeed = 42, slPool = null;
  const SIG_X = 0.42;
  const meanX = mc => 5.4 * Math.pow(mc / 14, -0.62);
  function priorMcPdf(mc) {
    if (mc < 6 || mc > 48) return 0;
    const z = (mc - 6) / 6.5;
    return z * z * Math.exp(-z) / (2 * 6.5);
  }
  function drawPriorMc(rnd) {
    let s = 0;
    for (let k = 0; k < 3; k++) s += -Math.log(Math.max(1e-12, 1 - rnd()));
    return Math.min(47.5, 6 + 6.5 * s);
  }
  function getSlicePool() {
    const key = `${S.npool.v}|${slSeed}`;
    if (slPool && slPool.key === key) return slPool;
    const rnd = U.seededUniform(slSeed), N = S.npool.v;
    const mc = new Float64Array(N), xv = new Float64Array(N);
    for (let i = 0; i < N; i++) { mc[i] = drawPriorMc(rnd); xv[i] = meanX(mc[i]) + SIG_X * U.standardNormal(rnd); }
    slPool = { key, mc, xv };
    return slPool;
  }
  function drawSlice() {
    const pool = getSlicePool();
    const xObs = S.xobs.v, eps = S.eps.v, N = pool.mc.length;
    const accM = [], accX = [], rejM = [], rejX = [];
    const stride = N > 2500 ? 2 : 1;
    for (let i = 0; i < N; i++) {
      if (Math.abs(pool.xv[i] - xObs) < eps) { accM.push(pool.mc[i]); accX.push(pool.xv[i]); }
      else if (i % stride === 0) { rejM.push(pool.mc[i]); rejX.push(pool.xv[i]); }
    }
    byId('stat').innerHTML = `ABC Accepted: <b>${accM.length}</b> / ${N} (<b>${((100 * accM.length) / N).toFixed(1)}%</b>) · |<i>x</i> − ${xObs.toFixed(2)}| &lt; ${eps.toFixed(2)}`;

    const [c1, W1, H1] = U.fitCanvas(byId('cS1'));
    const m = { left: 58, right: 16, top: 12, bottom: 46 };
    const pw = W1 - m.left - m.right, ph = H1 - m.top - m.bottom;
    const toX = v => m.left + ((v - 6) / 42) * pw, toY = v => m.top + ph * (1 - v / 5.8);
    const fin1 = U.drawAxes(c1, m, W1, H1, toX, toY, [10, 20, 30, 40], [0, 1, 2, 3, 4, 5], 'Chirp mass M_c [M_☉]', 'Inspiral summary x', { plainLabels: true });
    c1.save(); c1.beginPath(); c1.rect(m.left, m.top, pw, ph); c1.clip();
    c1.fillStyle = U.cssColor('--brown'); c1.globalAlpha = 0.16;
    c1.fillRect(m.left, toY(xObs + eps), pw, toY(xObs - eps) - toY(xObs + eps));
    c1.fillStyle = U.cssColor('--mute'); c1.globalAlpha = 0.34;
    for (let i = 0; i < rejM.length; i++) { c1.beginPath(); c1.arc(toX(rejM[i]), toY(rejX[i]), 2.0, 0, 2 * Math.PI); c1.fill(); }
    c1.fillStyle = U.cssColor('--brown'); c1.globalAlpha = 0.82;
    for (let i = 0; i < accM.length; i++) { c1.beginPath(); c1.arc(toX(accM[i]), toY(accX[i]), 2.8, 0, 2 * Math.PI); c1.fill(); }
    c1.globalAlpha = 1;
    c1.strokeStyle = U.cssColor('--ink'); c1.lineWidth = 1.8; c1.setLineDash([6, 4]);
    c1.beginPath(); c1.moveTo(m.left, toY(xObs)); c1.lineTo(W1 - m.right, toY(xObs)); c1.stroke();
    c1.setLineDash([]); c1.restore(); fin1();

    const [c2, W2, H2] = U.fitCanvas(byId('cS2'));
    const pw2 = W2 - m.left - m.right, ph2 = H2 - m.top - m.bottom;
    const NG = 140, grid = Array.from({ length: NG }, (_, i) => 6 + (42 * i) / (NG - 1));
    const exactRaw = grid.map(mc => priorMcPdf(mc) * Math.exp(-0.5 * ((xObs - meanX(mc)) / SIG_X) ** 2));
    const Z = exactRaw.reduce((a, b) => a + b, 0) * (42 / (NG - 1));
    const exactP = exactRaw.map(v => v / Math.max(1e-12, Z)), priorP = grid.map(priorMcPdf);
    const NB = 28, bw = 42 / NB, hist = new Float64Array(NB);
    for (const v of accM) { const b = Math.floor((v - 6) / bw); if (b >= 0 && b < NB) hist[b]++; }
    if (accM.length > 0) for (let b = 0; b < NB; b++) hist[b] /= (accM.length * bw);
    const yMax = Math.max(0.08, ...exactP, ...hist) * 1.16;
    const toX2 = v => m.left + ((v - 6) / 42) * pw2, toY2 = v => m.top + ph2 * (1 - v / yMax);
    const fin2 = U.drawAxes(c2, m, W2, H2, toX2, toY2, [10, 20, 30, 40], U.niceTicks(0, yMax, 4), 'Chirp mass M_c [M_☉]', 'Density', { plainLabels: true });
    c2.save(); c2.beginPath(); c2.rect(m.left, m.top, pw2, ph2); c2.clip();
    if (accM.length > 0) {
      c2.fillStyle = U.cssColor('--brown'); c2.globalAlpha = 0.36;
      for (let b = 0; b < NB; b++) {
        const x0 = toX2(6 + b * bw), x1 = toX2(6 + (b + 1) * bw);
        c2.fillRect(x0 + 0.5, toY2(hist[b]), Math.max(1, x1 - x0 - 1), toY2(0) - toY2(hist[b]));
      }
      c2.globalAlpha = 1;
    }
    c2.strokeStyle = U.cssColor('--draw'); c2.lineWidth = 1.6; c2.setLineDash([4, 4]);
    c2.beginPath(); grid.forEach((mc, i) => (i === 0 ? c2.moveTo(toX2(mc), toY2(priorP[i])) : c2.lineTo(toX2(mc), toY2(priorP[i])))); c2.stroke();
    c2.setLineDash([]); c2.strokeStyle = U.cssColor('--ink'); c2.lineWidth = 2.4;
    c2.beginPath(); grid.forEach((mc, i) => (i === 0 ? c2.moveTo(toX2(mc), toY2(exactP[i])) : c2.lineTo(toX2(mc), toY2(exactP[i])))); c2.stroke();
    c2.restore(); fin2();
  }

  // =========================================================================
  // TAB 2: Live NPE Trainer — 4-Layer 2D Affine-Coupling RealNVP + Train/Val NLL
  // =========================================================================
  const H_DIM = 20, NP = 220, NT = 380;
  const z0 = new Float64Array(NP), z1 = new Float64Array(NP), zCol = new Array(NP);
  const t0 = new Float64Array(NT), t1 = new Float64Array(NT);
  const val0 = new Float64Array(220), val1 = new Float64Array(220);
  let flCurv = 0.55, flLayers = [], flStep = 0, flTrHist = [], flValHist = [];
  let flTrRng = U.seededUniform(707);

  (() => {
    const r = U.seededUniform(12);
    for (let i = 0; i < NP; i++) {
      z0[i] = U.standardNormal(r); z1[i] = U.standardNormal(r);
      const hue = Math.floor(((Math.atan2(z1[i], z0[i]) + Math.PI) / (2 * Math.PI)) * 360);
      zCol[i] = `hsl(${hue}, 68%, 45%)`;
    }
  })();
  function refreshFlowTarget() {
    const r = U.seededUniform(99);
    for (let i = 0; i < NT; i++) { const x = U.standardNormal(r); t0[i] = x; t1[i] = flCurv * (x * x - 1) + 0.34 * U.standardNormal(r); }
    const rv = U.seededUniform(199);
    for (let i = 0; i < val0.length; i++) { const x = U.standardNormal(rv); val0[i] = x; val1[i] = flCurv * (x * x - 1) + 0.34 * U.standardNormal(rv); }
  }
  function mkFlowLayer(mask, r) {
    const w1 = new Float64Array(H_DIM), b1 = new Float64Array(H_DIM), ws = new Float64Array(H_DIM), wt = new Float64Array(H_DIM);
    for (let i = 0; i < H_DIM; i++) {
      w1[i] = 0.55 * U.standardNormal(r); b1[i] = 0.55 * U.standardNormal(r);
      ws[i] = 0.02 * U.standardNormal(r); wt[i] = 0.02 * U.standardNormal(r);
    }
    return {
      mask, w1, b1, ws, wt, bs: 0, bt: 0,
      mw1: new Float64Array(H_DIM), vw1: new Float64Array(H_DIM),
      mb1: new Float64Array(H_DIM), vb1: new Float64Array(H_DIM),
      mws: new Float64Array(H_DIM), vws: new Float64Array(H_DIM),
      mwt: new Float64Array(H_DIM), vwt: new Float64Array(H_DIM),
      mbs: 0, vbs: 0, mbt: 0, vbt: 0,
    };
  }
  function evalFlowL(L, a) {
    const h = new Float64Array(H_DIM), pre = new Float64Array(H_DIM);
    let r = L.bs, t = L.bt;
    for (let i = 0; i < H_DIM; i++) {
      const z = L.w1[i] * a + L.b1[i];
      pre[i] = z; const hi = z > 0 ? z : 0; h[i] = hi;
      r += L.ws[i] * hi; t += L.wt[i] * hi;
    }
    return { s: 0.85 * Math.tanh(r), r, t, h, pre };
  }
  function flowValLoss() {
    let tot = 0;
    for (let n = 0; n < val0.length; n++) {
      let ux = val0[n], uy = val1[n], sumS = 0;
      for (let k = 3; k >= 0; k--) {
        const L = flLayers[k], a = L.mask === 0 ? ux : uy, y = L.mask === 0 ? uy : ux;
        const m = evalFlowL(L, a), uc = (y - m.t) * Math.exp(-m.s);
        if (L.mask === 0) uy = uc; else ux = uc;
        sumS += m.s;
      }
      tot += 0.5 * (ux * ux + uy * uy) + 1.837877 + sumS;
    }
    return tot / val0.length;
  }
  function flowTrainStep() {
    const lr = 0.0035, B = 72;
    let tot = 0;
    const grd = flLayers.map(() => ({
      gw1: new Float64Array(H_DIM), gb1: new Float64Array(H_DIM),
      gws: new Float64Array(H_DIM), gwt: new Float64Array(H_DIM), gbs: 0, gbt: 0,
    }));
    for (let n = 0; n < B; n++) {
      const x0 = U.standardNormal(flTrRng), x1 = flCurv * (x0 * x0 - 1) + 0.34 * U.standardNormal(flTrRng);
      const u = new Array(5); u[4] = [x0, x1];
      const cs = new Array(4); let sumS = 0;
      for (let k = 3; k >= 0; k--) {
        const L = flLayers[k], p = L.mask, c = 1 - p, a = u[k + 1][p], y = u[k + 1][c];
        const m = evalFlowL(L, a), ens = Math.exp(-m.s), uc = (y - m.t) * ens;
        const uk = [0, 0]; uk[p] = a; uk[c] = uc; u[k] = uk;
        sumS += m.s; cs[k] = { m, a, uc, ens };
      }
      tot += 0.5 * (u[0][0] * u[0][0] + u[0][1] * u[0][1]) + 1.837877 + sumS;
      let g = [u[0][0] / B, u[0][1] / B];
      for (let k = 0; k < 4; k++) {
        const L = flLayers[k], G = grd[k], C = cs[k], p = L.mask, c = 1 - p;
        const ds = (1 / B) - g[c] * C.uc, dr = ds * 0.85 * (1 - Math.tanh(C.m.r) ** 2), dt = -g[c] * C.ens;
        G.gbs += dr; G.gbt += dt; let da = 0;
        for (let i = 0; i < H_DIM; i++) {
          G.gws[i] += dr * C.m.h[i]; G.gwt[i] += dt * C.m.h[i];
          if (C.m.pre[i] > 0) { const dp = dr * L.ws[i] + dt * L.wt[i]; G.gb1[i] += dp; G.gw1[i] += dp * C.a; da += dp * L.w1[i]; }
        }
        const gn = [0, 0]; gn[p] = g[p] + da; gn[c] = g[c] * C.ens; g = gn;
      }
    }
    flStep++;
    const b1 = 0.9, b2 = 0.999, c1 = 1 - b1 ** flStep, c2 = 1 - b2 ** flStep;
    flLayers.forEach((L, idx) => {
      const G = grd[idx];
      for (let i = 0; i < H_DIM; i++) {
        for (const nm of ['w1', 'b1', 'ws', 'wt']) {
          const gA = G['g' + nm], mA = L['m' + nm], vA = L['v' + nm];
          mA[i] = b1 * mA[i] + (1 - b1) * gA[i];
          vA[i] = b2 * vA[i] + (1 - b2) * gA[i] * gA[i];
          L[nm][i] -= lr * (mA[i] / c1) / (Math.sqrt(vA[i] / c2) + 1e-8);
        }
      }
      L.mbs = b1 * L.mbs + (1 - b1) * G.gbs; L.vbs = b2 * L.vbs + (1 - b2) * G.gbs * G.gbs;
      L.bs -= lr * (L.mbs / c1) / (Math.sqrt(L.vbs / c2) + 1e-8);
      L.mbt = b1 * L.mbt + (1 - b1) * G.gbt; L.vbt = b2 * L.vbt + (1 - b2) * G.gbt * G.gbt;
      L.bt -= lr * (L.mbt / c1) / (Math.sqrt(L.vbt / c2) + 1e-8);
    });
    flTrHist.push(tot / B);
    flValHist.push(flowValLoss());
  }
  function resetFlow() {
    if (runningTab === 'flow') stopAnim();
    const r = U.seededUniform(515);
    flLayers = [mkFlowLayer(0, r), mkFlowLayer(1, r), mkFlowLayer(0, r), mkFlowLayer(1, r)];
    flStep = 0; flTrHist = []; flValHist = []; flTrRng = U.seededUniform(707);
    refreshFlowTarget();
    for (let k = 0; k < 2; k++) flowTrainStep();
    if (activeTab === 'flow') drawFlow();
  }
  function drawFlow() {
    const tr = flTrHist[flTrHist.length - 1] ?? 0, va = flValHist[flValHist.length - 1] ?? 0;
    byId('stat').innerHTML = `NPE step: <b>${flStep}</b> · Train NLL: <b>${tr.toFixed(2)}</b> · Val NLL: <b style="color:var(--truth)">${va.toFixed(2)}</b> (floor ≈ 1.76)`;
    const stg = [{ x: Array.from(z0), y: Array.from(z1) }];
    let cx = z0.slice(), cy = z1.slice();
    for (let k = 0; k < 4; k++) {
      const L = flLayers[k], nx = new Float64Array(NP), ny = new Float64Array(NP);
      for (let i = 0; i < NP; i++) {
        if (L.mask === 0) { const m0 = evalFlowL(L, cx[i]); nx[i] = cx[i]; ny[i] = cy[i] * Math.exp(m0.s) + m0.t; }
        else { const m1 = evalFlowL(L, cy[i]); nx[i] = cx[i] * Math.exp(m1.s) + m1.t; ny[i] = cy[i]; }
      }
      cx = nx; cy = ny; stg.push({ x: Array.from(cx), y: Array.from(cy) });
    }
    const m = { left: 32, right: 8, top: 8, bottom: 26 };
    for (let s = 0; s < 5; s++) {
      const [ctx, W, H] = U.fitCanvas(byId('cF' + s));
      const pw = W - m.left - m.right, ph = H - m.top - m.bottom;
      const toX = v => m.left + ((v + 2.8) / 5.6) * pw, toY = v => m.top + ph * (1 - (v + 2.2) / 5.0);
      const fin = U.drawAxes(ctx, m, W, H, toX, toY, [-2, 0, 2], [-2, 0, 2], '', '', { plainLabels: true });
      ctx.save(); ctx.beginPath(); ctx.rect(m.left, m.top, pw, ph); ctx.clip();
      if (s === 4) {
        ctx.fillStyle = U.cssColor('--mute'); ctx.globalAlpha = 0.28;
        for (let i = 0; i < NT; i++) { ctx.beginPath(); ctx.arc(toX(t0[i]), toY(t1[i]), 2.0, 0, 2 * Math.PI); ctx.fill(); }
        ctx.globalAlpha = 1;
      }
      for (let i = 0; i < NP; i++) { ctx.fillStyle = zCol[i]; ctx.beginPath(); ctx.arc(toX(stg[s].x[i]), toY(stg[s].y[i]), 2.2, 0, 2 * Math.PI); ctx.fill(); }
      ctx.restore(); fin();
    }
    drawLossChart('cFLoss', flTrHist, flValHist, 'NLL', 1.76, U.cssColor('--eq-green'), U.cssColor('--mag'));
  }

  // =========================================================================
  // TAB 3: Live NLE Trainer — Conditional Gaussian MLP q_phi(s_+, s_x | cos iota, d_L) + Prior Swap
  // =========================================================================
  const NLE_H = 24, NLE_G = 56;
  const nleNormX = ci => (ci - 0.525) / 0.275;
  const nleNormY = dL => (dL - 43.5) / 16.5;
  // Exact entropy floor of 2D Gaussian noise N(0, SIG_P^2) x N(0, SIG_C^2):
  const NLE_FLOOR = Math.log(2 * Math.PI * SIG_P * SIG_C) + 1.0; // ≈ -1.12
  const nleValData = (() => {
    const r = U.seededUniform(401), out = [];
    for (let k = 0; k < 220; k++) {
      const ci = X_MIN + (X_MAX - X_MIN) * r(), dL = Y_MIN + (Y_MAX - Y_MIN) * r();
      const [sp, sc] = fwdGW(ci, dL);
      out.push([nleNormX(ci), nleNormY(dL), sp + SIG_P * U.standardNormal(r), sc + SIG_C * U.standardNormal(r)]);
    }
    return out;
  })();

  let nleNet = null, nleStep = 0, nleTrHist = [], nleValHist = [], nleRng = U.seededUniform(808);
  function mkNLE() {
    const r = U.seededUniform(616);
    const arr = (n, s = 0) => Float64Array.from({ length: n }, () => (s ? s * U.standardNormal(r) : 0));
    // 2 inputs -> NLE_H tanh -> 4 outputs: mu_p, mu_c, log_sp, log_sc
    return {
      W1: arr(NLE_H * 2, 0.7), b1: arr(NLE_H, 0.2),
      W2: arr(4 * NLE_H, 0.15), b2: Float64Array.from([0.6, 0.5, -0.4, -0.4]),
      mW1: arr(NLE_H * 2), vW1: arr(NLE_H * 2), mb1: arr(NLE_H), vb1: arr(NLE_H),
      mW2: arr(4 * NLE_H), vW2: arr(4 * NLE_H), mb2: arr(4), vb2: arr(4),
    };
  }
  function nleFwd(net, x1, x2) {
    const h = new Float64Array(NLE_H);
    for (let j = 0; j < NLE_H; j++) h[j] = Math.tanh(net.W1[2 * j] * x1 + net.W1[2 * j + 1] * x2 + net.b1[j]);
    const o = new Float64Array(4);
    for (let k = 0; k < 4; k++) {
      let s = net.b2[k];
      for (let j = 0; j < NLE_H; j++) s += net.W2[k * NLE_H + j] * h[j];
      o[k] = s;
    }
    // Clamp log-std to [-3.0, 0.8] for rock-solid numerical stability
    const lsp = Math.max(-3.0, Math.min(0.8, o[2]));
    const lsc = Math.max(-3.0, Math.min(0.8, o[3]));
    return { h, mp: o[0], mc: o[1], lsp, lsc, o2: o[2], o3: o[3] };
  }
  function nleEvalLoss(net, batch) {
    let tot = 0;
    for (const [x1, x2, yp, yc] of batch) {
      const f = nleFwd(net, x1, x2);
      const vp = Math.exp(-2 * f.lsp), vc = Math.exp(-2 * f.lsc);
      tot += 0.5 * ((yp - f.mp) ** 2 * vp + (yc - f.mc) ** 2 * vc) + f.lsp + f.lsc + Math.log(2 * Math.PI);
    }
    return tot / batch.length;
  }
  function nleTrainStep() {
    const net = nleNet, lr = 0.015 / (1 + 0.002 * nleStep), B = 96;
    const gW1 = new Float64Array(NLE_H * 2), gb1 = new Float64Array(NLE_H);
    const gW2 = new Float64Array(4 * NLE_H), gb2 = new Float64Array(4);
    let tot = 0;
    for (let n = 0; n < B; n++) {
      const ci = X_MIN + (X_MAX - X_MIN) * nleRng(), dL = Y_MIN + (Y_MAX - Y_MIN) * nleRng();
      const [sp, sc] = fwdGW(ci, dL);
      const yp = sp + SIG_P * U.standardNormal(nleRng), yc = sc + SIG_C * U.standardNormal(nleRng);
      const x1 = nleNormX(ci), x2 = nleNormY(dL);
      const f = nleFwd(net, x1, x2);
      const vp = Math.exp(-2 * f.lsp), vc = Math.exp(-2 * f.lsc);
      const dp = f.mp - yp, dc = f.mc - yc;
      tot += 0.5 * (dp * dp * vp + dc * dc * vc) + f.lsp + f.lsc + Math.log(2 * Math.PI);
      const go = [
        (dp * vp) / B,
        (dc * vc) / B,
        (f.o2 >= -3.0 && f.o2 <= 0.8) ? (1 - dp * dp * vp) / B : 0,
        (f.o3 >= -3.0 && f.o3 <= 0.8) ? (1 - dc * dc * vc) / B : 0,
      ];
      for (let k = 0; k < 4; k++) {
        gb2[k] += go[k];
        for (let j = 0; j < NLE_H; j++) gW2[k * NLE_H + j] += go[k] * f.h[j];
      }
      for (let j = 0; j < NLE_H; j++) {
        let dh = 0;
        for (let k = 0; k < 4; k++) dh += go[k] * net.W2[k * NLE_H + j];
        const dz = dh * (1 - f.h[j] * f.h[j]);
        gb1[j] += dz; gW1[2 * j] += dz * x1; gW1[2 * j + 1] += dz * x2;
      }
    }
    nleStep++;
    const b1 = 0.9, b2 = 0.999, c1 = 1 - b1 ** nleStep, c2 = 1 - b2 ** nleStep;
    const upd = (p, g, m, v) => {
      for (let i = 0; i < p.length; i++) {
        m[i] = b1 * m[i] + (1 - b1) * g[i];
        v[i] = b2 * v[i] + (1 - b2) * g[i] * g[i];
        p[i] -= lr * (m[i] / c1) / (Math.sqrt(v[i] / c2) + 1e-8);
      }
    };
    upd(net.W1, gW1, net.mW1, net.vW1); upd(net.b1, gb1, net.mb1, net.vb1);
    upd(net.W2, gW2, net.mW2, net.vW2); upd(net.b2, gb2, net.mb2, net.vb2);
    nleTrHist.push(tot / B);
    nleValHist.push(nleEvalLoss(net, nleValData));
  }
  function resetNLE() {
    if (runningTab === 'nle') stopAnim();
    nleNet = mkNLE(); nleStep = 0; nleTrHist = []; nleValHist = []; nleRng = U.seededUniform(808);
    nleTrainStep();
    if (activeTab === 'nle') drawNLE();
  }
  const offNLE = document.createElement('canvas'); offNLE.width = offNLE.height = NLE_G;
  function drawNLE() {
    const priorKind = byId('nle-prior').value;
    const tr = nleTrHist[nleTrHist.length - 1] ?? 0, va = nleValHist[nleValHist.length - 1] ?? 0;
    byId('stat').innerHTML = `NLE step: <b>${nleStep}</b> · Train NLL: <b>${tr.toFixed(2)}</b> · Val NLL: <b style="color:var(--truth)">${va.toFixed(2)}</b> (floor = ${NLE_FLOOR.toFixed(2)})`;

    // Evaluate learned surrogate likelihood q_phi(x_obs | theta) * p(theta) on grid
    const dx = (X_MAX - X_MIN) / NLE_G, dy = (Y_MAX - Y_MIN) / NLE_G;
    const logP = new Float64Array(NLE_G * NLE_G);
    let maxL = -Infinity;
    for (let j = 0; j < NLE_G; j++) {
      const y = Y_MIN + (j + 0.5) * dy;
      for (let i = 0; i < NLE_G; i++) {
        const x = X_MIN + (i + 0.5) * dx;
        const f = nleFwd(nleNet, nleNormX(x), nleNormY(y));
        const vp = Math.exp(-2 * f.lsp), vc = Math.exp(-2 * f.lsc);
        let lp = -0.5 * ((OBS_GW.dp - f.mp) ** 2 * vp + (OBS_GW.dc - f.mc) ** 2 * vc) - f.lsp - f.lsc;
        if (priorKind === 'vol') lp += 2 * Math.log(y);
        else if (priorKind === 'em') lp += -0.5 * ((y - 40.5) / 2.4) ** 2;
        logP[j * NLE_G + i] = lp;
        if (lp > maxL) maxL = lp;
      }
    }
    const post = new Float64Array(NLE_G * NLE_G);
    let sum = 0;
    for (let k = 0; k < post.length; k++) { post[k] = Math.exp(logP[k] - maxL); sum += post[k]; }
    const norm = Math.max(1e-18, sum * dx * dy);
    for (let k = 0; k < post.length; k++) post[k] /= norm;
    const exactP = exactPosteriorGrid(NLE_G, priorKind);

    const [c1, W1, H1] = U.fitCanvas(byId('cL1'));
    const m = { left: 58, right: 16, top: 12, bottom: 46 };
    const pw = W1 - m.left - m.right, ph = H1 - m.top - m.bottom;
    const toX = x => m.left + ((x - X_MIN) / (X_MAX - X_MIN)) * pw;
    const toY = y => m.top + ph * (1 - (y - Y_MIN) / (Y_MAX - Y_MIN));
    const maxP = Math.max(...post, 1e-12);
    const table = U.heatColourTable('blueSeq');
    const octx = offNLE.getContext('2d'), img = octx.createImageData(NLE_G, NLE_G);
    for (let j = 0; j < NLE_G; j++) {
      for (let i = 0; i < NLE_G; i++) {
        const lv = Math.max(0, Math.min(255, Math.round(255 * Math.pow(post[(NLE_G - 1 - j) * NLE_G + i] / maxP, 0.55))));
        const idx = (j * NLE_G + i) * 4;
        img.data[idx] = table[lv * 3]; img.data[idx + 1] = table[lv * 3 + 1]; img.data[idx + 2] = table[lv * 3 + 2]; img.data[idx + 3] = 225;
      }
    }
    octx.putImageData(img, 0, 0);
    const fin1 = U.drawAxes(c1, m, W1, H1, toX, toY, [0.2, 0.4, 0.6, 0.8, 1.0], [20, 30, 40, 50, 60, 70], 'cos ι', 'd_L [Mpc]', { plainLabels: true });
    c1.save(); c1.beginPath(); c1.rect(m.left, m.top, pw, ph); c1.clip();
    c1.imageSmoothingEnabled = true;
    c1.drawImage(offNLE, m.left, m.top, pw, ph);
    drawHpdOutline(c1, exactP, NLE_G, X_MIN, X_MAX, Y_MIN, Y_MAX, toX, toY, U.cssColor('--ink'));
    drawStar(c1, toX(TRUE_CI), toY(TRUE_DL));
    c1.restore(); fin1();

    drawLossChart('cL2', nleTrHist, nleValHist, 'NLL', NLE_FLOOR, U.cssColor('--eq-green'), U.cssColor('--draw'));
  }

  // =========================================================================
  // TAB 4: Live NRE Binary Classifier Trainer — MLP D_omega(cos iota, d_L, s_+, s_x) + Train/Val BCE
  // =========================================================================
  const NRE_H = 30, NRE_G = 56;
  const nreNormSp = s => (s - 0.75) / 0.45;
  const nreNormSc = s => (s - 0.65) / 0.50;
  const sigmoid = z => (z >= 0 ? 1 / (1 + Math.exp(-z)) : Math.exp(z) / (1 + Math.exp(z)));

  const nreValData = (() => {
    const r = U.seededUniform(501), jnt = [];
    for (let k = 0; k < 180; k++) {
      const ci = X_MIN + (X_MAX - X_MIN) * r(), dL = Y_MIN + (Y_MAX - Y_MIN) * r();
      const [sp, sc] = fwdGW(ci, dL);
      jnt.push([nleNormX(ci), nleNormY(dL), nreNormSp(sp + SIG_P * U.standardNormal(r)), nreNormSc(sc + SIG_C * U.standardNormal(r))]);
    }
    const out = [];
    for (let k = 0; k < 180; k++) {
      out.push({ x: jnt[k], y: 1 });
      const sh = jnt[(k * 53 + 17) % 180];
      out.push({ x: [jnt[k][0], jnt[k][1], sh[2], sh[3]], y: 0 });
    }
    return out;
  })();

  let nreNet = null, nreStep = 0, nreTrHist = [], nreValHist = [], nreRng = U.seededUniform(909);
  let nreCI = 0.82, nreDL = 41.0, nreSurf = 'prob';
  const nreExactP = exactPosteriorGrid(NRE_G, 'flat');

  function mkNRE() {
    const r = U.seededUniform(717);
    const arr = (n, s = 0) => Float64Array.from({ length: n }, () => (s ? s * U.standardNormal(r) : 0));
    return {
      W1: arr(NRE_H * 4, 0.55), b1: arr(NRE_H, 0.15),
      W2: arr(NRE_H, 0.12), b2: Float64Array.from([0]),
      mW1: arr(NRE_H * 4), vW1: arr(NRE_H * 4), mb1: arr(NRE_H), vb1: arr(NRE_H),
      mW2: arr(NRE_H), vW2: arr(NRE_H), mb2: arr(1), vb2: arr(1),
    };
  }
  function nreFwd(net, x) {
    const h = new Float64Array(NRE_H);
    let logit = net.b2[0];
    for (let j = 0; j < NRE_H; j++) {
      const z = net.W1[4 * j] * x[0] + net.W1[4 * j + 1] * x[1] + net.W1[4 * j + 2] * x[2] + net.W1[4 * j + 3] * x[3] + net.b1[j];
      const hi = Math.tanh(z);
      h[j] = hi;
      logit += net.W2[j] * hi;
    }
    const prob = sigmoid(logit);
    return { h, logit, prob };
  }
  function nreValBCE(net) {
    let tot = 0;
    for (const item of nreValData) {
      const f = nreFwd(net, item.x);
      const p = Math.max(1e-7, Math.min(1 - 1e-7, f.prob));
      tot += item.y ? -Math.log(p) : -Math.log(1 - p);
    }
    return tot / nreValData.length;
  }
  function nreTrainStep() {
    const net = nreNet, lr = 0.016 / (1 + 0.0015 * nreStep), B = 100;
    // Generate B joint pairs and pair with B shuffled marginal pairs (2B samples total)
    const jnt = new Array(B);
    for (let n = 0; n < B; n++) {
      const ci = X_MIN + (X_MAX - X_MIN) * nreRng(), dL = Y_MIN + (Y_MAX - Y_MIN) * nreRng();
      const [sp, sc] = fwdGW(ci, dL);
      jnt[n] = [nleNormX(ci), nleNormY(dL), nreNormSp(sp + SIG_P * U.standardNormal(nreRng)), nreNormSc(sc + SIG_C * U.standardNormal(nreRng))];
    }
    const gW1 = new Float64Array(NRE_H * 4), gb1 = new Float64Array(NRE_H);
    const gW2 = new Float64Array(NRE_H), gb2 = new Float64Array(1);
    let tot = 0;
    const invN = 1 / (2 * B);
    for (let n = 0; n < B; n++) {
      const sh = jnt[(n + 1 + Math.floor(nreRng() * (B - 1))) % B];
      const pair = [
        { x: jnt[n], y: 1 },
        { x: [jnt[n][0], jnt[n][1], sh[2], sh[3]], y: 0 },
      ];
      for (const item of pair) {
        const f = nreFwd(net, item.x);
        const p = Math.max(1e-7, Math.min(1 - 1e-7, f.prob));
        tot += item.y ? -Math.log(p) : -Math.log(1 - p);
        const dl = (f.prob - item.y) * invN;
        gb2[0] += dl;
        for (let j = 0; j < NRE_H; j++) {
          gW2[j] += dl * f.h[j];
          const dz = dl * net.W2[j] * (1 - f.h[j] * f.h[j]);
          gb1[j] += dz;
          gW1[4 * j] += dz * item.x[0];
          gW1[4 * j + 1] += dz * item.x[1];
          gW1[4 * j + 2] += dz * item.x[2];
          gW1[4 * j + 3] += dz * item.x[3];
        }
      }
    }
    nreStep++;
    const b1 = 0.9, b2 = 0.999, c1 = 1 - b1 ** nreStep, c2 = 1 - b2 ** nreStep;
    const upd = (p, g, m, v) => {
      for (let i = 0; i < p.length; i++) {
        m[i] = b1 * m[i] + (1 - b1) * g[i];
        v[i] = b2 * v[i] + (1 - b2) * g[i] * g[i];
        p[i] -= lr * (m[i] / c1) / (Math.sqrt(v[i] / c2) + 1e-8);
      }
    };
    upd(net.W1, gW1, net.mW1, net.vW1); upd(net.b1, gb1, net.mb1, net.vb1);
    upd(net.W2, gW2, net.mW2, net.vW2); upd(net.b2, gb2, net.mb2, net.vb2);
    nreTrHist.push(tot * invN);
    nreValHist.push(nreValBCE(net));
  }
  function resetNRE() {
    if (runningTab === 'nre') stopAnim();
    nreNet = mkNRE(); nreStep = 0; nreTrHist = []; nreValHist = []; nreRng = U.seededUniform(909);
    nreTrainStep();
    if (activeTab === 'nre') drawNRE();
  }
  const offNRE = document.createElement('canvas'); offNRE.width = offNRE.height = NRE_G;
  function drawNRE() {
    const xObsSp = nreNormSp(OBS_GW.dp), xObsSc = nreNormSc(OBS_GW.dc);
    const probe = nreFwd(nreNet, [nleNormX(nreCI), nleNormY(nreDL), xObsSp, xObsSc]);
    const tr = nreTrHist[nreTrHist.length - 1] ?? 0.693, va = nreValHist[nreValHist.length - 1] ?? 0.693;
    byId('stat').innerHTML = `NRE step: <b>${nreStep}</b> · BCE: <b>${tr.toFixed(3)}</b> / Val <b style="color:var(--truth)">${va.toFixed(3)}</b> · At probe: <i>D</i><sub>ω</sub> = <b>${probe.prob.toFixed(3)}</b>, ln <i>r</i><sub>ω</sub> = <b>${probe.logit.toFixed(2)}</b>`;

    const dx = (X_MAX - X_MIN) / NRE_G, dy = (Y_MAX - Y_MIN) / NRE_G;
    const probs = new Float64Array(NRE_G * NRE_G), logits = new Float64Array(NRE_G * NRE_G);
    let maxLogit = -Infinity;
    for (let j = 0; j < NRE_G; j++) {
      const y = Y_MIN + (j + 0.5) * dy;
      for (let i = 0; i < NRE_G; i++) {
        const x = X_MIN + (i + 0.5) * dx;
        const f = nreFwd(nreNet, [nleNormX(x), nleNormY(y), xObsSp, xObsSc]);
        probs[j * NRE_G + i] = f.prob;
        logits[j * NRE_G + i] = f.logit;
        if (f.logit > maxLogit) maxLogit = f.logit;
      }
    }
    let surf = probs, maxS = 1.0;
    if (nreSurf === 'post') {
      const post = new Float64Array(NRE_G * NRE_G);
      let sum = 0;
      for (let k = 0; k < post.length; k++) { post[k] = Math.exp(logits[k] - maxLogit); sum += post[k]; }
      const norm = Math.max(1e-18, sum * dx * dy);
      for (let k = 0; k < post.length; k++) post[k] /= norm;
      surf = post; maxS = Math.max(...post, 1e-12);
    }

    const [c1, W1, H1] = U.fitCanvas(byId('cN1'));
    const m = { left: 58, right: 16, top: 12, bottom: 46 };
    const pw = W1 - m.left - m.right, ph = H1 - m.top - m.bottom;
    const toX = x => m.left + ((x - X_MIN) / (X_MAX - X_MIN)) * pw;
    const toY = y => m.top + ph * (1 - (y - Y_MIN) / (Y_MAX - Y_MIN));
    const table = U.heatColourTable(nreSurf === 'prob' ? 'sequential' : 'blueSeq');
    const octx = offNRE.getContext('2d'), img = octx.createImageData(NRE_G, NRE_G);
    for (let j = 0; j < NRE_G; j++) {
      for (let i = 0; i < NRE_G; i++) {
        const val = surf[(NRE_G - 1 - j) * NRE_G + i] / maxS;
        const lv = Math.max(0, Math.min(255, Math.round(255 * Math.pow(val, nreSurf === 'prob' ? 0.85 : 0.55))));
        const idx = (j * NRE_G + i) * 4;
        img.data[idx] = table[lv * 3]; img.data[idx + 1] = table[lv * 3 + 1]; img.data[idx + 2] = table[lv * 3 + 2]; img.data[idx + 3] = 225;
      }
    }
    octx.putImageData(img, 0, 0);
    const fin1 = U.drawAxes(c1, m, W1, H1, toX, toY, [0.2, 0.4, 0.6, 0.8, 1.0], [20, 30, 40, 50, 60, 70], 'cos ι', 'd_L [Mpc]', { plainLabels: true });
    c1.save(); c1.beginPath(); c1.rect(m.left, m.top, pw, ph); c1.clip();
    c1.imageSmoothingEnabled = true;
    c1.drawImage(offNRE, m.left, m.top, pw, ph);
    drawHpdOutline(c1, nreExactP, NRE_G, X_MIN, X_MAX, Y_MIN, Y_MAX, toX, toY, U.cssColor('--ink'));
    // Crosshair at probed theta
    const px = toX(nreCI), py = toY(nreDL);
    c1.strokeStyle = U.cssColor('--truth'); c1.lineWidth = 2.4;
    c1.beginPath(); c1.moveTo(px - 8, py); c1.lineTo(px + 8, py); c1.moveTo(px, py - 8); c1.lineTo(px, py + 8); c1.stroke();
    c1.restore(); fin1();

    byId('ncap').innerHTML = nreSurf === 'prob'
      ? 'Trained Classifier <i>D</i><sub>ω</sub>(cos ι, <i>d</i><sub>L</sub>, <b>x</b><sub>obs</sub>) ∈ [0, 1]'
      : 'Bayes-Rule NRE Posterior <i>p</i>(<b>θ</b>) <i>r</i><sub>ω</sub>(<b>θ</b>, <b>x</b><sub>obs</sub>)';

    drawLossChart('cN2', nreTrHist, nreValHist, 'BCE', Math.LN2, U.cssColor('--ink'), U.cssColor('--mag'));
  }

  // =========================================================================
  // Unified Animation Loop & Control Bindings
  // =========================================================================
  function animLoop() {
    if (!runningTab || runningTab !== activeTab || byId('app').closest('.slide').hidden) { stopAnim(); return; }
    if (runningTab === 'flow') {
      for (let k = 0; k < 4; k++) flowTrainStep();
      drawFlow();
      if (flStep >= 420) { stopAnim(); return; }
    } else if (runningTab === 'nle') {
      for (let k = 0; k < 5; k++) nleTrainStep();
      drawNLE();
      if (nleStep >= 500) { stopAnim(); return; }
    } else if (runningTab === 'nre') {
      for (let k = 0; k < 6; k++) nreTrainStep();
      drawNRE();
      if (nreStep >= 600) { stopAnim(); return; }
    }
    animRaf = requestAnimationFrame(animLoop);
  }
  function toggleTrain(tab, btnId, idleLabel) {
    if (runningTab === tab) { stopAnim(); return; }
    stopAnim();
    runningTab = tab;
    byId(btnId).textContent = '⏸ Pause';
    animRaf = requestAnimationFrame(animLoop);
  }

  // Build controls
  for (const g of ['slice1', 'slice2']) {
    byId('g-' + g).innerHTML = Object.entries(S).filter(([, o]) => o.g === g).map(([k, o]) =>
      `<label class="sl"><span class="lab">${o.l}</span><output id="sbm-o-${k}">${U.formatNumber(o.v)}</output>` +
      `<input type="range" id="sbm-r-${k}" min="${o.min}" max="${o.max}" step="${o.step}" value="${o.v}"></label>`
    ).join('');
  }
  for (const [k, o] of Object.entries(S)) {
    byId('r-' + k).addEventListener('input', () => { o.v = +byId('r-' + k).value; byId('o-' + k).textContent = U.formatNumber(o.v); render(); });
  }
  byId('sl-seed').addEventListener('click', () => { slSeed += 17; slPool = null; render(); });
  byId('sl-reset').addEventListener('click', () => {
    S.xobs.v = 2.35; S.eps.v = 0.24; S.npool.v = 2200; slSeed = 42; slPool = null;
    for (const [k, o] of Object.entries(S)) { byId('r-' + k).value = o.v; byId('o-' + k).textContent = U.formatNumber(o.v); }
    render();
  });

  // Flow controls
  byId('g-flow').innerHTML =
    `<label class="sl"><span class="lab">GW banana curvature \\(b\\)</span><output id="sbm-o-curv">0.55</output>` +
    `<input type="range" id="sbm-r-curv" min="0" max="0.85" step="0.05" value="0.55"></label>`;
  byId('r-curv').addEventListener('input', () => { flCurv = +byId('r-curv').value; byId('o-curv').textContent = flCurv.toFixed(2); refreshFlowTarget(); render(); });
  byId('fl-train').addEventListener('click', () => toggleTrain('flow', 'fl-train', '▶ Train NPE'));
  byId('fl-step').addEventListener('click', () => { for (let k = 0; k < 30; k++) flowTrainStep(); render(); });
  byId('fl-reset').addEventListener('click', resetFlow);

  // NLE controls
  byId('nle-train').addEventListener('click', () => toggleTrain('nle', 'nle-train', '▶ Train NLE'));
  byId('nle-step').addEventListener('click', () => { for (let k = 0; k < 40; k++) nleTrainStep(); render(); });
  byId('nle-reset').addEventListener('click', resetNLE);
  byId('nle-prior').addEventListener('change', render);

  // NRE controls
  byId('g-nre').innerHTML =
    `<label class="sl"><span class="lab">Probed \\(\\cos\\iota\\)</span><output id="sbm-o-nci">0.82</output>` +
    `<input type="range" id="sbm-r-nci" min="0.08" max="0.98" step="0.02" value="0.82"></label>` +
    `<label class="sl"><span class="lab">Probed \\(d_L\\ [\\mathrm{Mpc}]\\)</span><output id="sbm-o-ndl">41</output>` +
    `<input type="range" id="sbm-r-ndl" min="16" max="70" step="1" value="41"></label>`;
  byId('r-nci').addEventListener('input', () => { nreCI = +byId('r-nci').value; byId('o-nci').textContent = nreCI.toFixed(2); render(); });
  byId('r-ndl').addEventListener('input', () => { nreDL = +byId('r-ndl').value; byId('o-ndl').textContent = nreDL.toFixed(0); render(); });
  byId('nre-train').addEventListener('click', () => toggleTrain('nre', 'nre-train', '▶ Train NRE'));
  byId('nre-step').addEventListener('click', () => { for (let k = 0; k < 50; k++) nreTrainStep(); render(); });
  byId('nre-reset').addEventListener('click', resetNRE);
  byId('nre-surf').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    nreSurf = b.dataset.surf;
    for (const x of byId('nre-surf').children) x.setAttribute('aria-pressed', String(x === b));
    render();
  });

  function setTab(t) {
    activeTab = t;
    stopAnim();
    for (const b of byId('tabs').children) b.setAttribute('aria-pressed', String(b.dataset.tab === t));
    for (const k of ['slice', 'flow', 'nle', 'nre']) {
      byId('ctl-' + k).hidden = k !== t;
      byId('pan-' + k).hidden = k !== t;
    }
    render();
  }
  byId('tabs').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    setTab(b.dataset.tab);
  });

  function render() {
    if (byId('app').closest('.slide').hidden) return;
    if (activeTab === 'slice') drawSlice();
    else if (activeTab === 'flow') drawFlow();
    else if (activeTab === 'nle') drawNLE();
    else drawNRE();
  }

  const ro = new ResizeObserver(() => render());
  ['fS1', 'fS2', 'fF0', 'fF1', 'fF2', 'fF3', 'fF4', 'fFLoss', 'fL1', 'fL2', 'fN1', 'fN2'].forEach(id => ro.observe(byId(id)));
  document.addEventListener('deck:change', () => { if (byId('app').closest('.slide').hidden) stopAnim(); else render(); });
  new MutationObserver(() => render()).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  resetFlow();
  resetNLE();
  resetNRE();
  setTab('flow');
  U.typeset([byId('app')]);
})();
