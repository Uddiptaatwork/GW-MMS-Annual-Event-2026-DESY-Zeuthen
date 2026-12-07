// Six live physics thumbnails for Slide 6 ("The Gravitational-Wave Observational Zoo").
(() => {
  const U = window.gwUtils;
  if (!U) return;
  const canvases = [...document.querySelectorAll('canvas.wild-plot')];
  if (!canvases.length) return;

  const PAD = 10;
  function frame(canvas, x0, x1, y0, y1) {
    const [ctx, w, h] = U.fitCanvas(canvas);
    const toX = x => PAD + ((w - 2 * PAD) * (x - x0)) / (x1 - x0);
    const toY = y => h - PAD - ((h - 2 * PAD) * (y - y0)) / (y1 - y0);
    return { ctx, w, h, toX, toY };
  }
  function curve(v, xs, ys, col, lw = 2, dash = []) {
    const { ctx, toX, toY } = v;
    ctx.save();
    ctx.strokeStyle = col;
    ctx.lineWidth = lw;
    ctx.setLineDash(dash);
    ctx.beginPath();
    xs.forEach((x, i) => (i === 0 ? ctx.moveTo(toX(x), toY(ys[i])) : ctx.lineTo(toX(x), toY(ys[i]))));
    ctx.stroke();
    ctx.restore();
  }

  const PLOTS = {
    // 1. Compact Binary Coalescence chirp in mild noise
    cbc(canvas) {
      const N = 260, rnd = U.seededUniform(1509);
      const xs = Array.from({ length: N }, (_, i) => i / (N - 1));
      const h = xs.map(t => {
        const tc = 0.78;
        if (t < tc) {
          const tau = Math.max(0.014, tc - t);
          return Math.min(1.05, 0.36 * Math.pow(tau / 0.14, -0.3) * Math.min(1, t / 0.14)) * Math.cos(-42 * Math.pow(tau, 0.6));
        }
        return 1.0 * Math.exp(-(t - tc) / 0.032) * Math.cos(195 * (t - tc));
      });
      const d = h.map(v => v + 0.22 * U.standardNormal(rnd));
      const view = frame(canvas, 0, 1, -1.65, 1.65);
      curve(view, xs, d, U.cssColor('--mute'), 1.1);
      curve(view, xs, h, U.cssColor('--mag'), 2.2);
    },

    // 2. Unmodeled CCSN stochastic burst
    burst(canvas) {
      const N = 240, rnd = U.seededUniform(87);
      const xs = Array.from({ length: N }, (_, i) => i / (N - 1));
      const y = xs.map(t => {
        const env = Math.exp(-0.5 * Math.pow((t - 0.45) / 0.14, 2)) + 0.5 * Math.exp(-0.5 * Math.pow((t - 0.65) / 0.07, 2));
        return env * (0.65 * Math.sin(88 * t + 1.4 * Math.sin(19 * t)) + 0.45 * Math.cos(145 * t) + 0.35 * U.standardNormal(rnd));
      });
      const view = frame(canvas, 0, 1, -1.7, 1.7);
      curve(view, xs, xs.map(() => 0), U.cssColor('--rule'), 1, [3, 3]);
      curve(view, xs, y, U.cssColor('--brown'), 1.9);
    },

    // 3. Continuous Wave: quasi-monochromatic spinning NS + annual Doppler track
    cw(canvas) {
      const N = 260;
      const xs = Array.from({ length: N }, (_, i) => i / (N - 1));
      // Show subtle Doppler frequency modulation on carrier + annual Doppler track overlay
      const sig = xs.map(t => 0.45 * Math.sin(2 * Math.PI * (24 * t + 1.15 * Math.sin(2 * Math.PI * t))) - 0.55);
      const dop = xs.map(t => 0.58 + 0.38 * Math.cos(2 * Math.PI * t));
      const view = frame(canvas, 0, 1, -1.25, 1.25);
      curve(view, xs, sig, U.cssColor('--draw'), 1.4);
      curve(view, xs, dop, U.cssColor('--mag'), 2.3);
      view.ctx.font = `italic 12px ${U.FONT_FAMILY}`;
      view.ctx.fillStyle = U.cssColor('--mag');
      view.ctx.fillText('f_Doppler(t) (1 yr)', PAD + 4, PAD + 11);
    },

    // 4. Stochastic Background: exact Hellings-Downs curve + noisy pair bins
    sgwb(canvas) {
      const N = 100, rnd = U.seededUniform(2023);
      const xs = Array.from({ length: N }, (_, i) => 1 + (179 * i) / (N - 1));
      const ys = xs.map(d => U.hellingsDowns(d));
      const view = frame(canvas, 0, 180, -0.32, 0.62);
      curve(view, [0, 180], [0, 0], U.cssColor('--rule'), 1, [3, 3]);
      curve(view, xs, ys, U.cssColor('--mag'), 2.3);
      const { ctx, toX, toY } = view;
      ctx.fillStyle = U.cssColor('--draw');
      ctx.strokeStyle = U.cssColor('--draw');
      ctx.lineWidth = 1.3;
      for (let d = 15; d <= 165; d += 18) {
        const v = U.hellingsDowns(d) + 0.06 * U.standardNormal(rnd);
        ctx.beginPath();
        ctx.moveTo(toX(d), toY(v - 0.1));
        ctx.lineTo(toX(d), toY(v + 0.1));
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(toX(d), toY(v), 2.8, 0, 2 * Math.PI);
        ctx.fill();
      }
    },

    // 5. LISA overlapping Galactic WD binaries + MBHB merger
    lisa(canvas) {
      const N = 260;
      const xs = Array.from({ length: N }, (_, i) => i / (N - 1));
      const wd1 = xs.map(t => 0.32 * Math.sin(2 * Math.PI * 14 * t + 0.3));
      const wd2 = xs.map(t => 0.25 * Math.sin(2 * Math.PI * 21.5 * t + 1.9));
      const mbh = xs.map(t => {
        const tc = 0.72;
        if (t < tc) return 0.55 * Math.pow(Math.max(0.03, tc - t) / 0.2, -0.26) * Math.cos(-28 * Math.pow(Math.max(0.03, tc - t), 0.65));
        return 0.9 * Math.exp(-(t - tc) / 0.04) * Math.cos(120 * (t - tc));
      });
      const sum = xs.map((_, i) => wd1[i] + wd2[i] + mbh[i]);
      const view = frame(canvas, 0, 1, -1.75, 1.75);
      curve(view, xs, wd1, U.cssColor('--draw-3'), 1.1, [2, 2]);
      curve(view, xs, sum, U.cssColor('--ink'), 1.6);
      curve(view, xs, mbh, U.cssColor('--mag'), 1.9);
    },

    // 6. Multi-Messenger timeline: GW170817 + GRB 170817A (+1.7s) + Kilonova AT 2017gfo
    mma(canvas) {
      const N = 240;
      const xs = Array.from({ length: N }, (_, i) => i / (N - 1));
      // GW chirp ends at x=0.35, GRB spike at x=0.45, kilonova smooth rise/decay x=0.52..0.98
      const gw = xs.map(t => (t < 0.36 ? Math.pow(Math.max(0.02, 0.36 - t) / 0.14, -0.25) * 0.42 * Math.cos(-30 * Math.pow(Math.max(0.02, 0.36 - t), 0.6)) : 0));
      const grb = xs.map(t => 1.15 * Math.exp(-0.5 * Math.pow((t - 0.46) / 0.018, 2)) + 0.55 * Math.exp(-0.5 * Math.pow((t - 0.50) / 0.014, 2)));
      const kn = xs.map(t => (t > 0.52 ? 1.15 * Math.pow((t - 0.52) / 0.12, 1.2) * Math.exp(-(t - 0.52) / 0.14) * 1.45 : 0));
      const view = frame(canvas, 0, 1, -1.1, 1.45);
      curve(view, xs, gw, U.cssColor('--draw'), 1.9);
      curve(view, xs, grb, U.cssColor('--truth'), 2.1);
      curve(view, xs, kn, U.cssColor('--brown'), 2.2);
      const { ctx, toX } = view;
      ctx.font = `bold 12px ${U.FONT_FAMILY}`;
      ctx.fillStyle = U.cssColor('--draw'); ctx.fillText('GW', toX(0.16), PAD + 11);
      ctx.fillStyle = U.cssColor('--truth'); ctx.fillText('GRB (+1.7s)', toX(0.39), PAD + 11);
      ctx.fillStyle = U.cssColor('--brown'); ctx.fillText('Kilonova', toX(0.73), PAD + 11);
    },
  };

  function renderAll() {
    for (const c of canvases) {
      if (c.closest('.slide')?.hidden) continue;
      const fn = PLOTS[c.dataset.wild];
      if (fn) fn(c);
    }
  }
  let q = false;
  const sched = () => { if (!q) { q = true; requestAnimationFrame(() => { q = false; renderAll(); }); } };
  const ro = new ResizeObserver(sched);
  canvases.forEach(c => ro.observe(c));
  document.addEventListener('deck:change', sched);
  new MutationObserver(sched).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', sched);
  renderAll();
})();
