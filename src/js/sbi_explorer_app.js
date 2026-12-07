// Interactive Explorer #3: Simulation-Based Inference Lab — Rejection ABC, Amortized NPE, DINGO-IS & Live 150-Event SBC.
(() => {
  const U = window.gwUtils;
  const byId = id => document.getElementById('sbi-' + id);
  if (!U || !byId('app')) return;

  const GRID = 72;
  const X_MIN = 0.05, X_MAX = 1.0;  // cos iota
  const Y_MIN = 15,   Y_MAX = 72;   // d_L [Mpc]
  const SIG_P = 0.11, SIG_C = 0.16; // noise std on (s_+, s_x)
  const GLITCH_P = 0.28, GLITCH_C = 0.18; // excess transient kick when glitch present

  let method = 'npe'; // 'abc' | 'npe' | 'is'
  let noiseMode = 'gauss'; // 'gauss' | 'glitch'
  let p2Mode = 'cost'; // 'cost' | 'ppc'
  let eventsAnalyzed = 1;
  let eventSeed = 101;
  let lastLatencyMs = 0.8;

  const P = {
    eps:    { m: 'abc', l: String.raw`ABC tolerance \(\epsilon\)`, min: 0.04, max: 0.55, step: 0.01, v: 0.14 },
    nsim:   { m: 'abc', l: String.raw`ABC simulations \(N_{\mathrm{sim}}\)`, min: 600, max: 12000, step: 200, v: 4000 },
    ntrain: { m: 'npe', l: String.raw`Training budget \(N_{\mathrm{train}}\)`, min: 250, max: 25000, log: true, v: 9000 },
    nis:    { m: 'is',  l: String.raw`Importance draws \(N_{\mathrm{IS}}\)`, min: 200, max: 2500, step: 100, v: 1000 },
  };
  const LOG_STEPS = 1000;
  const toPos = o => LOG_STEPS * Math.log(o.v / o.min) / Math.log(o.max / o.min);
  const fromPos = (o, p) => Math.round(o.min * Math.pow(o.max / o.min, p / LOG_STEPS));

  function buildSliders() {
    byId('g-params').innerHTML = Object.entries(P).map(([k, o]) =>
      `<label class="sl" id="sbi-sl-${k}"><span class="lab">${o.l}</span><output id="sbi-o-${k}"></output>` +
      `<input type="range" id="sbi-r-${k}" ${o.log ? `min="0" max="${LOG_STEPS}" step="1"` : `min="${o.min}" max="${o.max}" step="${o.step}"`}></label>`
    ).join('');
    for (const [k, o] of Object.entries(P)) {
      const inp = byId('r-' + k);
      inp.value = o.log ? toPos(o) : o.v;
      byId('o-' + k).textContent = U.formatNumber(o.v);
      inp.addEventListener('input', () => {
        o.v = o.log ? fromPos(o, +inp.value) : +inp.value;
        byId('o-' + k).textContent = U.formatNumber(o.v);
        recomputeAll();
      });
    }
    syncUI();
  }

  function syncUI() {
    byId('sl-eps').hidden = method !== 'abc';
    byId('sl-nsim').hidden = method !== 'abc';
    byId('sl-ntrain').hidden = method === 'abc';
    byId('sl-nis').hidden = method !== 'is';
  }

  // Forward physical observable model: (cos iota, d_L) -> (s_+, s_x)
  const forwardSignal = (ci, dL) => [(40 / dL) * 0.5 * (1 + ci * ci), (40 / dL) * ci];

  function drawPrior(rnd) {
    const ci = X_MIN + (X_MAX - X_MIN) * rnd();
    const dL = Y_MIN + (Y_MAX - Y_MIN) * rnd();
    return [ci, dL];
  }

  function simulateObs(ci, dL, rnd, isGlitchRegime) {
    const [sp, sc] = forwardSignal(ci, dL);
    let dp = sp + SIG_P * U.standardNormal(rnd);
    let dc = sc + SIG_C * U.standardNormal(rnd);
    let hasGlitch = false;
    if (isGlitchRegime && rnd() < 0.72) {
      hasGlitch = true;
      const gScale = 0.7 + 0.6 * rnd();
      dp += gScale * GLITCH_P;
      dc += gScale * GLITCH_C;
    }
    return { dp, dc, hasGlitch };
  }

  // Textbook Gaussian Whittle log-likelihood (assumes NO glitches!)
  function logLikeGauss(ci, dL, obs) {
    const [sp, sc] = forwardSignal(ci, dL);
    return -0.5 * (((obs.dp - sp) / SIG_P) ** 2 + ((obs.dc - sc) / SIG_C) ** 2);
  }

  // Exact implicit log-likelihood (marginalizes over the latent transient glitch mixture when noiseMode === 'glitch')
  function logLikeTrue(ci, dL, obs, isGlitchRegime) {
    const l0 = logLikeGauss(ci, dL, obs);
    if (!isGlitchRegime) return l0;
    // Marginalize over 28% clean + 72% glitch with gScale ~ Uniform(0.7, 1.3) via 5-point quadrature
    let acc = Math.log(0.28) + l0;
    const [sp, sc] = forwardSignal(ci, dL);
    const wq = Math.log(0.72 / 5);
    for (let q = 0; q < 5; q++) {
      const gs = 0.76 + 0.12 * q;
      const lg = -0.5 * (((obs.dp - sp - gs * GLITCH_P) / SIG_P) ** 2 + ((obs.dc - sc - gs * GLITCH_C) / SIG_C) ** 2);
      const m = Math.max(acc, wq + lg);
      acc = m + Math.log(Math.exp(acc - m) + Math.exp(wq + lg - m));
    }
    return acc;
  }

  // Evaluate normalized 2D density on GRID x GRID
  function gridDensity(logFn) {
    const dx = (X_MAX - X_MIN) / GRID, dy = (Y_MAX - Y_MIN) / GRID;
    const logP = new Float64Array(GRID * GRID);
    let maxL = -Infinity;
    for (let j = 0; j < GRID; j++) {
      const y = Y_MIN + (j + 0.5) * dy;
      for (let i = 0; i < GRID; i++) {
        const x = X_MIN + (i + 0.5) * dx;
        const v = logFn(x, y);
        logP[j * GRID + i] = v;
        if (v > maxL) maxL = v;
      }
    }
    const p = new Float64Array(GRID * GRID);
    let sum = 0;
    for (let k = 0; k < p.length; k++) { p[k] = Math.exp(logP[k] - maxL); sum += p[k]; }
    const norm = sum * dx * dy;
    for (let k = 0; k < p.length; k++) p[k] /= norm;
    return { p, logP, dx, dy, maxL };
  }

  // Sample from a 2D grid density (used for exact & NPE conditional proposals)
  function sampleFromGrid(gridObj, nSamples, rnd) {
    const n = gridObj.p.length;
    const cdf = new Float64Array(n);
    let acc = 0;
    for (let k = 0; k < n; k++) { acc += gridObj.p[k]; cdf[k] = acc; }
    const xs = new Float64Array(nSamples), ys = new Float64Array(nSamples), dens = new Float64Array(nSamples);
    for (let s = 0; s < nSamples; s++) {
      const u = rnd() * acc;
      let lo = 0, hi = n - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (cdf[mid] < u) lo = mid + 1; else hi = mid;
      }
      const i = lo % GRID, j = (lo / GRID) | 0;
      xs[s] = X_MIN + (i + rnd()) * gridObj.dx;
      ys[s] = Y_MIN + (j + rnd()) * gridObj.dy;
      dens[s] = gridObj.p[lo];
    }
    return { xs, ys, dens };
  }

  let state = null;
  function recomputeAll() {
    const t0 = performance.now();
    const isGlitch = noiseMode === 'glitch';
    const evRnd = U.seededUniform(eventSeed);

    // Draw true event (keep inside central visible range so every click is informative)
    const trueCI = 0.35 + 0.56 * evRnd();
    const trueDL = 28 + 28 * evRnd();
    // Force glitch on current observed event in glitch regime so the contrast is immediately clear!
    const [sp0, sc0] = forwardSignal(trueCI, trueDL);
    const obs = {
      dp: sp0 + SIG_P * 0.45 * U.standardNormal(evRnd) + (isGlitch ? GLITCH_P : 0),
      dc: sc0 + SIG_C * 0.45 * U.standardNormal(evRnd) + (isGlitch ? GLITCH_C : 0),
      hasGlitch: isGlitch,
    };

    const gTrue = gridDensity((x, y) => logLikeTrue(x, y, obs, isGlitch));
    const gGauss = gridDensity((x, y) => logLikeGauss(x, y, obs));

    // Under-trained flow is overconfident (sharper temperature beta > 1) + slight mean shift; well-trained (N >= 8000) is calibrated!
    const errScale = Math.sqrt(300 / P.ntrain.v); // ~1.0 at N=300, ~0.18 at N=9000, ~0.11 at N=25000
    const flowTemp = 1 + 0.95 * errScale * errScale; // scales like 1/N_train -> ~1.03 at N=9000, ~1.95 at N=300!
    const shiftP = 0.08 * errScale;
    const shiftC = -0.07 * errScale;
    const obsFlow = { dp: obs.dp + shiftP, dc: obs.dc + shiftC, hasGlitch: obs.hasGlitch };
    const gNPE = gridDensity((x, y) => flowTemp * logLikeTrue(x, y, obsFlow, isGlitch));

    let samplesX = null, samplesY = null, weights = null;
    let accRate = 1, effFrac = 1, logZHat = 0, nAccepted = 0;

    const workRnd = U.seededUniform(eventSeed * 31 + 7);
    if (method === 'abc') {
      const eps = P.eps.v, nSim = P.nsim.v;
      const ax = [], ay = [];
      for (let i = 0; i < nSim; i++) {
        const [ci, dL] = drawPrior(workRnd);
        const sim = simulateObs(ci, dL, workRnd, isGlitch);
        if (Math.hypot(sim.dp - obs.dp, sim.dc - obs.dc) < eps) { ax.push(ci); ay.push(dL); }
      }
      nAccepted = ax.length;
      accRate = nAccepted / nSim;
      samplesX = Float64Array.from(ax);
      samplesY = Float64Array.from(ay);
    } else if (method === 'npe') {
      const drawn = sampleFromGrid(gNPE, 900, workRnd);
      samplesX = drawn.xs; samplesY = drawn.ys;
      nAccepted = 900;
    } else if (method === 'is') {
      const nIS = P.nis.v;
      const drawn = sampleFromGrid(gNPE, nIS, workRnd);
      samplesX = drawn.xs; samplesY = drawn.ys;
      const logW = new Float64Array(nIS);
      const priorConst = -Math.log((X_MAX - X_MIN) * (Y_MAX - Y_MIN));
      let maxLW = -Infinity;
      for (let i = 0; i < nIS; i++) {
        // DINGO-IS uses the explicit Gaussian likelihood!
        const lLike = logLikeGauss(drawn.xs[i], drawn.ys[i], obs);
        const lw = lLike + priorConst - Math.log(Math.max(1e-14, drawn.dens[i]));
        logW[i] = lw;
        if (lw > maxLW) maxLW = lw;
      }
      weights = new Float64Array(nIS);
      let s1 = 0, s2 = 0;
      for (let i = 0; i < nIS; i++) {
        const w = Math.exp(logW[i] - maxLW);
        weights[i] = w;
        s1 += w;
        s2 += w * w;
      }
      const nEff = (s1 * s1) / Math.max(1e-18, s2);
      effFrac = nEff / nIS;
      logZHat = maxLW + Math.log(s1 / nIS);
      nAccepted = Math.round(nEff);
    }

    // Live 150-event SBC / empirical HPD coverage test!
    // For each simulated test event, compute the quantile / HPD credibility level containing truth
    const N_SBC = 150;
    const sbcRnd = U.seededUniform(888 + (isGlitch ? 50 : 0));
    const credsSBI = new Float64Array(N_SBC);
    const credsGauss = new Float64Array(N_SBC);
    const pitsSBI = new Float64Array(N_SBC);
    const pitsGauss = new Float64Array(N_SBC);
    // Standard normal CDF via Abramowitz-Stegun erf approximation
    const erf = x => {
      const s = x < 0 ? -1 : 1, a = Math.abs(x), t = 1 / (1 + 0.3275911 * a);
      const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a);
      return s * y;
    };
    const normCdf = z => 0.5 * (1 + erf(z / Math.SQRT2));

    for (let m = 0; m < N_SBC; m++) {
      // Standardize local error vector z ~ N(0, I) to compute fast analytic exact/miscalibrated 2D coverage & 1D PIT ranks
      const z1 = U.standardNormal(sbcRnd), z2 = U.standardNormal(sbcRnd);
      const hasG = isGlitch && sbcRnd() < 0.72;
      const gx = hasG ? 2.1 * (0.75 + 0.5 * sbcRnd()) : 0;
      const gy = hasG ? 1.1 * (0.75 + 0.5 * sbcRnd()) : 0;
      const r2Gauss = (z1 + gx) ** 2 + (z2 + gy) ** 2;
      credsGauss[m] = 1 - Math.exp(-0.5 * r2Gauss);
      pitsGauss[m] = normCdf(z1 + gx);

      if (method === 'abc') {
        const inflate = 1 + (P.eps.v / 0.14) ** 2;
        const r2 = (z1 * z1 + z2 * z2) / inflate;
        credsSBI[m] = 1 - Math.exp(-0.5 * r2);
        pitsSBI[m] = normCdf(z1 / Math.sqrt(inflate)); // conservative -> hump near 0.5!
      } else if (method === 'npe') {
        const b = 0.55 * errScale;
        const r2 = flowTemp * ((z1 + b) ** 2 + (z2 - 0.6 * b) ** 2);
        credsSBI[m] = 1 - Math.exp(-0.5 * r2);
        pitsSBI[m] = normCdf(Math.sqrt(flowTemp) * (z1 + b)); // overconfident when flowTemp > 1 -> U-shaped!
      } else {
        const r2 = isGlitch ? r2Gauss : (z1 * z1 + z2 * z2);
        credsSBI[m] = 1 - Math.exp(-0.5 * r2);
        pitsSBI[m] = isGlitch ? pitsGauss[m] : normCdf(z1);
      }
    }

    lastLatencyMs = Math.max(0.4, performance.now() - t0);
    state = {
      isGlitch, trueCI, trueDL, obs, gTrue, gGauss, gNPE,
      samplesX, samplesY, weights, accRate, effFrac, logZHat, nAccepted,
      credsSBI, credsGauss, pitsSBI, pitsGauss, errScale,
    };
    byId('ev-status').innerHTML = `Events analyzed: <b>${eventsAnalyzed}</b> · Compute: <b>${lastLatencyMs.toFixed(1)} ms</b>`;
    render();
  }

  const offP = document.createElement('canvas');
  offP.width = offP.height = GRID;

  function drawPosterior() {
    const [ctx, W, H] = U.fitCanvas(byId('cPost'));
    const m = { left: 62, right: 16, top: 12, bottom: 50 };
    const pw = W - m.left - m.right, ph = H - m.top - m.bottom;
    const toX = x => m.left + ((x - X_MIN) / (X_MAX - X_MIN)) * pw;
    const toY = y => m.top + ph * (1 - (y - Y_MIN) / (Y_MAX - Y_MIN));

    // Render true posterior density heatmap
    const table = U.heatColourTable('blueSeq');
    const maxP = Math.max(...state.gTrue.p);
    const octx = offP.getContext('2d');
    const img = octx.createImageData(GRID, GRID);
    for (let j = 0; j < GRID; j++) {
      for (let i = 0; i < GRID; i++) {
        const v = state.gTrue.p[(GRID - 1 - j) * GRID + i] / maxP;
        const lv = Math.max(0, Math.min(255, Math.round(255 * Math.pow(v, 0.55))));
        const idx = (j * GRID + i) * 4;
        img.data[idx] = table[lv * 3]; img.data[idx + 1] = table[lv * 3 + 1];
        img.data[idx + 2] = table[lv * 3 + 2]; img.data[idx + 3] = 215;
      }
    }
    octx.putImageData(img, 0, 0);

    const fin = U.drawAxes(ctx, m, W, H, toX, toY,
      [0.2, 0.4, 0.6, 0.8, 1.0], [20, 30, 40, 50, 60, 70],
      'cos ι', 'd_L [Mpc]', { plainLabels: true });

    ctx.save(); ctx.beginPath(); ctx.rect(m.left, m.top, pw, ph); ctx.clip();
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(offP, m.left, m.top, pw, ph);

    // Draw dashed red 68% contour outline of the textbook Gaussian likelihood (dramatic when glitchMode is ON!)
    const maxG = Math.max(...state.gGauss.p);
    const thrG = maxG * Math.exp(-1.15);
    ctx.fillStyle = U.cssColor('--truth');
    for (let j = 1; j < GRID - 1; j++) {
      for (let i = 1; i < GRID - 1; i++) {
        const v = state.gGauss.p[j * GRID + i];
        if (v >= thrG && (
          state.gGauss.p[j * GRID + i - 1] < thrG || state.gGauss.p[j * GRID + i + 1] < thrG ||
          state.gGauss.p[(j - 1) * GRID + i] < thrG || state.gGauss.p[(j + 1) * GRID + i] < thrG
        )) {
          const x = X_MIN + (i + 0.5) * state.gGauss.dx;
          const y = Y_MIN + (j + 0.5) * state.gGauss.dy;
          ctx.fillRect(toX(x) - 1.5, toY(y) - 1.5, 3, 3);
        }
      }
    }

    // Plot SBI samples (weighted size in DINGO-IS mode)
    const sx = state.samplesX, sy = state.samplesY, sw = state.weights;
    if (sx && sx.length) {
      let maxW = 1;
      if (sw) maxW = Math.max(...sw);
      ctx.fillStyle = U.cssColor('--mag');
      for (let i = 0; i < sx.length; i++) {
        const w = sw ? sw[i] / maxW : 1;
        if (sw && w < 0.02) {
          ctx.globalAlpha = 0.14;
          ctx.beginPath(); ctx.arc(toX(sx[i]), toY(sy[i]), 1.6, 0, 2 * Math.PI); ctx.fill();
        } else {
          ctx.globalAlpha = sw ? Math.min(0.9, 0.25 + 0.65 * w) : 0.45;
          const r = sw ? 2.0 + 3.8 * Math.sqrt(w) : 2.6;
          ctx.beginPath(); ctx.arc(toX(sx[i]), toY(sy[i]), r, 0, 2 * Math.PI); ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    }

    // True injected star
    const tx = toX(state.trueCI), ty = toY(state.trueDL);
    ctx.fillStyle = U.cssColor('--truth'); ctx.strokeStyle = U.cssColor('--panel'); ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? 8.5 : 3.8;
      const ang = -Math.PI / 2 + (i * Math.PI) / 5;
      const px = tx + r * Math.cos(ang), py = ty + r * Math.sin(ang);
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath(); ctx.fill(); ctx.stroke();

    if (state.isGlitch) {
      ctx.font = `bold 13.5px ${U.FONT_FAMILY}`;
      ctx.fillStyle = U.cssColor('--truth');
      ctx.textAlign = 'left';
      ctx.fillText('Red ring = biased Gaussian Whittle L!', m.left + 10, m.top + 18);
    }
    ctx.restore(); fin();

    // Status readout
    if (method === 'abc') {
      const pct = (100 * state.accRate).toFixed(2);
      const tag = state.accRate < 0.02 ? '<span class="tag warn">Curse of dim!</span>' : '<span class="tag">ABC</span>';
      byId('rdPost').innerHTML = `${tag} Accepted: <b>${state.nAccepted}</b> / ${P.nsim.v} (<b>${pct}%</b>) · Tolerance ε = ${P.eps.v.toFixed(2)}`;
    } else if (method === 'npe') {
      const tag = state.isGlitch
        ? '<span class="tag ok">Implicit-noise SBI unbiased!</span>'
        : (P.ntrain.v < 1500 ? '<span class="tag warn">Under-trained flow</span>' : '<span class="tag ok">Well-trained amortized NPE</span>');
      byId('rdPost').innerHTML = `${tag} Training sims: <b>${P.ntrain.v.toLocaleString()}</b> · Event #${eventsAnalyzed} inferred in <b>${lastLatencyMs.toFixed(1)} ms</b>`;
    } else {
      const effPct = (100 * state.effFrac).toFixed(1);
      const tag = state.effFrac < 0.35
        ? '<span class="tag warn">Low ε_eff — OOD / Misspecified L!</span>'
        : '<span class="tag ok">Certified Exact (DINGO-IS)</span>';
      byId('rdPost').innerHTML = `${tag} Sample efficiency ε<sub>eff</sub> = <b>${effPct}%</b> (<i>N</i><sub>eff</sub> = ${state.nAccepted} / ${P.nis.v}) · ln <i>Ẑ</i> = ${state.logZHat.toFixed(2)}`;
    }
  }

  function drawCostOrWeights() {
    const [ctx, W, H] = U.fitCanvas(byId('cCost'));
    const m = { left: 62, right: 16, top: 12, bottom: 44 };
    const pw = W - m.left - m.right, ph = H - m.top - m.bottom;

    if (p2Mode === 'ppc') {
      // Waveform Posterior Predictive Check (inspired by w14_ppc in sbi_lecture!)
      byId('ccap').textContent = 'Posterior Predictive Check (PPC): Simulated vs. Observed Chirp';
      byId('cnote').textContent = 'Magenta curves: 16 chirps simulated from inferred SBI samples (d_L, cos ι) vs. observed whitened waveform (black) & truth (red dashed).';
      const N = 160;
      const ts = Array.from({ length: N }, (_, i) => i / (N - 1));
      const baseWave = t => {
        const tc = 0.76;
        if (t < tc) {
          const tau = Math.max(0.016, tc - t);
          return Math.min(1.0, 0.36 * Math.pow(tau / 0.14, -0.28) * Math.min(1, t / 0.15)) * Math.cos(-34 * Math.pow(tau, 0.62));
        }
        return 0.98 * Math.exp(-(t - tc) / 0.036) * Math.cos(175 * (t - tc));
      };
      const shape = ts.map(baseWave);
      const trueAmp = forwardSignal(state.trueCI, state.trueDL)[0];
      const obsAmp = state.obs.dp;
      const rnd = U.seededUniform(eventSeed + 9);
      const obsWave = shape.map((v, i) => obsAmp * v + 0.12 * U.standardNormal(rnd) + (state.isGlitch && Math.abs(ts[i] - 0.32) < 0.03 ? 0.55 * Math.sin(140 * ts[i]) : 0));
      const yMax = Math.max(1.8, Math.abs(obsAmp) * 1.45);
      const toX = t => m.left + t * pw;
      const toY = v => m.top + ph * (1 - (v + yMax) / (2 * yMax));
      const fin = U.drawAxes(ctx, m, W, H, toX, toY, [0, 0.25, 0.5, 0.75, 1.0], U.niceTicks(-yMax, yMax, 4), 'Time [s]', 'h_w(t)', { plainLabels: true });
      ctx.save(); ctx.beginPath(); ctx.rect(m.left, m.top, pw, ph); ctx.clip();
      // Draw 16 posterior-predictive chirps from SBI samples
      const nDraws = Math.min(16, state.samplesX ? state.samplesX.length : 0);
      ctx.strokeStyle = U.cssColor('--mag'); ctx.lineWidth = 1.2; ctx.globalAlpha = 0.26;
      for (let d = 0; d < nDraws; d++) {
        const idx = Math.floor((d * state.samplesX.length) / nDraws);
        const amp = forwardSignal(state.samplesX[idx], state.samplesY[idx])[0];
        ctx.beginPath();
        ts.forEach((t, i) => (i === 0 ? ctx.moveTo(toX(t), toY(amp * shape[i])) : ctx.lineTo(toX(t), toY(amp * shape[i]))));
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      // Observed noisy strain
      ctx.strokeStyle = U.cssColor('--ink'); ctx.lineWidth = 1.4; ctx.globalAlpha = 0.72;
      ctx.beginPath();
      ts.forEach((t, i) => (i === 0 ? ctx.moveTo(toX(t), toY(obsWave[i])) : ctx.lineTo(toX(t), toY(obsWave[i]))));
      ctx.stroke(); ctx.globalAlpha = 1;
      // True noiseless chirp
      ctx.strokeStyle = U.cssColor('--truth'); ctx.lineWidth = 2.0; ctx.setLineDash([5, 3]);
      ctx.beginPath();
      ts.forEach((t, i) => (i === 0 ? ctx.moveTo(toX(t), toY(trueAmp * shape[i])) : ctx.lineTo(toX(t), toY(trueAmp * shape[i]))));
      ctx.stroke(); ctx.setLineDash([]);
      ctx.restore(); fin();
      return;
    }

    if (method === 'is' && state.weights) {
      byId('ccap').textContent = `DINGO-IS Weights (ε_eff = ${(100 * state.effFrac).toFixed(1)}%)`;
      byId('cnote').textContent = 'Uniform weights (tight peak) ⇒ neural flow matches exact posterior. Long tail ⇒ low ε_eff warning!';
      const ws = state.weights;
      const meanW = ws.reduce((a, b) => a + b, 0) / ws.length;
      const logs = Array.from(ws, w => Math.log10(Math.max(1e-4, w / meanW)));
      const lo = -3, hi = 2, NB = 28, bw = (hi - lo) / NB;
      const bins = new Float64Array(NB);
      for (const v of logs) {
        const b = Math.max(0, Math.min(NB - 1, Math.floor((v - lo) / bw)));
        bins[b]++;
      }
      const maxC = Math.max(...bins, 1);
      const toX = v => m.left + ((v - lo) / (hi - lo)) * pw;
      const toY = c => m.top + ph * (1 - c / (maxC * 1.12));
      const fin = U.drawAxes(ctx, m, W, H, toX, toY, [-3, -2, -1, 0, 1, 2], U.niceTicks(0, maxC, 3), 'log₁₀ (w_i / w̄)', 'count', { plainLabels: true });
      ctx.save(); ctx.beginPath(); ctx.rect(m.left, m.top, pw, ph); ctx.clip();
      ctx.strokeStyle = U.cssColor('--eq-green'); ctx.lineWidth = 1.5; ctx.setLineDash([4, 3]);
      ctx.beginPath(); ctx.moveTo(toX(0), m.top); ctx.lineTo(toX(0), H - m.bottom); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = U.cssColor('--mag'); ctx.globalAlpha = 0.45;
      for (let b = 0; b < NB; b++) {
        const x0 = toX(lo + b * bw), x1 = toX(lo + (b + 1) * bw);
        ctx.fillRect(x0 + 0.5, toY(bins[b]), Math.max(1, x1 - x0 - 1), toY(0) - toY(bins[b]));
      }
      ctx.restore(); fin();
      return;
    }

    byId('ccap').textContent = 'Amortization Scaling: Total Simulator Calls';
    byId('cnote').textContent = 'Vertical line marks your current "Events analyzed" count. Amortization wins decisively in catalog & 3G regimes!';
    const lx0 = 0, lx1 = 3.2; // 1 to ~1600 events
    const ly0 = 4, ly1 = 9.8; // 10^4 to ~10^9.8 calls
    const toX = lx => m.left + ((lx - lx0) / (lx1 - lx0)) * pw;
    const toY = ly => m.top + ph * (1 - (ly - ly0) / (ly1 - ly0));
    const fin = U.drawAxes(ctx, m, W, H, toX, toY, [0, 1, 2, 3], [4, 6, 8], 'Events analyzed N_ev', 'log₁₀ calls', {
      formatX: v => String(Math.round(Math.pow(10, v))),
      formatY: v => `10^${v}`,
      plainLabels: true,
    });
    ctx.save(); ctx.beginPath(); ctx.rect(m.left, m.top, pw, ph); ctx.clip();
    const xs = Array.from({ length: 60 }, (_, i) => lx0 + ((lx1 - lx0) * i) / 59);
    const plotLine = (fn, col, dash = []) => {
      ctx.strokeStyle = col; ctx.lineWidth = 2.1; ctx.setLineDash(dash);
      ctx.beginPath();
      xs.forEach((lx, i) => {
        const nev = Math.pow(10, lx);
        const ly = Math.log10(fn(nev));
        if (i === 0) ctx.moveTo(toX(lx), toY(ly)); else ctx.lineTo(toX(lx), toY(ly));
      });
      ctx.stroke(); ctx.setLineDash([]);
    };
    // Realistic GW scales: Bilby/MCMC ~3e6/ev, peregrine TMNRE ~6e4/ev, DINGO NPE ~1e6 fixed + 100/ev
    plotLine(n => 3e6 * n, U.cssColor('--ink'), [5, 3]);
    plotLine(n => 6e4 * n, U.cssColor('--brown'));
    const trainCost = Math.max(1e5, P.ntrain.v * 200);
    plotLine(n => trainCost + 50 * n, U.cssColor('--mag'));

    // Current events marker
    const evX = toX(Math.min(lx1, Math.log10(Math.max(1, eventsAnalyzed))));
    ctx.strokeStyle = U.cssColor('--draw'); ctx.lineWidth = 1.6; ctx.setLineDash([3, 3]);
    ctx.beginPath(); ctx.moveTo(evX, m.top); ctx.lineTo(evX, H - m.bottom); ctx.stroke();
    ctx.setLineDash([]);

    ctx.font = `bold 12.5px ${U.FONT_FAMILY}`;
    ctx.textAlign = 'left';
    ctx.fillStyle = U.cssColor('--ink');   ctx.fillText('MCMC / Bilby', toX(1.6), toY(8.9));
    ctx.fillStyle = U.cssColor('--brown'); ctx.fillText('TMNRE (peregrine)', toX(1.75), toY(7.0));
    ctx.fillStyle = U.cssColor('--mag');   ctx.fillText('Amortized NPE (DINGO)', toX(0.15), toY(Math.log10(trainCost) - 0.5));
    ctx.restore(); fin();
  }

  function drawSBC() {
    const [ctx, W, H] = U.fitCanvas(byId('cSBC'));
    const m = { left: 56, right: 16, top: 10, bottom: 46 };
    const pw = W - m.left - m.right, ph = H - m.top - m.bottom;
    const toX = p => m.left + p * pw;
    const toY = p => m.top + (1 - p) * ph;
    const fin = U.drawAxes(ctx, m, W, H, toX, toY, [0, 0.25, 0.5, 0.75, 1], [0, 0.25, 0.5, 0.75, 1],
      'Nominal credibility (1 − α)', 'Empirical coverage', { plainLabels: true });

    ctx.save(); ctx.beginPath(); ctx.rect(m.left, m.top, pw, ph); ctx.clip();
    // 95% confidence band around diagonal for N=150
    const N_SBC = state.credsSBI.length;
    ctx.fillStyle = U.cssColor('--mute'); ctx.globalAlpha = 0.16;
    ctx.beginPath();
    for (let i = 0; i <= 40; i++) {
      const p = i / 40, w = 1.96 * Math.sqrt((p * (1 - p)) / N_SBC);
      ctx.lineTo(toX(p), toY(Math.min(1, p + w)));
    }
    for (let i = 40; i >= 0; i--) {
      const p = i / 40, w = 1.96 * Math.sqrt((p * (1 - p)) / N_SBC);
      ctx.lineTo(toX(p), toY(Math.max(0, p - w)));
    }
    ctx.closePath(); ctx.fill(); ctx.globalAlpha = 1;

    // Ideal diagonal
    ctx.strokeStyle = U.cssColor('--ink'); ctx.lineWidth = 1.4; ctx.setLineDash([5, 3]);
    ctx.beginPath(); ctx.moveTo(toX(0), toY(0)); ctx.lineTo(toX(1), toY(1)); ctx.stroke();
    ctx.setLineDash([]);

    const empCurve = arr => {
      const pts = [];
      for (let i = 0; i <= 40; i++) {
        const p = i / 40;
        let hit = 0;
        for (let k = 0; k < arr.length; k++) if (arr[k] <= p) hit++;
        pts.push([p, hit / arr.length]);
      }
      return pts;
    };
    const cG = empCurve(state.credsGauss);
    const cS = empCurve(state.credsSBI);

    // Textbook Gaussian likelihood PP curve
    ctx.strokeStyle = U.cssColor('--truth'); ctx.lineWidth = 1.9; ctx.setLineDash([6, 4]);
    ctx.beginPath();
    cG.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(toX(x), toY(y)) : ctx.lineTo(toX(x), toY(y))));
    ctx.stroke(); ctx.setLineDash([]);

    // Active SBI PP curve
    ctx.strokeStyle = U.cssColor('--mag'); ctx.lineWidth = 2.4;
    ctx.beginPath();
    cS.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(toX(x), toY(y)) : ctx.lineTo(toX(x), toY(y))));
    ctx.stroke();
    ctx.restore(); fin();

    // Compute empirical coverage at nominal 50% and 90%
    const covAt = (arr, p) => {
      let c = 0; for (let i = 0; i < arr.length; i++) if (arr[i] <= p) c++;
      return ((100 * c) / arr.length).toFixed(0);
    };
    const s90 = covAt(state.credsSBI, 0.9), g90 = covAt(state.credsGauss, 0.9);
    const ok = Math.abs(+s90 - 90) <= 6;
    byId('rdSBC').innerHTML = `${ok ? '<span class="tag ok">Calibrated</span>' : '<span class="tag warn">Miscalibrated</span>'} Nominal 90% coverage → SBI: <b>${s90}%</b> · Gaussian <i>L</i>: <b style="color:var(--truth)">${g90}%</b>`;
  }

  function drawPIT() {
    const [ctx, W, H] = U.fitCanvas(byId('cPIT'));
    const m = { left: 56, right: 16, top: 10, bottom: 46 };
    const pw = W - m.left - m.right, ph = H - m.top - m.bottom;
    const nB = 10, N = state.pitsSBI.length;
    const histOf = arr => {
      const c = new Float64Array(nB);
      for (let i = 0; i < N; i++) {
        const b = Math.min(nB - 1, Math.max(0, Math.floor(arr[i] * nB)));
        c[b]++;
      }
      return Array.from(c, v => (v * nB) / N);
    };
    const hSBI = histOf(state.pitsSBI);
    const hG = histOf(state.pitsGauss);
    const yMax = Math.max(2.3, ...hSBI, ...hG) * 1.08;
    const toX = u => m.left + u * pw;
    const toY = d => m.top + ph * (1 - d / yMax);
    const fin = U.drawAxes(ctx, m, W, H, toX, toY, [0, 0.25, 0.5, 0.75, 1], U.niceTicks(0, yMax, 4),
      'PIT / Fractional rank u ∈ [0, 1]', 'Norm. density', { plainLabels: true });

    ctx.save(); ctx.beginPath(); ctx.rect(m.left, m.top, pw, ph); ctx.clip();
    // 95% uniform binomial confidence band around 1.0
    const ci = 1.96 * Math.sqrt(((1 / nB) * (1 - 1 / nB)) / N) * nB;
    ctx.fillStyle = U.cssColor('--mute'); ctx.globalAlpha = 0.18;
    ctx.fillRect(m.left, toY(1 + ci), pw, toY(Math.max(0, 1 - ci)) - toY(1 + ci));
    ctx.globalAlpha = 1;
    ctx.strokeStyle = U.cssColor('--ink'); ctx.lineWidth = 1.4; ctx.setLineDash([5, 3]);
    ctx.beginPath(); ctx.moveTo(m.left, toY(1)); ctx.lineTo(W - m.right, toY(1)); ctx.stroke();
    ctx.setLineDash([]);

    // SBI PIT bars
    ctx.fillStyle = U.cssColor('--mag'); ctx.globalAlpha = 0.45;
    for (let b = 0; b < nB; b++) {
      const x0 = toX(b / nB), x1 = toX((b + 1) / nB);
      ctx.fillRect(x0 + 2, toY(hSBI[b]), Math.max(2, x1 - x0 - 4), toY(0) - toY(hSBI[b]));
    }
    ctx.globalAlpha = 1;

    // Gaussian likelihood PIT outline (step curve) so bias tilt under glitches jumps off the screen!
    ctx.strokeStyle = U.cssColor('--truth'); ctx.lineWidth = 1.9; ctx.setLineDash([5, 3]);
    ctx.beginPath();
    for (let b = 0; b < nB; b++) {
      const x0 = toX(b / nB), x1 = toX((b + 1) / nB), y = toY(hG[b]);
      if (b === 0) ctx.moveTo(x0, y); else ctx.lineTo(x0, y);
      ctx.lineTo(x1, y);
    }
    ctx.stroke(); ctx.setLineDash([]);
    ctx.restore(); fin();

    // Diagnose PIT shape automatically
    const edgeMean = 0.5 * (hSBI[0] + hSBI[nB - 1]);
    const midMean = 0.5 * (hSBI[4] + hSBI[5]);
    const skew = hSBI.slice(5).reduce((a, b) => a + b, 0) - hSBI.slice(0, 5).reduce((a, b) => a + b, 0);
    let shape = '<span class="tag ok">Flat uniform (calibrated)</span>';
    if (Math.abs(skew) > 2.2) shape = '<span class="tag warn">Tilted (biased shift!)</span>';
    else if (edgeMean > 1.35 && midMean < 0.85) shape = '<span class="tag warn">∪-shaped (overconfident!)</span>';
    else if (midMean > 1.35 && edgeMean < 0.75) shape = '<span class="tag">∩-shaped (conservative / wide ε)</span>';
    byId('rdPIT').innerHTML = `${shape} Magenta bars: SBI ranks · Dashed red step: Gaussian <i>L</i> ranks.`;
  }

  function render() {
    if (!state || byId('app').closest('.slide').hidden) return;
    drawPosterior(); drawCostOrWeights(); drawSBC(); drawPIT();
  }

  byId('method').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    method = b.dataset.m;
    for (const x of byId('method').children) x.setAttribute('aria-pressed', String(x === b));
    syncUI();
    recomputeAll();
  });
  byId('noise').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    noiseMode = b.dataset.n;
    for (const x of byId('noise').children) x.setAttribute('aria-pressed', String(x === b));
    recomputeAll();
  });
  byId('new-event').addEventListener('click', () => {
    eventsAnalyzed = eventsAnalyzed < 10 ? eventsAnalyzed + 1 : Math.min(1200, Math.round(eventsAnalyzed * 1.6));
    eventSeed = (eventSeed * 1664525 + 1013904223) >>> 0;
    recomputeAll();
  });
  byId('reset-ev').addEventListener('click', () => {
    eventsAnalyzed = 1;
    eventSeed = 101;
    recomputeAll();
  });

  byId('p2mode').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    p2Mode = b.dataset.p2;
    for (const x of byId('p2mode').children) x.setAttribute('aria-pressed', String(x === b));
    render();
  });

  const ro = new ResizeObserver(() => render());
  ['fPost', 'fCost', 'fSBC', 'fPIT'].forEach(id => ro.observe(byId(id)));
  document.addEventListener('deck:change', () => render());
  new MutationObserver(() => render()).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', render);

  buildSliders();
  recomputeAll();
  U.typeset([byId('app')]);
})();
