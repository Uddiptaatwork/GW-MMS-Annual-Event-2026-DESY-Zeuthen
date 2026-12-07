// Interactive Explorer #1: Matched Filtering, Whitening, aLIGO PSD & Allen (2005) chi^2 Glitch Veto.
(() => {
  const U = window.gwUtils;
  const byId = id => document.getElementById('mf-' + id);
  if (!U || !byId('app')) return;

  const N = 2048;
  const FS = 1024; // Hz
  const T = N / FS; // 2.0 s
  const DF = 1 / T; // 0.5 Hz
  const F_MIN = 26, F_MAX = 440;
  const K_MIN = Math.ceil(F_MIN / DF);
  const K_MAX = Math.floor(F_MAX / DF);
  const TC_TRUE = 1.42; // s
  const TG_GLITCH = 0.58; // s
  const P_BANDS = 8;
  const MSUN_SEC = 4.92549e-6;

  const params = {
    mcTrue:  { g: 'sig',    l: String.raw`True \(\mathcal{M}_c\ [M_\odot]\)`, min: 16, max: 42, step: 0.5, v: 28 },
    snrInj:  { g: 'sig',    l: String.raw`Injected SNR \(\rho_{\mathrm{inj}}\)`, min: 0, max: 24, step: 0.5, v: 13 },
    mcTmpl:  { g: 'tmpl',   l: String.raw`Template \(\mathcal{M}_c^{\mathrm{tmpl}}\ [M_\odot]\)`, min: 16, max: 42, step: 0.25, v: 28 },
    gAmp:    { g: 'glitch', l: String.raw`Glitch strength \(\rho_{\mathrm{glitch}}\)`, min: 6, max: 32, step: 0.5, v: 22 },
  };

  for (const g of ['sig', 'tmpl', 'glitch']) {
    byId('g-' + g).innerHTML = Object.entries(params)
      .filter(([, p]) => p.g === g)
      .map(([k, p]) =>
        `<label class="sl"><span class="lab">${p.l}</span><output id="mf-o-${k}"></output>` +
        `<input type="range" id="mf-r-${k}" min="${p.min}" max="${p.max}" step="${p.step}" value="${p.v}"></label>`
      ).join('');
  }
  for (const [k, p] of Object.entries(params)) {
    const inp = byId('r-' + k), out = byId('o-' + k);
    out.textContent = U.formatNumber(p.v);
    inp.addEventListener('input', () => {
      p.v = +inp.value;
      out.textContent = U.formatNumber(p.v);
      schedule(true);
    });
  }

  let psdMode = 'aligo';
  let viewMode = 'raw';

  byId('match').addEventListener('click', () => {
    params.mcTmpl.v = params.mcTrue.v;
    byId('r-mcTmpl').value = params.mcTmpl.v;
    byId('o-mcTmpl').textContent = U.formatNumber(params.mcTmpl.v);
    schedule(false);
  });
  byId('psdmode').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    psdMode = b.dataset.psd;
    for (const x of byId('psdmode').children) x.setAttribute('aria-pressed', String(x === b));
    schedule(true);
  });
  byId('view').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    viewMode = b.dataset.view;
    for (const x of byId('view').children) x.setAttribute('aria-pressed', String(x === b));
    render();
  });
  byId('showh').addEventListener('change', () => render());
  byId('glitch').addEventListener('change', () => schedule(true));

  // Fixed unit complex Gaussian noise draws in Fourier space
  let baseNoiseRe = new Float64Array(N / 2 + 1);
  let baseNoiseIm = new Float64Array(N / 2 + 1);
  function genNoise(seed) {
    const rnd = U.seededUniform(seed);
    baseNoiseRe.fill(0); baseNoiseIm.fill(0);
    for (let k = 1; k < N / 2; k++) {
      baseNoiseRe[k] = U.standardNormal(rnd);
      baseNoiseIm[k] = U.standardNormal(rnd);
    }
  }
  byId('seed').addEventListener('input', () => {
    const s = parseInt(byId('seed').value, 10);
    if (Number.isFinite(s)) { genNoise(s); schedule(true); }
  });
  byId('new').addEventListener('click', () => {
    const s = 1 + Math.floor(Math.random() * 9999);
    byId('seed').value = s;
    genNoise(s);
    schedule(true);
  });

  // Compute one-sided PSD array S_n(f_k) on k=0..N/2 (dimensionless units scaled to ~1 at 200 Hz)
  function buildPSD() {
    const psd = new Float64Array(N / 2 + 1);
    for (let k = 1; k <= N / 2; k++) {
      const f = k * DF;
      if (psdMode === 'white') psd[k] = 0.55;
      else {
        const asd = U.aligoASD(f, true);
        psd[k] = asd * asd;
      }
    }
    psd[0] = psd[1];
    return psd;
  }

  // Stationary-phase inspiral + smooth merger/ringdown cutoff in Fourier domain (positive bins)
  function buildWaveformFD(mc, tc, psd) {
    const re = new Float64Array(N / 2 + 1);
    const im = new Float64Array(N / 2 + 1);
    const mcSec = mc * MSUN_SEC;
    const fMerger = Math.min(360, 4800 / (2.3 * mc));
    const fRing = fMerger * 1.42;
    const psiRef = (3 / 128) * Math.pow(Math.PI * mcSec * 100, -5 / 3);
    let normSq = 0;

    for (let k = K_MIN; k <= K_MAX; k++) {
      const f = k * DF;
      // Smooth low-f taper + inspiral f^(-7/6) + merger/ringdown Lorentzian roll-off
      const lowTaper = 1 / (1 + Math.exp(-(f - 30) / 2.2));
      let amp = Math.pow(f / 100, -7 / 6);
      if (f > fMerger) {
        const u = (f - fMerger) / (0.38 * fMerger);
        amp *= Math.pow(f / fMerger, 0.5) / (1 + u * u * u);
      }
      if (f > fRing) amp *= Math.exp(-Math.pow((f - fRing) / (0.28 * fMerger), 2));
      amp *= lowTaper;

      // Exact Newtonian 0PN chirp phase (negative sign for causal arrival at tc)
      const psi = -2 * Math.PI * f * tc + (3 / 128) * Math.pow(Math.PI * mcSec * f, -5 / 3) - psiRef;
      const r = amp * Math.cos(psi);
      const m = amp * Math.sin(psi);
      re[k] = r;
      im[k] = m;
      normSq += (4 * DF * (r * r + m * m)) / psd[k];
    }
    const norm = Math.sqrt(Math.max(normSq, 1e-18));
    for (let k = K_MIN; k <= K_MAX; k++) { re[k] /= norm; im[k] /= norm; }
    return { re, im }; // normalized so <h|h> = 1
  }

  // Broadband short sine-Gaussian blip glitch in Fourier domain
  function buildBlipFD(tg, psd) {
    const re = new Float64Array(N / 2 + 1);
    const im = new Float64Array(N / 2 + 1);
    const f0 = 125, bw = 42;
    let normSq = 0;
    for (let k = K_MIN; k <= K_MAX; k++) {
      const f = k * DF;
      // Sharp impulse-like broadband burst weighted like a whitened blip
      const env = Math.exp(-0.5 * Math.pow((f - f0) / bw, 2)) * Math.sqrt(psd[k]);
      const phi = -2 * Math.PI * f * tg + 0.35;
      const r = env * Math.cos(phi);
      const m = env * Math.sin(phi);
      re[k] = r; im[k] = m;
      normSq += (4 * DF * (r * r + m * m)) / psd[k];
    }
    const norm = Math.sqrt(Math.max(normSq, 1e-18));
    for (let k = K_MIN; k <= K_MAX; k++) { re[k] /= norm; im[k] /= norm; }
    return { re, im };
  }

  // Real time series from one-sided spectrum (re, im on k=0..N/2)
  function irfft(reHalf, imHalf) {
    const re = new Float64Array(N), im = new Float64Array(N);
    re[0] = reHalf[0];
    for (let k = 1; k < N / 2; k++) {
      re[k] = reHalf[k];
      im[k] = imHalf[k];
      re[N - k] = reHalf[k];
      im[N - k] = -imHalf[k];
    }
    re[N / 2] = reHalf[N / 2];
    U.fft(re, im, true);
    // Multiply by FS to approximate continuous inverse Fourier integral
    for (let i = 0; i < N; i++) re[i] *= FS;
    return re;
  }

  let st = null;
  function compute() {
    const psd = buildPSD();
    const hTrue = buildWaveformFD(params.mcTrue.v, TC_TRUE, psd);
    const hTmpl = buildWaveformFD(params.mcTmpl.v, 0, psd); // template at t=0 so correlation peaks at TC_TRUE
    const glitchOn = byId('glitch').checked;
    const blip = buildBlipFD(TG_GLITCH, psd);
    const snr = params.snrInj.v;
    // Inject blip amplitude scaled so raw overlap against a BBH template reaches ~0.75 * gAmp (dramatically mimicking a loud trigger!)
    const gAmp = glitchOn ? params.gAmp.v * 2.65 : 0;

    // Build data FD: noise + snr*hTrue + gAmp*blip
    // Noise variance per positive bin: Re, Im ~ N(0, (T/4)*S_n(f))
    const dRe = new Float64Array(N / 2 + 1), dIm = new Float64Array(N / 2 + 1);
    const dwRe = new Float64Array(N / 2 + 1), dwIm = new Float64Array(N / 2 + 1);
    const hwRe = new Float64Array(N / 2 + 1), hwIm = new Float64Array(N / 2 + 1);
    const hRawRe = new Float64Array(N / 2 + 1), hRawIm = new Float64Array(N / 2 + 1);
    const gRawRe = new Float64Array(N / 2 + 1), gRawIm = new Float64Array(N / 2 + 1);
    const gwRe = new Float64Array(N / 2 + 1), gwIm = new Float64Array(N / 2 + 1);

    for (let k = 1; k < N / 2; k++) {
      const f = k * DF;
      const sigma = Math.sqrt(0.25 * T * psd[k]);
      // For raw display include seismic low-f down to 12 Hz (visually dramatic!)
      const rawMask = f >= 12 && f <= 460 ? 1 : 0;
      const nRe = rawMask * sigma * baseNoiseRe[k];
      const nIm = rawMask * sigma * baseNoiseIm[k];
      const sRe = snr * hTrue.re[k];
      const sIm = snr * hTrue.im[k];
      const bRe = gAmp * blip.re[k];
      const bIm = gAmp * blip.im[k];

      dRe[k] = nRe + sRe + bRe;
      dIm[k] = nIm + sIm + bIm;
      hRawRe[k] = sRe; hRawIm[k] = sIm;
      gRawRe[k] = bRe; gRawIm[k] = bIm;

      if (k >= K_MIN && k <= K_MAX) {
        const invASD = 1 / Math.sqrt(psd[k]);
        dwRe[k] = dRe[k] * invASD; dwIm[k] = dIm[k] * invASD;
        hwRe[k] = sRe * invASD;    hwIm[k] = sIm * invASD;
        gwRe[k] = bRe * invASD;    gwIm[k] = bIm * invASD;
      }
    }

    const dRawT = irfft(dRe, dIm);
    const hRawT = irfft(hRawRe, hRawIm);
    const gRawT = irfft(gRawRe, gRawIm);
    const dWhiteT = irfft(dwRe, dwIm);
    const hWhiteT = irfft(hwRe, hwIm);
    const gWhiteT = irfft(gwRe, gwIm);

    // Complex matched filter z(t) = 4 * IFFT_positive[ d(f) * h_tmpl^*(f) / S_n(f) ]
    // Because we zero negative frequencies in FFT, 4*DF*sum_{k>0} X_k e^{2pi i k n / N} = 4*DF*N * IFFT(X) = 4*FS * IFFT(X).
    const mfRe = new Float64Array(N), mfIm = new Float64Array(N);
    const cumWeight = new Float64Array(K_MAX - K_MIN + 1);
    let cum = 0;
    for (let k = K_MIN; k <= K_MAX; k++) {
      const a = dRe[k], b = dIm[k], c = hTmpl.re[k], d = hTmpl.im[k];
      const invS = 1 / psd[k];
      mfRe[k] = (a * c + b * d) * invS;
      mfIm[k] = (b * c - a * d) * invS;
      cum += (4 * DF * (c * c + d * d)) * invS;
      cumWeight[k - K_MIN] = cum;
    }

    // Save positive-frequency integrand before in-place IFFT so we can split into P_BANDS equal-SNR bands!
    const intRe = mfRe.slice(0, K_MAX + 1);
    const intIm = mfIm.slice(0, K_MAX + 1);
    U.fft(mfRe, mfIm, true);
    const scaleMF = 4 * FS;
    const rho = new Float64Array(N);
    const zRe = new Float64Array(N), zIm = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      zRe[i] = mfRe[i] * scaleMF;
      zIm[i] = mfIm[i] * scaleMF;
      rho[i] = Math.hypot(zRe[i], zIm[i]);
    }

    // Equal-SNR band boundaries for Allen (2005) chi^2 veto
    const edges = [K_MIN];
    for (let b = 1; b < P_BANDS; b++) {
      const target = (b / P_BANDS) * cum;
      let idx = K_MIN;
      while (idx < K_MAX && cumWeight[idx - K_MIN] < target) idx++;
      edges.push(idx);
    }
    edges.push(K_MAX + 1);

    const chi2Sum = new Float64Array(N);
    const bRe = new Float64Array(N), bIm = new Float64Array(N);
    for (let b = 0; b < P_BANDS; b++) {
      bRe.fill(0); bIm.fill(0);
      for (let k = edges[b]; k < edges[b + 1]; k++) {
        bRe[k] = intRe[k];
        bIm[k] = intIm[k];
      }
      U.fft(bRe, bIm, true);
      for (let i = 0; i < N; i++) {
        const dr = bRe[i] * scaleMF - zRe[i] / P_BANDS;
        const di = bIm[i] * scaleMF - zIm[i] / P_BANDS;
        chi2Sum[i] += dr * dr + di * di;
      }
    }

    const chi2r = new Float64Array(N);
    const rhoHat = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      const c2 = (P_BANDS * chi2Sum[i]) / (2 * P_BANDS - 2);
      chi2r[i] = c2;
      rhoHat[i] = c2 <= 1 ? rho[i] : rho[i] * Math.pow(0.5 * (1 + c2 * c2 * c2), -1 / 6);
    }

    // Find peaks near signal TC_TRUE (±0.08 s) and near glitch TG_GLITCH (±0.08 s)
    const peakIn = (arr, tCenter, halfW) => {
      const i0 = Math.max(0, Math.floor((tCenter - halfW) * FS));
      const i1 = Math.min(N - 1, Math.ceil((tCenter + halfW) * FS));
      let best = i0;
      for (let i = i0; i <= i1; i++) if (arr[i] > arr[best]) best = i;
      return { idx: best, val: arr[best], t: best / FS };
    };
    const sigPeak = peakIn(rho, TC_TRUE, 0.08);
    const glPeak = peakIn(rho, TG_GLITCH, 0.08);

    // Template bank mismatch curve: expected SNR vs Mc_tmpl (48 points)
    const mcGrid = [], matchCurve = [];
    const M_PTS = 53;
    for (let m = 0; m < M_PTS; m++) {
      const mcTest = 16 + (26 * m) / (M_PTS - 1);
      const hTest = buildWaveformFD(mcTest, TC_TRUE, psd);
      // Maximize over small time shift dt in [-0.035, 0.035] s using coarse-fine scan
      let bestMatch = 0;
      for (let s = -14; s <= 14; s++) {
        const dt = s * 0.0025;
        let ovRe = 0, ovIm = 0;
        for (let k = K_MIN; k <= K_MAX; k += 2) {
          const f = k * DF;
          const ph = 2 * Math.PI * f * dt;
          const cs = Math.cos(ph), sn = Math.sin(ph);
          const tr = hTest.re[k] * cs - hTest.im[k] * sn;
          const ti = hTest.re[k] * sn + hTest.im[k] * cs;
          const invS = (8 * DF) / psd[k];
          ovRe += (hTrue.re[k] * tr + hTrue.im[k] * ti) * invS;
          ovIm += (hTrue.im[k] * tr - hTrue.re[k] * ti) * invS;
        }
        const ov = Math.hypot(ovRe, ovIm);
        if (ov > bestMatch) bestMatch = ov;
      }
      mcGrid.push(mcTest);
      matchCurve.push(Math.min(1, bestMatch) * snr);
    }

    st = {
      psd, hTrue, glitchOn, snr,
      dRawT, hRawT, gRawT, dWhiteT, hWhiteT, gWhiteT,
      rho, rhoHat, chi2r, sigPeak, glPeak, mcGrid, matchCurve,
    };
  }

  function drawTime() {
    const [ctx, W, H] = U.fitCanvas(byId('cT'));
    const m = { left: 60, right: 14, top: 10, bottom: 48 };
    const pw = W - m.left - m.right, ph = H - m.top - m.bottom;
    const isWhite = viewMode === 'white';
    const data = isWhite ? st.dWhiteT : st.dRawT;
    const sig = isWhite ? st.hWhiteT : st.hRawT;
    const gl = isWhite ? st.gWhiteT : st.gRawT;
    const i0 = Math.floor(0.20 * FS), i1 = Math.floor(1.75 * FS);
    let maxA = 1e-9;
    for (let i = i0; i <= i1; i++) maxA = Math.max(maxA, Math.abs(data[i]), Math.abs(sig[i]));
    maxA *= 1.15;

    const toX = t => m.left + ((t - 0.2) / 1.55) * pw;
    const toY = y => m.top + ph * (1 - (y + maxA) / (2 * maxA));
    const fin = U.drawAxes(ctx, m, W, H, toX, toY, [0.3, 0.6, 0.9, 1.2, 1.5], U.niceTicks(-maxA, maxA, 4), 'Time t [s]', isWhite ? 'd_w(t) [σ]' : 'd(t) [arb.]', { plainLabels: true });

    ctx.save(); ctx.beginPath(); ctx.rect(m.left, m.top, pw, ph); ctx.clip();
    // Data curve
    ctx.strokeStyle = U.cssColor('--ink'); ctx.globalAlpha = 0.65; ctx.lineWidth = 1.1;
    ctx.beginPath();
    for (let i = i0; i <= i1; i++) {
      const px = toX(i / FS), py = toY(data[i]);
      if (i === i0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.globalAlpha = 1;

    if (byId('showh').checked) {
      if (st.glitchOn) {
        ctx.strokeStyle = U.cssColor('--brown'); ctx.lineWidth = 1.8;
        ctx.beginPath();
        for (let i = i0; i <= i1; i++) {
          const px = toX(i / FS), py = toY(gl[i]);
          if (i === i0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }
      ctx.strokeStyle = U.cssColor('--truth'); ctx.lineWidth = 2.0; ctx.setLineDash([5, 3]);
      ctx.beginPath();
      for (let i = i0; i <= i1; i++) {
        const px = toX(i / FS), py = toY(sig[i]);
        if (i === i0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.stroke(); ctx.setLineDash([]);
    }
    ctx.restore(); fin();

    byId('tcap').innerHTML = isWhite ? 'Whitened strain <i>d</i><sub>w</sub>(<i>t</i>)' : 'Raw colored strain <i>d</i>(<i>t</i>)';
    byId('rdT').innerHTML = isWhite
      ? '<span class="tag ok">Whitened</span> Low-frequency seismic wall &amp; narrow lines are suppressed — the chirp emerges clearly around <i>t</i> = 1.42 s.'
      : '<span class="tag warn">Raw colored</span> Seismic noise (&lt; 25 Hz) completely buries the merger unless you whiten or matched-filter!';
  }

  function drawSpec() {
    const [ctx, W, H] = U.fitCanvas(byId('cF'));
    const m = { left: 66, right: 14, top: 10, bottom: 48 };
    const pw = W - m.left - m.right, ph = H - m.top - m.bottom;
    const lf0 = Math.log10(15), lf1 = Math.log10(500);
    const ly0 = -1.1, ly1 = 2.1; // log10 ASD in 1e-23 units
    const toX = lf => m.left + ((lf - lf0) / (lf1 - lf0)) * pw;
    const toY = ly => m.top + ph * (1 - (ly - ly0) / (ly1 - ly0));

    const xT = [20, 50, 100, 200, 400].map(Math.log10);
    const yT = [-1, 0, 1, 2];
    const fin = U.drawAxes(ctx, m, W, H, toX, toY, xT, yT, 'Frequency f [Hz]', 'log₁₀ ASD [10⁻²³ Hz⁻¹/²]', {
      formatX: v => String(Math.round(Math.pow(10, v))),
      formatY: v => String(v),
      plainLabels: true,
    });

    ctx.save(); ctx.beginPath(); ctx.rect(m.left, m.top, pw, ph); ctx.clip();
    // Shade SNR^2 region where 2*sqrt(f)*|h(f)| > sqrt(S_n(f))
    if (st.snr > 0) {
      ctx.fillStyle = U.cssColor('--mag'); ctx.globalAlpha = 0.16;
      ctx.beginPath();
      let started = false;
      const topPts = [], botPts = [];
      for (let k = K_MIN; k <= K_MAX; k++) {
        const f = k * DF;
        const asd = Math.sqrt(st.psd[k]);
        const hc = 2 * Math.sqrt(f) * st.snr * Math.hypot(st.hTrue.re[k], st.hTrue.im[k]);
        if (hc > asd) {
          topPts.push([toX(Math.log10(f)), toY(Math.log10(hc))]);
          botPts.unshift([toX(Math.log10(f)), toY(Math.log10(asd))]);
          started = true;
        }
      }
      if (started) {
        const poly = [...topPts, ...botPts];
        poly.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
        ctx.closePath(); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    // Noise ASD
    ctx.strokeStyle = U.cssColor('--ink'); ctx.lineWidth = 1.9;
    ctx.beginPath();
    for (let k = Math.ceil(15 / DF); k <= Math.floor(500 / DF); k++) {
      const px = toX(Math.log10(k * DF)), py = toY(Math.log10(Math.sqrt(st.psd[k])));
      if (k === Math.ceil(15 / DF)) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke();

    // Signal characteristic strain 2*sqrt(f)*|h(f)|
    if (st.snr > 0) {
      ctx.strokeStyle = U.cssColor('--mag'); ctx.lineWidth = 2.3;
      ctx.beginPath();
      let first = true;
      for (let k = K_MIN; k <= K_MAX; k++) {
        const f = k * DF;
        const hc = 2 * Math.sqrt(f) * st.snr * Math.hypot(st.hTrue.re[k], st.hTrue.im[k]);
        if (hc < 1e-4) continue;
        const px = toX(Math.log10(f)), py = toY(Math.log10(hc));
        if (first) { ctx.moveTo(px, py); first = false; } else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    ctx.restore(); fin();
  }

  function drawSNR() {
    const [ctx, W, H] = U.fitCanvas(byId('cR'));
    const m = { left: 60, right: 14, top: 10, bottom: 48 };
    const pw = W - m.left - m.right, ph = H - m.top - m.bottom;
    const i0 = Math.floor(0.20 * FS), i1 = Math.floor(1.75 * FS);
    let yMax = 10;
    for (let i = i0; i <= i1; i++) yMax = Math.max(yMax, st.rho[i], st.rhoHat[i]);
    yMax = Math.ceil(yMax * 1.15);

    const toX = t => m.left + ((t - 0.2) / 1.55) * pw;
    const toY = y => m.top + ph * (1 - y / yMax);
    const fin = U.drawAxes(ctx, m, W, H, toX, toY, [0.3, 0.6, 0.9, 1.2, 1.5], U.niceTicks(0, yMax, 4), 'Time t [s]', 'SNR', { plainLabels: true });

    ctx.save(); ctx.beginPath(); ctx.rect(m.left, m.top, pw, ph); ctx.clip();
    // Detection threshold ~8
    ctx.strokeStyle = U.cssColor('--mute'); ctx.lineWidth = 1.2; ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.moveTo(m.left, toY(8)); ctx.lineTo(W - m.right, toY(8)); ctx.stroke();
    ctx.setLineDash([]);

    // Raw SNR rho(t)
    ctx.strokeStyle = U.cssColor('--draw'); ctx.lineWidth = 1.7;
    ctx.beginPath();
    for (let i = i0; i <= i1; i++) {
      const px = toX(i / FS), py = toY(st.rho[i]);
      if (i === i0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke();

    // Chi-square reweighted SNR rho_hat(t)
    ctx.strokeStyle = U.cssColor('--mag'); ctx.lineWidth = 2.3;
    ctx.beginPath();
    for (let i = i0; i <= i1; i++) {
      const px = toX(i / FS), py = toY(st.rhoHat[i]);
      if (i === i0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke();

    // Label true chirp & glitch locations
    ctx.font = `bold 13px ${U.FONT_FAMILY}`;
    ctx.fillStyle = U.cssColor('--mag');
    ctx.textAlign = 'center';
    ctx.fillText('Chirp', toX(TC_TRUE), Math.max(m.top + 14, toY(st.rho[st.sigPeak.idx]) - 8));
    if (st.glitchOn) {
      ctx.fillStyle = U.cssColor('--brown');
      ctx.fillText('Blip glitch', toX(TG_GLITCH), Math.max(m.top + 14, toY(st.rho[st.glPeak.idx]) - 8));
    }
    ctx.restore(); fin();

    const sigC2 = st.chi2r[st.sigPeak.idx];
    const sigHat = st.rhoHat[st.sigPeak.idx];
    let html = `At chirp: ρ = <b>${st.sigPeak.val.toFixed(1)}</b>, χ²<sub>r</sub> = ${sigC2.toFixed(2)} → ρ̂ = <b>${sigHat.toFixed(1)}</b>`;
    if (st.glitchOn) {
      const glC2 = st.chi2r[st.glPeak.idx];
      const glHat = st.rhoHat[st.glPeak.idx];
      html += ` &nbsp;|&nbsp; At blip glitch: raw ρ = <b style="color:var(--draw)">${st.glPeak.val.toFixed(1)}</b>, χ²<sub>r</sub> = <b style="color:var(--truth)">${glC2.toFixed(1)}</b> → crushed to ρ̂ = <b>${glHat.toFixed(1)}</b>!`;
    }
    byId('rdR').innerHTML = html;
  }

  function drawMismatch() {
    const [ctx, W, H] = U.fitCanvas(byId('cM'));
    const m = { left: 60, right: 14, top: 10, bottom: 48 };
    const pw = W - m.left - m.right, ph = H - m.top - m.bottom;
    const yMax = Math.max(8, params.snrInj.v * 1.15);
    const toX = mc => m.left + ((mc - 16) / 26) * pw;
    const toY = v => m.top + ph * (1 - v / yMax);
    const fin = U.drawAxes(ctx, m, W, H, toX, toY, [16, 20, 24, 28, 32, 36, 40], U.niceTicks(0, yMax, 4), 'Template M_c [M_☉]', 'Expected SNR', { plainLabels: true });

    ctx.save(); ctx.beginPath(); ctx.rect(m.left, m.top, pw, ph); ctx.clip();
    // True Mc dashed line
    ctx.strokeStyle = U.cssColor('--truth'); ctx.lineWidth = 1.5; ctx.setLineDash([5, 4]);
    ctx.beginPath(); ctx.moveTo(toX(params.mcTrue.v), m.top); ctx.lineTo(toX(params.mcTrue.v), H - m.bottom); ctx.stroke();
    ctx.setLineDash([]);

    // 97% minimal match line (template bank spacing rule, Owen 1996)
    if (params.snrInj.v > 0) {
      ctx.strokeStyle = U.cssColor('--brown'); ctx.lineWidth = 1.2; ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(m.left, toY(0.97 * params.snrInj.v)); ctx.lineTo(W - m.right, toY(0.97 * params.snrInj.v)); ctx.stroke();
      ctx.setLineDash([]);
    }

    // Mismatch curve
    ctx.strokeStyle = U.cssColor('--draw'); ctx.lineWidth = 2.2;
    ctx.beginPath();
    st.mcGrid.forEach((mc, i) => {
      const px = toX(mc), py = toY(st.matchCurve[i]);
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    });
    ctx.stroke();

    // Interpolate current template Mc marker
    const curMc = params.mcTmpl.v;
    const frac = ((curMc - 16) / 26) * (st.mcGrid.length - 1);
    const idx = Math.max(0, Math.min(st.mcGrid.length - 2, Math.floor(frac)));
    const u = frac - idx;
    const curSnr = st.matchCurve[idx] * (1 - u) + st.matchCurve[idx + 1] * u;
    ctx.fillStyle = U.cssColor('--mag');
    ctx.strokeStyle = U.cssColor('--panel');
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(toX(curMc), toY(curSnr), 6.5, 0, 2 * Math.PI); ctx.fill(); ctx.stroke();
    ctx.restore(); fin();
  }

  function render() {
    if (!st || byId('app').closest('.slide').hidden) return;
    drawTime(); drawSpec(); drawSNR(); drawMismatch();
  }

  let pending = false, needRecompute = true;
  function schedule(recomp = true) {
    if (recomp) needRecompute = true;
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      if (needRecompute || !st) { compute(); needRecompute = false; }
      render();
    });
  }

  const ro = new ResizeObserver(() => render());
  ['fT', 'fF', 'fR', 'fM'].forEach(id => ro.observe(byId(id)));
  document.addEventListener('deck:change', () => schedule(false));
  new MutationObserver(() => render()).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', render);

  genNoise(14);
  compute();
  render();
  U.typeset([byId('app')]);
})();
