// Shared plotting, DSP (FFT, aLIGO PSD), and random-number utilities for GW Data Analysis slides.
window.gwUtils = (() => {
  const isDark = () => document.documentElement.dataset.theme === 'dark';

  const colorProbe = document.createElement('i');
  colorProbe.style.display = 'none';
  document.body.appendChild(colorProbe);
  const cssColor = name => {
    colorProbe.style.color = `var(${name})`;
    return getComputedStyle(colorProbe).color;
  };

  const N_DRAW_COLORS = 8;
  const drawColor = i => cssColor(`--draw-${i % N_DRAW_COLORS}`);

  const HEAT_STOPS = {
    sequentialLight: ['#ffffff', '#f1d3a1', '#d98c3f', '#a8551b', '#4f230b'],
    sequentialDark:  ['#0f2029', '#4a3220', '#9c5a24', '#e0965a', '#ffe2b8'],
    blueSeqLight:    ['#ffffff', '#d7eef5', '#74b8d6', '#1f6fb2', '#0d2b45'],
    blueSeqDark:     ['#0d1c24', '#16384a', '#236b8e', '#6cb4ee', '#d6f0ff'],
    divergingLight:  ['#0f4c6b', '#5fa8c8', '#ffffff', '#d98c3f', '#7a3410'],
    divergingDark:   ['#8fd8f2', '#2a6f8c', '#0f2029', '#9c5a24', '#ffcf99'],
  };
  function heatColourTable(kind) {
    const stops = HEAT_STOPS[kind + (isDark() ? 'Dark' : 'Light')];
    const rgb = stops.map(h => [1, 3, 5].map(o => parseInt(h.slice(o, o + 2), 16)));
    const nSeg = rgb.length - 1;
    const table = new Uint8ClampedArray(256 * 3);
    for (let i = 0; i < 256; i++) {
      const pos = (i / 255) * nSeg;
      const seg = Math.min(nSeg - 1, Math.floor(pos));
      const u = pos - seg;
      for (let c = 0; c < 3; c++) table[i * 3 + c] = rgb[seg][c] + (rgb[seg + 1][c] - rgb[seg][c]) * u;
    }
    return table;
  }

  const formatNumber = v => {
    if (!Number.isFinite(v)) return '—';
    const a = Math.abs(v);
    const s = v === 0 ? '0' : (a >= 1e4 || a < 1e-3) ? v.toExponential(1) : (+v.toPrecision(3)).toString();
    return s.replace('-', '−');
  };

  function niceTicks(low, high, target = 5) {
    if (!(high > low)) return [low];
    const raw = (high - low) / Math.max(1, target);
    const pow = 10 ** Math.floor(Math.log10(raw));
    const m = raw / pow;
    const step = (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * pow;
    const out = [];
    for (let v = Math.ceil(low / step) * step; v <= high + 1e-9 * step; v += step) {
      out.push(Math.abs(v) < step * 1e-9 ? 0 : +v.toPrecision(6));
    }
    return out;
  }

  function fitCanvas(canvas) {
    const box = canvas.getBoundingClientRect();
    const dpr = Math.min(devicePixelRatio || 1, 2.5);
    const w = Math.max(1, Math.round(box.width * dpr));
    const h = Math.max(1, Math.round(box.height * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, box.width, box.height);
    return [ctx, box.width, box.height];
  }

  const FONT_FAMILY = '"Times New Roman", Times, Georgia, serif';
  const TICK_FONT = `15px ${FONT_FAMILY}`;
  const LABEL_FONT = `17px ${FONT_FAMILY}`;
  const MATH_FONT = `italic 19px ${FONT_FAMILY}`;

  function mathLabel(ctx, text, x, y, align = 'center') {
    ctx.font = MATH_FONT;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y);
  }

  function drawAxes(ctx, margin, W, H, toX, toY, xTicks, yTicks, xLabel, yLabel, opts = {}) {
    const xR = W - margin.right, yB = H - margin.bottom;
    const fmtX = opts.formatX || formatNumber;
    const fmtY = opts.formatY || formatNumber;
    ctx.font = TICK_FONT;
    ctx.fillStyle = cssColor('--mute');
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for (const v of yTicks) {
      const py = toY(v);
      if (py >= margin.top - 4 && py <= yB + 4) ctx.fillText(fmtY(v), margin.left - 8, py);
    }
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    for (const v of xTicks) {
      const px = toX(v);
      if (px >= margin.left - 4 && px <= xR + 4) ctx.fillText(fmtX(v), px, yB + 7);
    }
    ctx.save();
    ctx.strokeStyle = cssColor('--rule'); ctx.globalAlpha = 0.6; ctx.lineWidth = 1; ctx.setLineDash([2, 4]);
    ctx.beginPath();
    for (const v of yTicks) {
      const py = Math.round(toY(v)) + 0.5;
      if (py > margin.top && py < yB) { ctx.moveTo(margin.left + 1, py); ctx.lineTo(xR, py); }
    }
    if (!opts.noXGrid) {
      for (const v of xTicks) {
        const px = Math.round(toX(v)) + 0.5;
        if (px > margin.left && px < xR) { ctx.moveTo(px, margin.top); ctx.lineTo(px, yB - 1); }
      }
    }
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = cssColor('--ink');
    if (xLabel) {
      ctx.font = opts.plainLabels ? LABEL_FONT : MATH_FONT;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(xLabel, margin.left + (xR - margin.left) / 2, H - 13);
    }
    if (yLabel) {
      ctx.save();
      ctx.translate(15, margin.top + (yB - margin.top) / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.font = opts.plainLabels ? LABEL_FONT : MATH_FONT;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(yLabel, 0, 0);
      ctx.restore();
    }
    return () => {
      ctx.strokeStyle = cssColor('--mute'); ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(margin.left + 0.5, margin.top);
      ctx.lineTo(margin.left + 0.5, yB - 0.5);
      ctx.lineTo(xR, yB - 0.5);
      ctx.stroke();
      ctx.lineWidth = 1.3; ctx.beginPath();
      for (const v of yTicks) {
        const py = toY(v);
        if (py >= margin.top && py <= yB) { ctx.moveTo(margin.left, py); ctx.lineTo(margin.left + 6, py); }
      }
      for (const v of xTicks) {
        const px = toX(v);
        if (px >= margin.left && px <= xR) { ctx.moveTo(px, yB); ctx.lineTo(px, yB - 6); }
      }
      ctx.stroke();
    };
  }

  function seededUniform(seed) {
    let state = (seed >>> 0) || 1;
    return () => {
      state |= 0;
      state = (state + 0x6D2B79F5) | 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const standardNormal = uniform => {
    const u = Math.max(1e-12, 1 - uniform());
    const v = uniform();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };

  // In-place radix-2 Cooley-Tukey FFT (inverse = true for IFFT with 1/N scaling).
  function fft(re, im, inverse = false) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) {
        let tr = re[i]; re[i] = re[j]; re[j] = tr;
        let ti = im[i]; im[i] = im[j]; im[j] = ti;
      }
    }
    const sign = inverse ? 1 : -1;
    for (let len = 2; len <= n; len <<= 1) {
      const ang = (sign * 2 * Math.PI) / len;
      const wRe = Math.cos(ang), wIm = Math.sin(ang);
      for (let i = 0; i < n; i += len) {
        let curRe = 1, curIm = 0;
        const half = len >> 1;
        for (let j = 0; j < half; j++) {
          const uRe = re[i + j], uIm = im[i + j];
          const vRe = re[i + j + half] * curRe - im[i + j + half] * curIm;
          const vIm = re[i + j + half] * curIm + im[i + j + half] * curRe;
          re[i + j] = uRe + vRe;
          im[i + j] = uIm + vIm;
          re[i + j + half] = uRe - vRe;
          im[i + j + half] = uIm - vIm;
          const nextRe = curRe * wRe - curIm * wIm;
          curIm = curRe * wIm + curIm * wRe;
          curRe = nextRe;
        }
      }
    }
    if (inverse) {
      for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
    }
  }

  // Analytic aLIGO O3/O4-like Amplitude Spectral Density sqrt(S_n(f)) in units of 1e-23 Hz^{-1/2}.
  // Captures seismic wall (<25 Hz), suspension/coating thermal bowl (~50-250 Hz), quantum shot noise (>300 Hz),
  // and optional narrow spectral lines (60 Hz mains, 180 Hz harmonic, 330 Hz calibration/violin line).
  function aligoASD(f, withLines = true) {
    const ff = Math.max(8, f);
    const x = ff / 215;
    // Smooth analytical fit modeled after aLIGO design/O4 ASD (Abbott et al. 2020, CQG 37 055002)
    const sSeismic = Math.pow(ff / 22, -4.6) * 2.5;
    const sThermal = 0.24 * Math.pow(x, -0.75) + 0.16;
    const sShot = 0.28 * Math.pow(ff / 240, 2.05);
    let psd = sSeismic + sThermal + sShot;
    if (withLines) {
      // Narrow Lorentzian lines (60 Hz power mains, 180 Hz harmonic, 330 Hz violin mode)
      const lines = [[60, 1.4, 22], [180, 1.8, 10], [330, 2.5, 16]];
      for (const [f0, gamma, amp] of lines) {
        const d = (ff - f0) / gamma;
        psd += amp / (1 + d * d);
      }
    }
    return Math.sqrt(psd); // units of 1e-23 Hz^{-1/2}
  }

  // Hellings & Downs (1983) exact quadrupolar overlap reduction function Gamma(theta_deg).
  function hellingsDowns(thetaDeg) {
    const rad = (thetaDeg * Math.PI) / 180;
    const x = Math.max(1e-6, (1 - Math.cos(rad)) / 2);
    return 0.5 - 0.25 * x + 1.5 * x * Math.log(x);
  }

  const typeset = els => {
    if (window.MathJax && MathJax.typesetPromise) {
      if (MathJax.typesetClear) MathJax.typesetClear(els);
      MathJax.typesetPromise(els).catch(() => {});
    }
  };

  return {
    isDark, cssColor, drawColor, heatColourTable, formatNumber, niceTicks,
    fitCanvas, mathLabel, drawAxes, seededUniform, standardNormal,
    fft, aligoASD, hellingsDowns, typeset,
    FONT_FAMILY, TICK_FONT, LABEL_FONT, MATH_FONT,
  };
})();
