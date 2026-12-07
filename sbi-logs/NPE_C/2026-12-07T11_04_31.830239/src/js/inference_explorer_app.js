// Interactive Explorer #2: GW Inverse Problem Lab — Fisher Matrix vs. Exact Likelihood vs. Live MCMC vs. Live Nested Sampling.
(() => {
  const U = window.gwUtils;
  const byId = id => document.getElementById('inf-' + id);
  if (!U || !byId('app')) return;

  const GRID = 96;
  const SCENARIOS = {
    dl_iota: {
      name: 'Distance vs. Inclination',
      xLabel: 'cos ι', yLabel: 'd_L [Mpc]',
      xName: 'cos ι', yName: 'd_L',
      xMin: -1.0, xMax: 1.0, yMin: 12, yMax: 72,
      truth: [0.82, 40.5],
      emAvailable: true,
      logPrior(x, y, opts) {
        if (x < -1 || x > 1 || y < 12 || y > 72) return -Infinity;
        // Volumetric prior pi(d_L) propto d_L^2 normalized on [12, 72], uniform cos iota on [-1,1]
        const normD = (72 ** 3 - 12 ** 3) / 3;
        let lp = Math.log((y * y) / normD) - Math.log(2);
        if (opts.em) {
          // GW170817-like host galaxy distance measurement d_L = 40.5 ± 2.4 Mpc
          const s = 2.4;
          lp += -0.5 * ((y - 40.5) / s) ** 2 - Math.log(s * Math.sqrt(2 * Math.PI));
        }
        return lp;
      },
      // Observable vector for exact likelihood & Fisher matrix
      obsVec(x, y, opts) {
        const aPlus = (1 + x * x) / (2 * y);
        const aCross = 0.28 * x / y;
        const sinI = Math.sqrt(Math.max(0, 1 - x * x));
        const a33 = opts.hm ? 0.34 * sinI * (1 + x * x) / (2 * y) : 0;
        return [aPlus, aCross, a33];
      },
      logLike(x, y, snr, opts) {
        if (x < -1 || x > 1 || y < 12 || y > 72) return -Infinity;
        const v0 = this.obsVec(this.truth[0], this.truth[1], opts);
        const v = this.obsVec(x, y, opts);
        const norm2 = v0[0] * v0[0] + v0[1] * v0[1] + v0[2] * v0[2];
        const diff2 = (v[0] - v0[0]) ** 2 + (v[1] - v0[1]) ** 2 + (v[2] - v0[2]) ** 2;
        return -0.5 * snr * snr * (diff2 / norm2);
      },
    },
    q_chieff: {
      name: 'Mass Ratio vs. Effective Spin',
      xLabel: 'q = m₂ / m₁', yLabel: 'χ_eff',
      xName: 'q', yName: 'χ_eff',
      xMin: 0.2, xMax: 1.0, yMin: -0.55, yMax: 0.65,
      truth: [0.68, 0.08],
      emAvailable: false,
      logPrior(x, y) {
        if (x < 0.2 || x > 1.0 || y < -0.55 || y > 0.65) return -Infinity;
        return -Math.log(0.8 * 1.2);
      },
      obsVec(x, y) {
        const eta = x / ((1 + x) * (1 + x));
        // 1.5PN phase parameter (tight) + 2PN orthogonal combination (loose)
        const f1 = 2.4 * Math.pow(eta, -0.6) - 1.65 * y * Math.pow(eta, -0.45);
        const f2 = 0.26 * (x - 0.68) + 0.22 * y;
        return [f1, f2, 0];
      },
      logLike(x, y, snr) {
        if (x < 0.2 || x > 1.0 || y < -0.55 || y > 0.65) return -Infinity;
        const v0 = this.obsVec(this.truth[0], this.truth[1]);
        const v = this.obsVec(x, y);
        const d1 = (v[0] - v0[0]) / 1.05;
        const d2 = (v[1] - v0[1]) / 0.55;
        return -0.5 * (snr / 10) ** 2 * (14 * d1 * d1 + 1.5 * d2 * d2);
      },
    },
    bimodal: {
      name: 'Bimodal Sky / Reflection',
      xLabel: 'Δα [rad]', yLabel: 'Δδ [rad]',
      xName: 'Δα', yName: 'Δδ',
      xMin: -1.2, xMax: 1.2, yMin: -1.2, yMax: 1.2,
      truth: [-0.56, -0.34],
      emAvailable: false,
      logPrior(x, y) {
        if (x < -1.2 || x > 1.2 || y < -1.2 || y > 1.2) return -Infinity;
        return -Math.log(2.4 * 2.4);
      },
      obsVec(x, y) { return [x, y, 0]; },
      logLike(x, y, snr) {
        if (x < -1.2 || x > 1.2 || y < -1.2 || y > 1.2) return -Infinity;
        const s = 2.1 / Math.max(5, snr);
        // Mode 1 (primary) & Mode 2 (sky-reflection island)
        const u1 = (x + 0.56) * Math.cos(0.55) + (y + 0.34) * Math.sin(0.55);
        const v1 = -(x + 0.56) * Math.sin(0.55) + (y + 0.34) * Math.cos(0.55);
        const l1 = -0.5 * ((u1 / (1.8 * s)) ** 2 + (v1 / (0.75 * s)) ** 2);

        const u2 = (x - 0.58) * Math.cos(-0.5) + (y - 0.42) * Math.sin(-0.5);
        const v2 = -(x - 0.58) * Math.sin(-0.5) + (y - 0.42) * Math.cos(-0.5);
        const l2 = Math.log(0.75) - 0.5 * ((u2 / (1.7 * s)) ** 2 + (v2 / (0.75 * s)) ** 2);
        const m = Math.max(l1, l2);
        return m + Math.log(Math.exp(l1 - m) + Math.exp(l2 - m));
      },
    },
  };

  let scenKey = 'dl_iota';
  let engine = 'mcmc'; // 'exact' | 'mcmc' | 'nested'
  const P = {
    snr:  { g: 'phys', l: String.raw`Network SNR \(\rho\)`, min: 6, max: 38, step: 0.5, v: 12 },
    step: { g: 'samp', l: String.raw`Proposal scale \(\sigma_{\mathrm{prop}}\)`, min: 0.02, max: 0.45, step: 0.01, v: 0.09 },
    nlive:{ g: 'samp', l: String.raw`Live points \(N_{\mathrm{live}}\)`, min: 25, max: 120, step: 5, v: 60 },
  };

  function buildSliders() {
    byId('g-phys').innerHTML =
      `<label class="sl"><span class="lab">${P.snr.l}</span><output id="inf-o-snr">${U.formatNumber(P.snr.v)}</output>` +
      `<input type="range" id="inf-r-snr" min="${P.snr.min}" max="${P.snr.max}" step="${P.snr.step}" value="${P.snr.v}"></label>`;
    byId('g-samp').innerHTML = ['step', 'nlive'].map(k =>
      `<label class="sl" id="inf-sl-${k}"><span class="lab">${P[k].l}</span><output id="inf-o-${k}">${U.formatNumber(P[k].v)}</output>` +
      `<input type="range" id="inf-r-${k}" min="${P[k].min}" max="${P[k].max}" step="${P[k].step}" value="${P[k].v}"></label>`
    ).join('');
    for (const k of ['snr', 'step', 'nlive']) {
      byId('r-' + k).addEventListener('input', () => {
        P[k].v = +byId('r-' + k).value;
        byId('o-' + k).textContent = U.formatNumber(P[k].v);
        if (k === 'snr' || k === 'nlive') resetAll();
      });
    }
    syncEngineUI();
  }

  function syncEngineUI() {
    byId('sl-step').hidden = engine !== 'mcmc';
    byId('sl-nlive').hidden = engine !== 'nested';
    byId('run').hidden = engine === 'exact';
    byId('step').hidden = engine === 'exact';
    byId('reset').hidden = engine === 'exact';
    byId('mm-row').hidden = !SCENARIOS[scenKey].emAvailable;
  }

  const opts = () => ({ em: byId('em').checked, hm: byId('hm').checked });

  // Exact grid posterior + Fisher matrix at truth (numerical Hessian of -logL)
  let exact = null;
  function computeExact() {
    const sc = SCENARIOS[scenKey], o = opts(), snr = P.snr.v;
    const xs = Array.from({ length: GRID }, (_, i) => sc.xMin + ((sc.xMax - sc.xMin) * (i + 0.5)) / GRID);
    const ys = Array.from({ length: GRID }, (_, i) => sc.yMin + ((sc.yMax - sc.yMin) * (i + 0.5)) / GRID);
    const dx = (sc.xMax - sc.xMin) / GRID, dy = (sc.yMax - sc.yMin) / GRID;
    const logPost = new Float64Array(GRID * GRID);
    let maxLP = -Infinity;
    for (let j = 0; j < GRID; j++) {
      for (let i = 0; i < GRID; i++) {
        const lp = sc.logLike(xs[i], ys[j], snr, o) + sc.logPrior(xs[i], ys[j], o);
        logPost[j * GRID + i] = lp;
        if (lp > maxLP) maxLP = lp;
      }
    }
    const post = new Float64Array(GRID * GRID);
    let sumP = 0;
    for (let k = 0; k < GRID * GRID; k++) {
      const p = Math.exp(logPost[k] - maxLP);
      post[k] = p;
      sumP += p;
    }
    const logZ = maxLP + Math.log(sumP * dx * dy);
    const margX = new Float64Array(GRID), margY = new Float64Array(GRID);
    for (let j = 0; j < GRID; j++) {
      for (let i = 0; i < GRID; i++) {
        const p = post[j * GRID + i] / (sumP * dx * dy);
        post[j * GRID + i] = p;
        margX[i] += p * dy;
        margY[j] += p * dx;
      }
    }
    // Find 68% and 95% HPD contour density thresholds
    const sorted = Array.from(post).sort((a, b) => b - a);
    let acc = 0, t68 = sorted[0], t95 = sorted[0];
    const cellA = dx * dy;
    for (const val of sorted) {
      acc += val * cellA;
      if (acc <= 0.68) t68 = val;
      if (acc <= 0.95) t95 = val;
    }

    // Numerical Fisher Information Matrix (negative Hessian of logLike at truth; plus EM prior precision if active)
    const [x0, y0] = sc.truth;
    const hx = (sc.xMax - sc.xMin) * 1e-4, hy = (sc.yMax - sc.yMin) * 1e-4;
    const f = (x, y) => sc.logLike(x, y, snr, o) + (o.em && sc.emAvailable ? -0.5 * ((y - 40.5) / 2.4) ** 2 : 0);
    const f00 = f(x0, y0);
    const gxx = Math.max(1e-6, -(f(x0 + hx, y0) - 2 * f00 + f(x0 - hx, y0)) / (hx * hx));
    const gyy = Math.max(1e-6, -(f(x0, y0 + hy) - 2 * f00 + f(x0, y0 - hy)) / (hy * hy));
    const gxy = -(f(x0 + hx, y0 + hy) - f(x0 + hx, y0 - hy) - f(x0 - hx, y0 + hy) + f(x0 - hx, y0 - hy)) / (4 * hx * hy);
    const det = Math.max(1e-12, gxx * gyy - gxy * gxy);
    const cov = { sxx: gyy / det, syy: gxx / det, sxy: -gxy / det };

    exact = { sc, xs, ys, dx, dy, post, margX, margY, logZ, t68, t95, cov };
  }

  // Live Sampler state (MCMC & Nested Sampling)
  let rng = U.seededUniform(23);
  let mcmc = null, ns = null, running = false, animId = null;

  function initSamplers() {
    const seed = parseInt(byId('seed').value, 10) || 23;
    rng = U.seededUniform(seed);
    const sc = exact.sc, o = opts(), snr = P.snr.v;

    // Initialize MCMC near one mode / truth offset so students watch burn-in & exploration
    const sx = sc.truth[0] + (sc.xMax - sc.xMin) * (scenKey === 'bimodal' ? 0.02 : -0.14);
    const sy = sc.truth[1] + (sc.yMax - sc.yMin) * (scenKey === 'bimodal' ? 0.02 : -0.12);
    const cx = Math.max(sc.xMin + 1e-3, Math.min(sc.xMax - 1e-3, sx));
    const cy = Math.max(sc.yMin + 1e-3, Math.min(sc.yMax - 1e-3, sy));
    const lp = sc.logLike(cx, cy, snr, o) + sc.logPrior(cx, cy, o);
    mcmc = { x: cx, y: cy, lp, chainX: [cx], chainY: [cy], traceL: [lp], accepted: 0, total: 0 };

    // Initialize Nested Sampling live points from the prior!
    const nLive = P.nlive.v;
    const live = [];
    for (let k = 0; k < nLive; k++) {
      const pt = drawPrior(sc, o);
      const l = sc.logLike(pt[0], pt[1], snr, o);
      live.push({ x: pt[0], y: pt[1], l });
    }
    ns = {
      live,
      dead: [],
      logX: 0,
      logZ: -Infinity,
      curveU: [],
      curveL: [],
      curveW: [],
      done: false,
    };
  }

  function drawPrior(sc, o) {
    if (scenKey === 'dl_iota') {
      const x = -1 + 2 * rng();
      let y;
      if (o.em) {
        // Rejection from truncated Gaussian * d^2 prior
        for (let t = 0; t < 40; t++) {
          const cand = 40.5 + 2.4 * U.standardNormal(rng);
          if (cand >= 12 && cand <= 72) { y = cand; break; }
        }
        if (y === undefined) y = 40.5;
      } else {
        // Exact inverse CDF for pi(d) propto d^2 on [12, 72]
        const u = rng();
        y = Math.cbrt(12 ** 3 + u * (72 ** 3 - 12 ** 3));
      }
      return [x, y];
    }
    return [sc.xMin + (sc.xMax - sc.xMin) * rng(), sc.yMin + (sc.yMax - sc.yMin) * rng()];
  }

  function stepMCMC(nSteps = 12) {
    const sc = exact.sc, o = opts(), snr = P.snr.v;
    const sx = P.step.v * (sc.xMax - sc.xMin);
    const sy = P.step.v * (sc.yMax - sc.yMin);
    for (let k = 0; k < nSteps; k++) {
      const nx = mcmc.x + sx * U.standardNormal(rng);
      const ny = mcmc.y + sy * U.standardNormal(rng);
      const nlp = sc.logLike(nx, ny, snr, o) + sc.logPrior(nx, ny, o);
      mcmc.total++;
      if (Number.isFinite(nlp) && Math.log(Math.max(1e-15, rng())) < nlp - mcmc.lp) {
        mcmc.x = nx; mcmc.y = ny; mcmc.lp = nlp;
        mcmc.accepted++;
      }
      if (mcmc.chainX.length < 3000) {
        mcmc.chainX.push(mcmc.x);
        mcmc.chainY.push(mcmc.y);
        mcmc.traceL.push(mcmc.lp);
      }
    }
  }

  const logAddExp = (a, b) => {
    if (!Number.isFinite(a)) return b;
    if (!Number.isFinite(b)) return a;
    const m = Math.max(a, b);
    return m + Math.log(Math.exp(a - m) + Math.exp(b - m));
  };

  function stepNested(nSteps = 4) {
    if (ns.done) return;
    const sc = exact.sc, o = opts(), snr = P.snr.v;
    const nLive = ns.live.length;
    for (let s = 0; s < nSteps; s++) {
      if (ns.dead.length >= nLive * 12) { ns.done = true; break; }
      // Find lowest likelihood live point
      let minIdx = 0;
      for (let i = 1; i < nLive; i++) if (ns.live[i].l < ns.live[minIdx].l) minIdx = i;
      const worst = ns.live[minIdx];
      const nextLogX = ns.logX - 1 / nLive;
      // Trapezoidal volume weight log(dX) = log(X_{k-1} - X_k) ≈ logX + log(1 - exp(-1/nLive))
      const logW = worst.l + ns.logX + Math.log(1 - Math.exp(-1 / nLive));
      ns.dead.push({ x: worst.x, y: worst.y, l: worst.l, logW });
      ns.logZ = logAddExp(ns.logZ, logW);
      ns.curveU.push(-ns.logX);
      ns.curveL.push(worst.l);
      ns.curveW.push(logW);
      ns.logX = nextLogX;

      // Replace worst point by cloning a random surviving live point + MH walk constrained to L > worst.l
      const donor = ns.live[(minIdx + 1 + Math.floor(rng() * (nLive - 1))) % nLive];
      // Estimate live-point spread for adaptive constrained random walk
      let mx = 0, my = 0;
      for (const p of ns.live) { mx += p.x; my += p.y; }
      mx /= nLive; my /= nLive;
      let vx = 0, vy = 0;
      for (const p of ns.live) { vx += (p.x - mx) ** 2; vy += (p.y - my) ** 2; }
      const stdX = Math.max((sc.xMax - sc.xMin) * 0.012, Math.sqrt(vx / nLive) * 0.45);
      const stdY = Math.max((sc.yMax - sc.yMin) * 0.012, Math.sqrt(vy / nLive) * 0.45);

      let cx = donor.x, cy = donor.y, cl = donor.l;
      let clp = sc.logPrior(cx, cy, o);
      for (let m = 0; m < 18; m++) {
        const tx = cx + stdX * U.standardNormal(rng);
        const ty = cy + stdY * U.standardNormal(rng);
        const tlp = sc.logPrior(tx, ty, o);
        if (!Number.isFinite(tlp)) continue;
        if (Math.log(Math.max(1e-15, rng())) >= tlp - clp) continue;
        const tl = sc.logLike(tx, ty, snr, o);
        if (tl > worst.l) { cx = tx; cy = ty; cl = tl; clp = tlp; }
      }
      ns.live[minIdx] = { x: cx, y: cy, l: cl };

      // Stopping criterion: remaining live contribution < 1e-2 of current Z
      let maxL = -Infinity;
      for (const p of ns.live) if (p.l > maxL) maxL = p.l;
      if (maxL + ns.logX < ns.logZ - 4.6 && ns.dead.length > nLive * 3) {
        ns.done = true;
        break;
      }
    }
  }

  function resetAll() {
    stopAnim();
    computeExact();
    initSamplers();
    if (engine === 'mcmc') stepMCMC(120);
    if (engine === 'nested') stepNested(Math.round(P.nlive.v * 2.5));
    render();
  }

  function stopAnim() {
    running = false;
    if (animId) { cancelAnimationFrame(animId); animId = null; }
    byId('run').textContent = '▶ Run';
  }
  function tick() {
    if (!running || byId('app').closest('.slide').hidden) { stopAnim(); return; }
    if (engine === 'mcmc') {
      stepMCMC(14);
      if (mcmc.chainX.length >= 2800) stopAnim();
    } else if (engine === 'nested') {
      stepNested(4);
      if (ns.done) stopAnim();
    }
    render();
    if (running) animId = requestAnimationFrame(tick);
  }

  // Draw 2D posterior landscape
  const off2D = document.createElement('canvas');
  off2D.width = off2D.height = GRID;
  function draw2D() {
    const [ctx, W, H] = U.fitCanvas(byId('c2D'));
    const sc = exact.sc;
    const m = { left: 64, right: 16, top: 12, bottom: 50 };
    const pw = W - m.left - m.right, ph = H - m.top - m.bottom;
    const toX = x => m.left + ((x - sc.xMin) / (sc.xMax - sc.xMin)) * pw;
    const toY = y => m.top + ph * (1 - (y - sc.yMin) / (sc.yMax - sc.yMin));

    // Render exact 2D posterior density heatmap
    const table = U.heatColourTable('blueSeq');
    const maxP = Math.max(...exact.post);
    const octx = off2D.getContext('2d');
    const img = octx.createImageData(GRID, GRID);
    for (let j = 0; j < GRID; j++) {
      for (let i = 0; i < GRID; i++) {
        const val = exact.post[(GRID - 1 - j) * GRID + i] / maxP;
        const lv = Math.max(0, Math.min(255, Math.round(255 * Math.pow(val, 0.55))));
        const idx = (j * GRID + i) * 4;
        img.data[idx] = table[lv * 3];
        img.data[idx + 1] = table[lv * 3 + 1];
        img.data[idx + 2] = table[lv * 3 + 2];
        img.data[idx + 3] = 220;
      }
    }
    octx.putImageData(img, 0, 0);

    const fin = U.drawAxes(ctx, m, W, H, toX, toY,
      U.niceTicks(sc.xMin, sc.xMax, 5), U.niceTicks(sc.yMin, sc.yMax, 5),
      sc.xLabel, sc.yLabel, { plainLabels: true });

    ctx.save(); ctx.beginPath(); ctx.rect(m.left, m.top, pw, ph); ctx.clip();
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(off2D, m.left, m.top, pw, ph);

    // Draw Fisher 1-sigma & 2-sigma ellipses
    if (byId('fisher').checked) {
      const { sxx, syy, sxy } = exact.cov;
      const a = Math.sqrt(Math.max(1e-12, sxx));
      const b = sxy / a;
      const d = Math.sqrt(Math.max(1e-12, syy - b * b));
      ctx.strokeStyle = U.cssColor('--truth');
      for (const [k, lw, dash] of [[1.515, 2.2, [7, 4]], [2.448, 1.5, [4, 4]]]) {
        ctx.lineWidth = lw; ctx.setLineDash(dash);
        ctx.beginPath();
        for (let t = 0; t <= 80; t++) {
          const ang = (2 * Math.PI * t) / 80;
          const u = k * Math.cos(ang), v = k * Math.sin(ang);
          const px = toX(sc.truth[0] + a * u);
          const py = toY(sc.truth[1] + b * u + d * v);
          if (t === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.closePath(); ctx.stroke();
      }
      ctx.setLineDash([]);
    }

    // Sampler points overlay
    if (engine === 'mcmc' && mcmc) {
      // Faint trajectory for last 80 points
      const n = mcmc.chainX.length;
      const s0 = Math.max(0, n - 90);
      ctx.strokeStyle = U.cssColor('--mag'); ctx.globalAlpha = 0.35; ctx.lineWidth = 1.1;
      ctx.beginPath();
      for (let i = s0; i < n; i++) {
        const px = toX(mcmc.chainX[i]), py = toY(mcmc.chainY[i]);
        if (i === s0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.stroke();
      // Scatter chain points
      ctx.fillStyle = U.cssColor('--mag'); ctx.globalAlpha = 0.52;
      const stride = Math.max(1, Math.floor(n / 900));
      for (let i = 0; i < n; i += stride) {
        ctx.beginPath(); ctx.arc(toX(mcmc.chainX[i]), toY(mcmc.chainY[i]), 2.5, 0, 2 * Math.PI); ctx.fill();
      }
      // Current walker head
      ctx.globalAlpha = 1; ctx.fillStyle = U.cssColor('--mag'); ctx.strokeStyle = U.cssColor('--panel'); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(toX(mcmc.x), toY(mcmc.y), 5.5, 0, 2 * Math.PI); ctx.fill(); ctx.stroke();
    } else if (engine === 'nested' && ns) {
      // Dead points sized/colored by posterior weight
      let maxW = -Infinity;
      for (const d of ns.dead) if (d.logW > maxW) maxW = d.logW;
      for (const d of ns.dead) {
        const w = Math.exp(d.logW - maxW);
        if (w < 0.015) {
          ctx.fillStyle = U.cssColor('--mute'); ctx.globalAlpha = 0.28;
          ctx.beginPath(); ctx.arc(toX(d.x), toY(d.y), 1.8, 0, 2 * Math.PI); ctx.fill();
        } else {
          ctx.fillStyle = U.cssColor('--mag'); ctx.globalAlpha = Math.min(0.85, 0.25 + 0.65 * w);
          ctx.beginPath(); ctx.arc(toX(d.x), toY(d.y), 2.2 + 3.0 * w, 0, 2 * Math.PI); ctx.fill();
        }
      }
      // Live points in contour brown with white rim
      ctx.globalAlpha = 1; ctx.fillStyle = U.cssColor('--brown'); ctx.strokeStyle = U.cssColor('--panel'); ctx.lineWidth = 1.2;
      for (const p of ns.live) {
        ctx.beginPath(); ctx.arc(toX(p.x), toY(p.y), 3.8, 0, 2 * Math.PI); ctx.fill(); ctx.stroke();
      }
    }

    // Injected truth star
    if (byId('truth').checked) {
      const tx = toX(sc.truth[0]), ty = toY(sc.truth[1]);
      ctx.fillStyle = U.cssColor('--truth'); ctx.strokeStyle = U.cssColor('--panel'); ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? 8.5 : 3.8;
        const ang = -Math.PI / 2 + (i * Math.PI) / 5;
        const px = tx + r * Math.cos(ang), py = ty + r * Math.sin(ang);
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    ctx.restore(); fin();

    // Update captions & readout
    byId('2dcap').innerHTML = `2D Posterior <i>p</i>(${sc.xName}, ${sc.yName} | <i>d</i>)`;
    byId('m1cap').innerHTML = `1D Marginal <i>p</i>(${sc.xName} | <i>d</i>)`;
    byId('m2cap').innerHTML = `1D Marginal <i>p</i>(${sc.yName} | <i>d</i>)`;

    const fisherWarn = scenKey === 'dl_iota' && sc.truth[0] + 1.96 * Math.sqrt(exact.cov.sxx) > 1.0
      ? '<span class="tag warn">Fisher spills past |cos ι| ≤ 1!</span>'
      : scenKey === 'q_chieff' && sc.truth[0] + 1.96 * Math.sqrt(exact.cov.sxx) > 1.0
      ? '<span class="tag warn">Fisher spills past q ≤ 1!</span>'
      : '<span class="tag ok">Fisher inside bounds</span>';

    if (engine === 'mcmc') {
      const acc = mcmc.total ? ((100 * mcmc.accepted) / mcmc.total).toFixed(0) : '0';
      byId('rd').innerHTML = `${fisherWarn} MCMC samples: <b>${mcmc.chainX.length}</b> · Acceptance: <b>${acc}%</b> · Exact ln <i>Z</i> = ${exact.logZ.toFixed(2)}`;
    } else if (engine === 'nested') {
      const nLive = ns.live.length;
      const finalLogZ = ns.live.reduce((acc, p) => logAddExp(acc, p.l + ns.logX - Math.log(nLive)), ns.logZ);
      byId('rd').innerHTML = `${fisherWarn} Nested iter: <b>${ns.dead.length}</b> · Est. ln <i>Ẑ</i> = <b>${finalLogZ.toFixed(2)}</b> vs. exact ln <i>Z</i> = <b>${exact.logZ.toFixed(2)}</b>${ns.done ? ' <span class="tag ok">Converged</span>' : ''}`;
    } else {
      byId('rd').innerHTML = `${fisherWarn} Exact grid ln <i>Z</i> = <b>${exact.logZ.toFixed(2)}</b> · SNR ρ = ${P.snr.v}`;
    }
  }

  function drawMarginal(canvasId, grid, exactDens, lo, hi, meanF, varF, label, samplerVals, samplerW) {
    const [ctx, W, H] = U.fitCanvas(byId(canvasId));
    const m = { left: 52, right: 14, top: 10, bottom: 44 };
    const pw = W - m.left - m.right, ph = H - m.top - m.bottom;

    // Build sampler histogram if present
    const NB = 32, bw = (hi - lo) / NB;
    const hist = new Float64Array(NB);
    let wSum = 0;
    if (samplerVals && samplerVals.length > 5) {
      for (let i = 0; i < samplerVals.length; i++) {
        const b = Math.floor((samplerVals[i] - lo) / bw);
        const w = samplerW ? samplerW[i] : 1;
        if (b >= 0 && b < NB) { hist[b] += w; wSum += w; }
      }
      if (wSum > 0) for (let b = 0; b < NB; b++) hist[b] /= (wSum * bw);
    }

    const stdF = Math.sqrt(Math.max(1e-10, varF));
    const gauss = x => Math.exp(-0.5 * ((x - meanF) / stdF) ** 2) / (stdF * Math.sqrt(2 * Math.PI));
    const peakE = Math.max(...exactDens);
    const peakF = Math.min(peakE * 2.2, gauss(meanF));
    const peakH = Math.max(...hist);
    const yMax = Math.max(peakE, peakF, peakH, 1e-6) * 1.12;

    const toX = x => m.left + ((x - lo) / (hi - lo)) * pw;
    const toY = y => m.top + ph * (1 - y / yMax);
    const fin = U.drawAxes(ctx, m, W, H, toX, toY, U.niceTicks(lo, hi, 5), U.niceTicks(0, yMax, 3), label, 'density', { plainLabels: true });

    ctx.save(); ctx.beginPath(); ctx.rect(m.left, m.top, pw, ph); ctx.clip();
    // Sampler histogram
    if (wSum > 0) {
      ctx.fillStyle = U.cssColor('--mag'); ctx.globalAlpha = 0.28;
      for (let b = 0; b < NB; b++) {
        const x0 = toX(lo + b * bw), x1 = toX(lo + (b + 1) * bw);
        const yTop = toY(hist[b]), yBot = toY(0);
        ctx.fillRect(x0 + 0.5, yTop, Math.max(1, x1 - x0 - 1), yBot - yTop);
      }
      ctx.globalAlpha = 1;
    }
    // Fisher Gaussian marginal
    if (byId('fisher').checked) {
      ctx.strokeStyle = U.cssColor('--truth'); ctx.lineWidth = 1.9; ctx.setLineDash([6, 4]);
      ctx.beginPath();
      grid.forEach((x, i) => {
        const px = toX(x), py = toY(Math.min(yMax * 1.5, gauss(x)));
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      });
      ctx.stroke(); ctx.setLineDash([]);
    }
    // Exact marginal
    ctx.strokeStyle = U.cssColor('--ink'); ctx.lineWidth = 2.2;
    ctx.beginPath();
    grid.forEach((x, i) => {
      const px = toX(x), py = toY(exactDens[i]);
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    });
    ctx.stroke();
    ctx.restore(); fin();
  }

  function drawDiag() {
    const [ctx, W, H] = U.fitCanvas(byId('cDiag'));
    const m = { left: 56, right: 16, top: 12, bottom: 44 };
    const pw = W - m.left - m.right, ph = H - m.top - m.bottom;

    if (engine === 'mcmc' && mcmc) {
      byId('dcap').textContent = `MCMC Trace Plot (${exact.sc.xName})`;
      byId('dsub').textContent = 'watch burn-in & mode exploration';
      const n = Math.max(10, mcmc.chainX.length);
      const toX = i => m.left + (i / (n - 1)) * pw;
      const toY = v => m.top + ph * (1 - (v - exact.sc.xMin) / (exact.sc.xMax - exact.sc.xMin));
      const fin = U.drawAxes(ctx, m, W, H, toX, toY, U.niceTicks(0, n, 4), U.niceTicks(exact.sc.xMin, exact.sc.xMax, 4), 'Step', exact.sc.xName, { plainLabels: true });
      ctx.save(); ctx.beginPath(); ctx.rect(m.left, m.top, pw, ph); ctx.clip();
      ctx.strokeStyle = U.cssColor('--truth'); ctx.lineWidth = 1.2; ctx.setLineDash([4, 3]);
      ctx.beginPath(); ctx.moveTo(m.left, toY(exact.sc.truth[0])); ctx.lineTo(W - m.right, toY(exact.sc.truth[0])); ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = U.cssColor('--mag'); ctx.lineWidth = 1.4;
      ctx.beginPath();
      mcmc.chainX.forEach((v, i) => (i === 0 ? ctx.moveTo(toX(i), toY(v)) : ctx.lineTo(toX(i), toY(v))));
      ctx.stroke();
      ctx.restore(); fin();
    } else if (engine === 'nested' && ns && ns.curveU.length > 2) {
      byId('dcap').textContent = 'Nested Sampling: Weight L(X)ΔX vs. −ln X';
      byId('dsub').textContent = 'peaks at typical set H_KL';
      const uMax = Math.max(4, ns.curveU[ns.curveU.length - 1] * 1.05);
      const maxW = Math.max(...ns.curveW);
      const ws = ns.curveW.map(w => Math.exp(w - maxW));
      const toX = u => m.left + (u / uMax) * pw;
      const toY = w => m.top + ph * (1 - w / 1.12);
      const fin = U.drawAxes(ctx, m, W, H, toX, toY, U.niceTicks(0, uMax, 4), [0, 0.5, 1], 'Compression −ln X', 'norm. weight', { plainLabels: true });
      ctx.save(); ctx.beginPath(); ctx.rect(m.left, m.top, pw, ph); ctx.clip();
      ctx.fillStyle = U.cssColor('--mag'); ctx.globalAlpha = 0.24;
      ctx.beginPath();
      ctx.moveTo(toX(ns.curveU[0]), toY(0));
      ns.curveU.forEach((u, i) => ctx.lineTo(toX(u), toY(ws[i])));
      ctx.lineTo(toX(ns.curveU[ns.curveU.length - 1]), toY(0));
      ctx.closePath(); ctx.fill();
      ctx.globalAlpha = 1; ctx.strokeStyle = U.cssColor('--mag'); ctx.lineWidth = 2;
      ctx.beginPath();
      ns.curveU.forEach((u, i) => (i === 0 ? ctx.moveTo(toX(u), toY(ws[i])) : ctx.lineTo(toX(u), toY(ws[i]))));
      ctx.stroke();
      ctx.restore(); fin();
    } else {
      byId('dcap').textContent = 'Exact Grid & Fisher Comparison';
      byId('dsub').textContent = 'switch to Live MCMC or Nested Sampling to animate';
      ctx.font = U.TICK_FONT; ctx.fillStyle = U.cssColor('--mute'); ctx.textAlign = 'center';
      ctx.fillText('Exact 100×100 grid posterior active. Select Live MCMC or Nested Sampling above!', W / 2, H / 2);
    }
  }

  function render() {
    if (!exact || byId('app').closest('.slide').hidden) return;
    draw2D();
    const sc = exact.sc;
    let sx = null, sy = null, sw = null;
    if (engine === 'mcmc' && mcmc && mcmc.chainX.length > 25) {
      const burn = Math.min(40, Math.floor(mcmc.chainX.length * 0.15));
      sx = mcmc.chainX.slice(burn);
      sy = mcmc.chainY.slice(burn);
    } else if (engine === 'nested' && ns && ns.dead.length > 10) {
      const maxW = Math.max(...ns.dead.map(d => d.logW));
      sx = ns.dead.map(d => d.x);
      sy = ns.dead.map(d => d.y);
      sw = ns.dead.map(d => Math.exp(d.logW - maxW));
    }
    drawMarginal('cM1', exact.xs, exact.margX, sc.xMin, sc.xMax, sc.truth[0], exact.cov.sxx, sc.xLabel, sx, sw);
    drawMarginal('cM2', exact.ys, exact.margY, sc.yMin, sc.yMax, sc.truth[1], exact.cov.syy, sc.yLabel, sy, sw);
    drawDiag();
  }

  // Event bindings
  byId('scenario').addEventListener('change', () => {
    scenKey = byId('scenario').value;
    syncEngineUI();
    resetAll();
  });
  byId('engine').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    engine = b.dataset.eng;
    for (const x of byId('engine').children) x.setAttribute('aria-pressed', String(x === b));
    syncEngineUI();
    resetAll();
  });
  byId('em').addEventListener('change', resetAll);
  byId('hm').addEventListener('change', resetAll);
  byId('fisher').addEventListener('change', render);
  byId('truth').addEventListener('change', render);
  byId('seed').addEventListener('input', resetAll);

  byId('run').addEventListener('click', () => {
    if (running) { stopAnim(); return; }
    running = true;
    byId('run').textContent = '⏸ Pause';
    animId = requestAnimationFrame(tick);
  });
  byId('step').addEventListener('click', () => {
    if (engine === 'mcmc') stepMCMC(50);
    else if (engine === 'nested') stepNested(15);
    render();
  });
  byId('reset').addEventListener('click', resetAll);

  const ro = new ResizeObserver(() => render());
  ['f2D', 'fM1', 'fM2', 'fDiag'].forEach(id => ro.observe(byId(id)));
  document.addEventListener('deck:change', () => { if (byId('app').closest('.slide').hidden) stopAnim(); else render(); });
  new MutationObserver(() => render()).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', render);

  buildSliders();
  resetAll();
  U.typeset([byId('app')]);
})();
