// Programmatic, theme-reactive SVG figures for text slides (Times New Roman labels, real physics equations).
(() => {
  const U = window.gwUtils;
  if (!U) return;

  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const wrapSvg = (w, h, inner, label) =>
    `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}" xmlns="http://www.w3.org/2000/svg">${inner}</svg>`;
  const pts = arr => arr.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const poly = (arr, style) => `<polyline fill="none" points="${pts(arr)}" style="${style}"/>`;
  const polygon = (arr, style) => `<polygon points="${pts(arr)}" style="${style}"/>`;
  const line = (x1, y1, x2, y2, style) => `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" style="${style}"/>`;
  const rect = (x, y, w, h, rx, style) => `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="${rx}" style="${style}"/>`;
  const circle = (cx, cy, r, style) => `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(1)}" style="${style}"/>`;
  const txt = (x, y, s, style = '', anchor = 'middle') =>
    `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="${anchor}" style="font-family:'Times New Roman',Times,serif;${style}">${esc(s)}</text>`;

  // Simple chirp helper on t in [0, 1] peaking at t_c = 0.78
  function chirpVal(t, tc = 0.78) {
    if (t < tc) {
      const tau = Math.max(0.012, tc - t);
      const amp = Math.pow(tau / 0.14, -0.28) * Math.min(1, t / 0.15) * Math.exp(-0.4 * Math.max(0, 0.05 - tau));
      const phase = -38 * Math.pow(tau, 0.62);
      return Math.min(1.15, amp * 0.42) * Math.cos(phase);
    } else {
      const dt = t - tc;
      return 1.05 * Math.exp(-dt / 0.032) * Math.cos(190 * dt);
    }
  }

  const figures = {
    // Slide 2: Raw colored noise vs buried chirp vs whitened strain
    'strain-scale'() {
      const W = 980, H = 230;
      const rand = U.seededUniform(150914);
      const N = 260;
      const ts = Array.from({ length: N }, (_, i) => i / (N - 1));
      const h = ts.map(t => chirpVal(t, 0.76));
      // Low-frequency seismic-dominated raw noise
      let rw = 0;
      const rawNoise = ts.map(t => {
        rw = 0.94 * rw + 0.35 * U.standardNormal(rand);
        return rw + 0.65 * Math.sin(2 * Math.PI * 2.1 * t) + 0.35 * Math.cos(2 * Math.PI * 5.2 * t) + 0.12 * U.standardNormal(rand);
      });
      const whiteNoise = ts.map(() => 0.27 * U.standardNormal(rand));

      const panels = [
        { x: 16, w: 300, title: '1. Raw strain d(t)  (~10⁻¹⁹ seismic)', y: ts.map((_, i) => rawNoise[i] + 0.04 * h[i]), col: 'var(--ink)', overlay: null, note: 'Signal h(t) is 100× below seismic floor' },
        { x: 340, w: 300, title: '2. Buried GR waveform h(t)  (~10⁻²¹)', y: h, col: 'var(--truth)', overlay: null, note: 'Inspiral → Merger → Ringdown' },
        { x: 664, w: 300, title: '3. Whitened & band-passed d_w(t)', y: ts.map((_, i) => whiteNoise[i] + h[i]), col: 'var(--draw)', overlay: h, note: 'Dividing by √S_n(f) reveals the chirp!' },
      ];
      const out = [];
      for (const p of panels) {
        out.push(rect(p.x, 8, p.w, H - 16, 8, 'fill:var(--panel);stroke:var(--rule);stroke-width:1.1'));
        out.push(txt(p.x + p.w / 2, 30, p.title, 'fill:var(--ink);font-size:15px;font-weight:700'));
        const mx = p.x + 14, mw = p.w - 28, my = 44, mh = 136;
        const maxA = Math.max(...p.y.map(Math.abs), 1.15);
        out.push(line(mx, my + mh / 2, mx + mw, my + mh / 2, 'stroke:var(--rule);stroke-width:1;stroke-dasharray:3 3'));
        const pathPts = p.y.map((v, i) => [mx + (i / (N - 1)) * mw, my + mh / 2 - (v / maxA) * (mh * 0.44)]);
        out.push(poly(pathPts, `stroke:${p.col};stroke-width:${p.overlay ? 1.5 : 1.8}`));
        if (p.overlay) {
          const hPts = p.overlay.map((v, i) => [mx + (i / (N - 1)) * mw, my + mh / 2 - (v / maxA) * (mh * 0.44)]);
          out.push(poly(hPts, 'stroke:var(--mag);stroke-width:2.1;stroke-dasharray:5 3'));
        }
        out.push(txt(p.x + p.w / 2, H - 22, p.note, 'fill:var(--mute);font-size:13.5px;font-style:italic'));
      }
      // Arrows between boxes
      for (const ax of [320, 644]) {
        out.push(txt(ax + 8, H / 2, '→', 'fill:var(--brown);font-size:22px;font-weight:700'));
      }
      return wrapSvg(W, H, out.join(''), 'Raw colored strain vs buried chirp vs whitened strain');
    },

    // Slide 3: 6-decade historical timeline
    'gw-timeline'() {
      const W = 1040, H = 185;
      const out = [];
      out.push(line(36, 92, W - 36, 92, 'stroke:var(--mute);stroke-width:2.2'));
      const items = [
        { yr: '1969', top: 'Weber Bars', sub: 'Coincidence & FAR lessons', col: 'var(--brown)' },
        { yr: '1974–82', top: 'Hulse–Taylor', sub: 'Pulsar timing residuals', col: 'var(--draw)' },
        { yr: '1991–2005', top: 'Banks & χ²', sub: 'Owen metric · Allen veto', col: 'var(--draw)' },
        { yr: '2008–15', top: 'Bayes PE & Blind Inj.', sub: 'LALInference · Big Dog', col: 'var(--brown)' },
        { yr: '2015', top: 'GW150914', sub: 'cWB (3 min) + PyCBC', col: 'var(--mag)' },
        { yr: '2017', top: 'GW170817', sub: 'Glitch excision → MMA', col: 'var(--mag)' },
        { yr: '2023', top: 'PTA nHz SGWB', sub: 'Hellings–Downs evidence', col: 'var(--draw)' },
        { yr: '2025–26+', top: 'GWTC-4 & SBI', sub: '218 events · DINGO / peregrine', col: 'var(--truth)' },
      ];
      items.forEach((it, i) => {
        const x = 68 + (i * (W - 136)) / (items.length - 1);
        const above = i % 2 === 0;
        const yStem = above ? 58 : 126;
        out.push(line(x, 92, x, yStem, `stroke:${it.col};stroke-width:1.8`));
        out.push(circle(x, 92, 6.5, `fill:${it.col};stroke:var(--bg);stroke-width:2`));
        out.push(txt(x, above ? 114 : 78, it.yr, `fill:${it.col};font-size:14.5px;font-weight:700`));
        out.push(txt(x, above ? 30 : 146, it.top, 'fill:var(--ink);font-size:15px;font-weight:700'));
        out.push(txt(x, above ? 48 : 165, it.sub, 'fill:var(--mute);font-size:13px'));
      });
      return wrapSvg(W, H, out.join(''), 'Six decades of gravitational-wave data analysis milestones');
    },

    // Slide 4: 6-stage end-to-end interferometer pipeline
    'gw-pipeline'() {
      const W = 1040, H = 160;
      const stages = [
        { num: '1', title: 'Calibration', sub: 'Photodiode → h(t)\nδA(f), δφ(f) splines', col: 'var(--draw-3)' },
        { num: '2', title: 'DetChar & DQ', sub: 'Witness vetoes\nGlitch gating / BayesWave', col: 'var(--brown)' },
        { num: '3', title: 'Noise & PSD', sub: 'Welch / BayesLine\nWhitening 1/√S_n(f)', col: 'var(--draw)' },
        { num: '4', title: 'Search & Alerts', sub: 'Matched filter / cWB\nBAYESTAR → GCN (s)', col: 'var(--mag)' },
        { num: '5', title: 'Parameter Est.', sub: '15D+ p(θ|d) & Z\nBilby / DINGO / peregrine', col: 'var(--truth)' },
        { num: '6', title: 'Astrophysics', sub: 'Hierarchical pop.\nH₀, EoS, GR tests', col: 'var(--eq-green)' },
      ];
      const out = [];
      const bw = 152, gap = 20, x0 = 14;
      stages.forEach((s, i) => {
        const x = x0 + i * (bw + gap);
        out.push(rect(x, 22, bw, 112, 9, `fill:var(--panel);stroke:${s.col};stroke-width:1.8`));
        out.push(rect(x, 22, bw, 28, 8, `fill:${s.col};fill-opacity:.14`));
        out.push(txt(x + bw / 2, 41, `${s.num}. ${s.title}`, `fill:${s.col};font-size:14.5px;font-weight:700`));
        const lines = s.sub.split('\n');
        lines.forEach((ln, li) => {
          out.push(txt(x + bw / 2, 74 + li * 22, ln, 'fill:var(--ink);font-size:13.2px'));
        });
        if (i < stages.length - 1) {
          const ax = x + bw + 3;
          out.push(line(ax, 78, ax + gap - 9, 78, 'stroke:var(--mute);stroke-width:2'));
          out.push(polygon([[ax + gap - 10, 73], [ax + gap - 2, 78], [ax + gap - 10, 83]], 'fill:var(--mute)'));
        }
      });
      // Systematic feedback ribbon underneath
      out.push(line(90, 148, W - 90, 148, 'stroke:var(--brown);stroke-width:1.4;stroke-dasharray:5 4'));
      out.push(txt(W / 2, 144, 'Systematics propagate downstream: calibration, PSD drift, glitches & waveform errors enter final inference', 'fill:var(--brown);font-size:13px;font-style:italic'));
      return wrapSvg(W, H, out.join(''), 'Six-stage gravitational-wave data analysis pipeline');
    },

    // Slide 5: aLIGO ASD + Q-scan glitches
    'noise-anatomy'() {
      const W = 1040, H = 295;
      const out = [];
      // Left panel: log-log aLIGO ASD
      const lx = 66, ly = 26, lw = 480, lh = 216;
      out.push(rect(lx, ly, lw, lh, 4, 'fill:var(--panel);stroke:var(--rule);stroke-width:1.1'));
      out.push(txt(lx + lw / 2, 16, 'Advanced LIGO Amplitude Spectral Density √S_n(f)', 'fill:var(--ink);font-size:15.5px;font-weight:700'));
      const logFMin = Math.log10(10), logFMax = Math.log10(2500);
      const logYMin = -23.7, logYMax = -20.5;
      const toX = f => lx + lw * (Math.log10(f) - logFMin) / (logFMax - logFMin);
      const toY = v => ly + lh * (1 - (Math.log10(v) - logYMin) / (logYMax - logYMin));

      // Grid lines
      for (const f of [10, 20, 50, 100, 200, 500, 1000, 2000]) {
        const px = toX(f);
        out.push(line(px, ly, px, ly + lh, 'stroke:var(--rule);stroke-width:0.8;stroke-dasharray:2 3'));
        out.push(txt(px, ly + lh + 17, String(f), 'fill:var(--mute);font-size:13px'));
      }
      for (const p of [-23, -22, -21]) {
        const py = toY(Math.pow(10, p));
        out.push(line(lx, py, lx + lw, py, 'stroke:var(--rule);stroke-width:0.8;stroke-dasharray:2 3'));
        out.push(txt(lx - 8, py + 4, `10^${p}`, 'fill:var(--mute);font-size:13px', 'end'));
      }
      out.push(txt(lx + lw / 2, H - 10, 'Frequency f [Hz]', 'fill:var(--ink);font-size:15px;font-style:italic'));
      out.push(`<text x="18" y="${ly + lh / 2}" text-anchor="middle" transform="rotate(-90 18 ${ly + lh / 2})" style="font-family:'Times New Roman',Times,serif;fill:var(--ink);font-size:15px;font-style:italic">ASD  [Hz⁻¹/²]</text>`);

      // Smooth thermal/seismic/shot components + total ASD with lines
      const fs = Array.from({ length: 320 }, (_, i) => Math.pow(10, logFMin + (logFMax - logFMin) * i / 319));
      const asdPts = fs.map(f => [toX(f), Math.max(ly + 2, toY(U.aligoASD(f, true) * 1e-23))]);
      const smoothPts = fs.map(f => [toX(f), Math.max(ly + 2, toY(U.aligoASD(f, false) * 1e-23))]);
      // GW150914-like characteristic strain curve 2 sqrt(f) |h(f)|
      const gwPts = fs.filter(f => f >= 24 && f <= 360).map(f => {
        const insp = 3.2e-22 * Math.pow(f / 40, -1 / 6) * Math.exp(-Math.pow(Math.max(0, f - 180) / 85, 2));
        return [toX(f), Math.min(ly + lh - 2, toY(insp))];
      });
      out.push(poly(gwPts, 'stroke:var(--mag);stroke-width:2.3;stroke-dasharray:6 3'));
      out.push(poly(smoothPts, 'stroke:var(--draw);stroke-width:1.4;stroke-opacity:0.55'));
      out.push(poly(asdPts, 'stroke:var(--ink);stroke-width:1.8'));

      // Callout annotations on ASD
      out.push(txt(toX(16), toY(1.2e-21), 'Seismic', 'fill:var(--brown);font-size:13.5px;font-weight:700', 'start'));
      out.push(txt(toX(125), toY(2.8e-23), 'Thermal floor', 'fill:var(--draw);font-size:13.5px;font-weight:700'));
      out.push(txt(toX(1050), toY(1.8e-22), 'Quantum shot', 'fill:var(--brown);font-size:13.5px;font-weight:700'));
      out.push(txt(toX(60), toY(1.2e-22) - 24, '60 Hz', 'fill:var(--mute);font-size:12px'));
      out.push(txt(toX(330), toY(1.2e-22) - 34, 'Violin', 'fill:var(--mute);font-size:12px'));
      out.push(txt(toX(85), toY(4.4e-22), 'GW150914 2√f|h̃(f)|', 'fill:var(--mag);font-size:13.5px;font-weight:700'));

      // Right panel: Schematic Time-Frequency Q-scans (Chirp vs Blip vs Scattered Light)
      const rx = 588, ry = 26, rw = 434, rh = 216;
      out.push(rect(rx, ry, rw, rh, 4, 'fill:var(--panel);stroke:var(--rule);stroke-width:1.1'));
      out.push(txt(rx + rw / 2, 16, 'Time–Frequency Q-Scan: Signal vs. Non-Gaussian Glitches', 'fill:var(--ink);font-size:15.5px;font-weight:700'));

      // 3 sub-zones inside right panel
      const subW = (rw - 24) / 3;
      const titles = ['Astrophysical Chirp', 'Blip Glitch', 'Scattered Light'];
      const subs = ['Monotonic f(t) sweep', 'Broadband ~10 ms spike', 'Low-f repeating arches'];
      for (let k = 0; k < 3; k++) {
        const sx = rx + 8 + k * (subW + 4);
        out.push(rect(sx, ry + 10, subW, rh - 44, 5, 'fill:var(--bg);stroke:var(--rule);stroke-width:0.9'));
        // Subtle background speckle
        const rnd = U.seededUniform(70 + k * 19);
        for (let s = 0; s < 35; s++) {
          const cx = sx + 8 + rnd() * (subW - 16), cy = ry + 18 + rnd() * (rh - 60);
          out.push(circle(cx, cy, 2 + rnd() * 2.5, 'fill:var(--mute);fill-opacity:0.15'));
        }
        if (k === 0) {
          // Chirp track rising exponentially
          const cPts = Array.from({ length: 40 }, (_, i) => {
            const u = i / 39;
            return [sx + 16 + u * (subW - 36), ry + rh - 50 - Math.pow(u, 2.4) * (rh - 76)];
          });
          out.push(poly(cPts, 'stroke:var(--mag);stroke-width:9;stroke-linecap:round;stroke-opacity:0.25'));
          out.push(poly(cPts, 'stroke:var(--mag);stroke-width:4;stroke-linecap:round'));
        } else if (k === 1) {
          // Vertical teardrop blip
          const cx = sx + subW * 0.52;
          out.push(`<ellipse cx="${cx}" cy="${ry + 92}" rx="12" ry="52" style="fill:var(--truth);fill-opacity:0.28"/>`);
          out.push(`<ellipse cx="${cx}" cy="${ry + 95}" rx="5.5" ry="38" style="fill:var(--truth);fill-opacity:0.85"/>`);
        } else {
          // Low-frequency scattered light arches
          for (let a = 0; a < 3; a++) {
            const ax0 = sx + 12 + a * 38;
            const aPts = Array.from({ length: 24 }, (_, i) => {
              const u = i / 23;
              return [ax0 + u * 36, ry + rh - 42 - Math.sin(Math.PI * u) * (34 + (a === 1 ? 14 : 0))];
            });
            out.push(poly(aPts, 'stroke:var(--brown);stroke-width:6;stroke-linecap:round;stroke-opacity:0.32'));
            out.push(poly(aPts, 'stroke:var(--brown);stroke-width:2.6;stroke-linecap:round'));
          }
        }
        out.push(txt(sx + subW / 2, ry + rh - 18, titles[k], 'fill:var(--ink);font-size:13.5px;font-weight:700'));
        out.push(txt(sx + subW / 2, ry + rh + 16, subs[k], 'fill:var(--mute);font-size:12.5px;font-style:italic'));
      }
      return wrapSvg(W, H, out.join(''), 'aLIGO noise spectral density and time-frequency Q-scans of chirp vs glitches');
    },

    // Slide 11: Q-transform tiling + Hellings-Downs curve
    'tf-and-xcorr'() {
      const W = 1040, H = 265;
      const out = [];
      // Left: constant-Q wavelet tiling
      const lx = 58, ly = 26, lw = 440, lh = 190;
      out.push(rect(lx, ly, lw, lh, 4, 'fill:var(--panel);stroke:var(--rule);stroke-width:1.1'));
      out.push(txt(lx + lw / 2, 16, 'Constant-Q Time–Frequency Tiling (Unmodeled Burst / Chirp)', 'fill:var(--ink);font-size:15px;font-weight:700'));
      // Draw rows of tiles: wider in time at low f, narrower in time at high f
      const rows = [
        { y0: 0.72, y1: 1.0, nx: 6 },
        { y0: 0.48, y1: 0.72, nx: 10 },
        { y0: 0.25, y1: 0.48, nx: 16 },
        { y0: 0.0, y1: 0.25, nx: 24 },
      ];
      rows.forEach(r => {
        const py = ly + r.y0 * lh, ph = (r.y1 - r.y0) * lh, pw = lw / r.nx;
        for (let ix = 0; ix < r.nx; ix++) {
          const px = lx + ix * pw;
          const u = (ix + 0.5) / r.nx;
          const chirpY = 0.92 - Math.pow(Math.max(0, (u - 0.12) / 0.74), 2.2) * 0.85;
          const midY = (r.y0 + r.y1) / 2;
          const dist = Math.abs(midY - chirpY);
          const hot = u > 0.14 && u < 0.88 && dist < 0.16;
          const op = hot ? Math.max(0.15, 0.72 - dist * 3.2) : 0;
          out.push(rect(px, py, pw, ph, 0, `fill:${hot ? 'var(--mag)' : 'none'};fill-opacity:${op.toFixed(2)};stroke:var(--rule);stroke-width:0.75`));
        }
      });
      out.push(txt(lx + lw / 2, H - 16, 'Time t  (narrower Δt at higher f: constant Q = f / Δf)', 'fill:var(--ink);font-size:14.5px;font-style:italic'));
      out.push(`<text x="20" y="${ly + lh / 2}" text-anchor="middle" transform="rotate(-90 20 ${ly + lh / 2})" style="font-family:'Times New Roman',Times,serif;fill:var(--ink);font-size:14.5px;font-style:italic">Frequency f</text>`);

      // Right: Hellings-Downs exact curve + binned PTA data
      const rx = 576, ry = 26, rw = 442, rh = 190;
      out.push(rect(rx, ry, rw, rh, 4, 'fill:var(--panel);stroke:var(--rule);stroke-width:1.1'));
      out.push(txt(rx + rw / 2, 16, 'Stochastic Background: Hellings–Downs Spatial Correlation', 'fill:var(--ink);font-size:15px;font-weight:700'));
      const hX = deg => rx + (deg / 180) * rw;
      const hY = g => ry + rh * (1 - (g + 0.35) / 1.0);
      out.push(line(rx, hY(0), rx + rw, hY(0), 'stroke:var(--mute);stroke-width:1;stroke-dasharray:4 4'));
      for (const d of [0, 45, 90, 135, 180]) {
        out.push(txt(hX(d), ry + rh + 17, `${d}°`, 'fill:var(--mute);font-size:13px'));
      }
      for (const g of [-0.2, 0, 0.2, 0.5]) {
        out.push(txt(rx - 8, hY(g) + 4, g.toFixed(1).replace('-', '−'), 'fill:var(--mute);font-size:13px', 'end'));
      }
      const hdPts = Array.from({ length: 120 }, (_, i) => {
        const deg = 1 + (179 * i) / 119;
        return [hX(deg), hY(U.hellingsDowns(deg))];
      });
      out.push(poly(hdPts, 'stroke:var(--mag);stroke-width:2.6'));
      // Representative binned PTA points (seeded around exact HD curve)
      const rnd = U.seededUniform(2023);
      const bins = [12, 26, 40, 54, 68, 82, 96, 110, 124, 138, 152, 166];
      bins.forEach(deg => {
        const exact = U.hellingsDowns(deg);
        const err = 0.08 + 0.04 * rnd();
        const val = exact + 0.55 * err * U.standardNormal(rnd);
        out.push(line(hX(deg), hY(val - err), hX(deg), hY(val + err), 'stroke:var(--draw);stroke-width:1.6'));
        out.push(circle(hX(deg), hY(val), 3.6, 'fill:var(--draw);stroke:var(--panel);stroke-width:1'));
      });
      out.push(txt(hX(120), hY(0.42), 'Quadrupolar GR prediction Γ(θ)', 'fill:var(--mag);font-size:13.5px;font-weight:700'));
      out.push(txt(rx + rw / 2, H - 16, 'Angular separation θ_ab between pulsar pairs', 'fill:var(--ink);font-size:14.5px;font-style:italic'));
      out.push(`<text x="536" y="${ry + rh / 2}" text-anchor="middle" transform="rotate(-90 536 ${ry + rh / 2})" style="font-family:'Times New Roman',Times,serif;fill:var(--ink);font-size:14.5px;font-style:italic">Correlation Γ</text>`);
      return wrapSvg(W, H, out.join(''), 'Constant-Q wavelet tiling and Hellings-Downs curve');
    },

    // Slide 14: Three canonical GW degeneracies
    'degeneracy-trio'() {
      const W = 1040, H = 240;
      const out = [];
      const bw = 324, gap = 20, y0 = 26, bh = 182;

      // (a) d_L vs cos iota
      let x0 = 14;
      out.push(rect(x0, y0, bw, bh, 8, 'fill:var(--panel);stroke:var(--rule);stroke-width:1.1'));
      out.push(txt(x0 + bw / 2, 16, '(a) Distance d_L vs. Inclination cos ι', 'fill:var(--ink);font-size:15px;font-weight:700'));
      // Draw curved banana in (cos iota in [-1,1], d_L)
      const b1 = [], b2 = [];
      for (let i = 0; i <= 50; i++) {
        const u = i / 50; // cos iota from 0.15 to 0.99
        const ci = 0.15 + 0.84 * u;
        const dMid = 40 * (0.5 * (1 + ci * ci)); // matches amplitude scaling
        const px = x0 + 36 + ((ci - 0.05) / 1.02) * (bw - 56);
        const pyTop = y0 + bh - 26 - ((dMid + 7.5) / 56) * (bh - 42);
        const pyBot = y0 + bh - 26 - ((dMid - 7.5) / 56) * (bh - 42);
        b1.push([px, pyTop]);
        b2.unshift([px, pyBot]);
      }
      out.push(polygon([...b1, ...b2], 'fill:var(--draw);fill-opacity:0.22;stroke:var(--draw);stroke-width:1.8'));
      // Horizontal EM host-galaxy distance band
      const yEM = y0 + bh - 26 - (40 / 56) * (bh - 42);
      out.push(rect(x0 + 28, yEM - 9, bw - 42, 18, 2, 'fill:var(--mag);fill-opacity:0.22;stroke:var(--mag);stroke-width:1.3;stroke-dasharray:4 3'));
      out.push(txt(x0 + 108, yEM - 14, 'EM host d_L (GW170817)', 'fill:var(--mag);font-size:12.5px;font-weight:700'));
      out.push(txt(x0 + bw / 2, y0 + bh - 8, 'cos ι  (edge-on → face-on)', 'fill:var(--mute);font-size:13px;font-style:italic'));
      out.push(txt(x0 + 18, y0 + bh / 2, 'd_L', 'fill:var(--mute);font-size:13.5px;font-style:italic'));

      // (b) q vs chi_eff banana
      x0 = 14 + bw + gap;
      out.push(rect(x0, y0, bw, bh, 8, 'fill:var(--panel);stroke:var(--rule);stroke-width:1.1'));
      out.push(txt(x0 + bw / 2, 16, '(b) Mass Ratio q vs. Aligned Spin χ_eff', 'fill:var(--ink);font-size:15px;font-weight:700'));
      const q1 = [], q2 = [];
      for (let i = 0; i <= 50; i++) {
        const u = i / 50;
        const q = 0.25 + 0.72 * u;
        const chiMid = 0.34 - 0.42 * Math.pow(q - 0.22, 0.75);
        const w = 0.085 * (1 - 0.4 * u);
        const px = x0 + 36 + ((q - 0.18) / 0.86) * (bw - 56);
        const toY = c => y0 + bh - 28 - ((c + 0.35) / 0.9) * (bh - 44);
        q1.push([px, toY(chiMid + w)]);
        q2.unshift([px, toY(chiMid - w)]);
      }
      out.push(polygon([...q1, ...q2], 'fill:var(--brown);fill-opacity:0.24;stroke:var(--brown);stroke-width:1.8'));
      out.push(txt(x0 + bw * 0.63, y0 + 52, 'Constant 1.5PN phasing', 'fill:var(--brown);font-size:13px;font-weight:700'));
      out.push(txt(x0 + bw / 2, y0 + bh - 8, 'mass ratio  q = m₂ / m₁', 'fill:var(--mute);font-size:13px;font-style:italic'));
      out.push(txt(x0 + 20, y0 + bh / 2, 'χ_eff', 'fill:var(--mute);font-size:13.5px;font-style:italic'));

      // (c) Sky triangulation ring vs 3-detector patch
      x0 = 14 + 2 * (bw + gap);
      out.push(rect(x0, y0, bw, bh, 8, 'fill:var(--panel);stroke:var(--rule);stroke-width:1.1'));
      out.push(txt(x0 + bw / 2, 16, '(c) Sky Localization: 2-IFO vs. 3-IFO', 'fill:var(--ink);font-size:15px;font-weight:700'));
      const cx = x0 + bw / 2, cy = y0 + bh / 2 - 4, rx = 132, ry = 68;
      out.push(`<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" style="fill:var(--bg);stroke:var(--mute);stroke-width:1.2"/>`);
      out.push(line(cx - rx, cy, cx + rx, cy, 'stroke:var(--rule);stroke-width:0.9;stroke-dasharray:3 3'));
      out.push(line(cx, cy - ry, cx, cy + ry, 'stroke:var(--rule);stroke-width:0.9;stroke-dasharray:3 3'));
      // 2-detector broken banana ring
      out.push(`<path d="M ${cx - 88} ${cy + 36} Q ${cx - 10} ${cy - 68} ${cx + 96} ${cy + 18}" fill="none" style="stroke:var(--draw);stroke-width:11;stroke-opacity:0.28;stroke-linecap:round"/>`);
      out.push(`<path d="M ${cx - 88} ${cy + 36} Q ${cx - 10} ${cy - 68} ${cx + 96} ${cy + 18}" fill="none" style="stroke:var(--draw);stroke-width:2.2;stroke-dasharray:5 3"/>`);
      // 3-detector tight intersection
      out.push(`<ellipse cx="${cx + 22}" cy="${cy - 18}" rx="12" ry="7" transform="rotate(-22 ${cx + 22} ${cy - 18})" style="fill:var(--mag);fill-opacity:0.85;stroke:var(--panel);stroke-width:1.3"/>`);
      out.push(txt(cx - 56, cy - 36, 'HL ring (~600 deg²)', 'fill:var(--draw);font-size:12.5px;font-weight:700'));
      out.push(txt(cx + 64, cy - 32, 'HLV (~28 deg²)', 'fill:var(--mag);font-size:12.5px;font-weight:700'));
      out.push(txt(x0 + bw / 2, y0 + bh - 8, 'Mollweide sky map (α, δ)', 'fill:var(--mute);font-size:13px;font-style:italic'));

      return wrapSvg(W, H, out.join(''), 'Three canonical GW parameter degeneracies');
    },

    // Slide 15: Fisher ellipse vs exact banana posterior (Vallisneri 2008)
    'fisher-breakdown'() {
      const W = 480, H = 315;
      const mx = 56, my = 24, mw = 398, mh = 235;
      const out = [];
      out.push(rect(mx, my, mw, mh, 4, 'fill:var(--panel);stroke:var(--rule);stroke-width:1.1'));
      const toX = ci => mx + ((ci - 0.1) / 1.25) * mw;
      const toY = d => my + mh * (1 - (d - 10) / 62);
      // Shaded unphysical region cos iota > 1
      const xWall = toX(1.0);
      out.push(rect(xWall, my, mx + mw - xWall, mh, 0, 'fill:var(--truth);fill-opacity:0.09'));
      out.push(line(xWall, my, xWall, my + mh, 'stroke:var(--truth);stroke-width:1.8;stroke-dasharray:6 4'));
      out.push(txt((xWall + mx + mw) / 2, my + 24, 'Unphysical', 'fill:var(--truth);font-size:13px;font-weight:700'));
      out.push(txt((xWall + mx + mw) / 2, my + 40, 'cos ι > 1', 'fill:var(--truth);font-size:12.5px'));

      // Exact banana contour inside cos iota <= 1
      const top = [], bot = [];
      for (let i = 0; i <= 50; i++) {
        const ci = 0.28 + 0.715 * (i / 50);
        const dMid = 44 * (0.5 * (1 + ci * ci));
        const half = 6.2;
        top.push([toX(ci), toY(dMid + half)]);
        bot.unshift([toX(ci), toY(dMid - half)]);
      }
      out.push(polygon([...top, ...bot], 'fill:var(--draw);fill-opacity:0.25;stroke:var(--draw);stroke-width:2.2'));

      // Fisher Gaussian ellipse centered at (0.85, 38) tilted and spilling past cos iota = 1
      const ellPts = [];
      const cx = 0.84, cy = 37.8;
      for (let k = 0; k <= 64; k++) {
        const a = (2 * Math.PI * k) / 64;
        const u = 0.34 * Math.cos(a), v = 4.2 * Math.sin(a);
        const ci = cx + u;
        const d = cy + 38 * u + v;
        ellPts.push([toX(ci), toY(d)]);
      }
      out.push(polygon(ellPts, 'fill:none;stroke:var(--truth);stroke-width:2.3;stroke-dasharray:6 4'));
      out.push(circle(toX(cx), toY(cy), 5, 'fill:var(--mag);stroke:var(--panel);stroke-width:1.5'));

      out.push(txt(toX(0.45), toY(25), 'Exact posterior', 'fill:var(--draw);font-size:14.5px;font-weight:700'));
      out.push(txt(toX(0.62), toY(54), 'Fisher 2σ ellipse', 'fill:var(--truth);font-size:14.5px;font-weight:700'));
      out.push(txt(mx + mw / 2, H - 12, 'cos ι', 'fill:var(--ink);font-size:16px;font-style:italic'));
      out.push(`<text x="18" y="${my + mh / 2}" text-anchor="middle" transform="rotate(-90 18 ${my + mh / 2})" style="font-family:'Times New Roman',Times,serif;fill:var(--ink);font-size:16px;font-style:italic">d_L [Mpc]</text>`);
      return wrapSvg(W, H, out.join(''), 'Fisher ellipse spilling past physical boundary compared to exact banana posterior');
    },

    // Slide 16: 4-step MCMC recipe SVGs
    'mcmc-step1'() {
      const W = 420, H = 165, out = [];
      out.push(`<ellipse cx="210" cy="86" rx="125" ry="44" transform="rotate(-18 210 86)" style="fill:var(--draw);fill-opacity:0.16;stroke:var(--draw);stroke-width:1.5"/>`);
      out.push(`<ellipse cx="210" cy="86" rx="68" ry="22" transform="rotate(-18 210 86)" style="fill:var(--draw);fill-opacity:0.22;stroke:var(--draw);stroke-width:1.2"/>`);
      out.push(circle(155, 102, 28, 'fill:none;stroke:var(--brown);stroke-width:1.6;stroke-dasharray:4 3'));
      out.push(line(155, 102, 180, 91, 'stroke:var(--mag);stroke-width:2.2'));
      out.push(circle(155, 102, 4.5, 'fill:var(--ink)'));
      out.push(circle(180, 91, 4.5, 'fill:var(--mag)'));
      out.push(txt(144, 122, 'θ_t', 'fill:var(--ink);font-size:15px;font-style:italic'));
      out.push(txt(196, 86, 'θ′', 'fill:var(--mag);font-size:15px;font-style:italic;font-weight:700'));
      out.push(txt(330, 34, 'Proposal q(θ′|θ_t)', 'fill:var(--brown);font-size:14px;font-weight:700'));
      return wrapSvg(W, H, out.join(''), 'MCMC proposal step');
    },
    'mcmc-step2'() {
      const W = 420, H = 165, out = [];
      out.push(`<ellipse cx="210" cy="86" rx="125" ry="44" transform="rotate(-18 210 86)" style="fill:var(--draw);fill-opacity:0.16;stroke:var(--draw);stroke-width:1.5"/>`);
      const chain = [[115, 118], [142, 108], [166, 98], [192, 92], [224, 80], [250, 74]];
      out.push(poly(chain, 'stroke:var(--mag);stroke-width:2'));
      chain.forEach(([x, y]) => out.push(circle(x, y, 3.6, 'fill:var(--mag)')));
      // Rejected jump
      out.push(line(192, 92, 182, 42, 'stroke:var(--truth);stroke-width:1.6;stroke-dasharray:4 3'));
      out.push(txt(182, 36, '× reject', 'fill:var(--truth);font-size:13.5px;font-weight:700'));
      out.push(txt(285, 128, '✓ uphill always accepted', 'fill:var(--eq-green);font-size:13.5px;font-weight:700'));
      return wrapSvg(W, H, out.join(''), 'Metropolis-Hastings accept and reject');
    },
    'mcmc-step3'() {
      const W = 420, H = 165, out = [];
      // Cold bimodal density vs hot flattened bridge
      const xs = Array.from({ length: 100 }, (_, i) => 24 + (372 * i) / 99);
      const cold = xs.map(x => {
        const u = (x - 24) / 372;
        const p = Math.exp(-Math.pow((u - 0.25) / 0.08, 2)) + 0.85 * Math.exp(-Math.pow((u - 0.76) / 0.08, 2));
        return [x, 142 - p * 105];
      });
      const hot = xs.map(x => {
        const u = (x - 24) / 372;
        const p = Math.pow(Math.exp(-Math.pow((u - 0.25) / 0.08, 2)) + 0.85 * Math.exp(-Math.pow((u - 0.76) / 0.08, 2)) + 0.06, 0.22);
        return [x, 142 - p * 56];
      });
      out.push(poly(cold, 'stroke:var(--draw);stroke-width:2.4'));
      out.push(poly(hot, 'stroke:var(--brown);stroke-width:2.2;stroke-dasharray:6 3'));
      out.push(txt(115, 28, 'Cold β = 1 (target)', 'fill:var(--draw);font-size:13.5px;font-weight:700'));
      out.push(txt(215, 76, 'Hot β ≪ 1 bridges modes', 'fill:var(--brown);font-size:13.5px;font-weight:700'));
      return wrapSvg(W, H, out.join(''), 'Parallel tempering heated chain bridging bimodal posterior');
    },
    'mcmc-step4'() {
      const W = 420, H = 165, out = [];
      const rnd = U.seededUniform(42);
      // Burn-in shade
      out.push(rect(24, 16, 84, 122, 0, 'fill:var(--truth);fill-opacity:0.10'));
      out.push(line(108, 16, 108, 138, 'stroke:var(--truth);stroke-width:1.4;stroke-dasharray:4 3'));
      let v = -2.2;
      const trace = [];
      for (let i = 0; i < 140; i++) {
        v = i < 30 ? v * 0.86 + 0.16 * U.standardNormal(rnd) : 0.72 * v + 0.45 * U.standardNormal(rnd);
        trace.push([24 + (372 * i) / 139, 78 - v * 22]);
      }
      out.push(poly(trace, 'stroke:var(--ink);stroke-width:1.4'));
      out.push(txt(66, 30, 'burn-in', 'fill:var(--truth);font-size:13px;font-weight:700'));
      out.push(txt(255, 30, 'stationary mixing (thin by τ_int)', 'fill:var(--draw);font-size:13px;font-weight:700'));
      out.push(txt(210, 155, 'MCMC iteration t', 'fill:var(--mute);font-size:13px;font-style:italic'));
      return wrapSvg(W, H, out.join(''), 'MCMC burn-in and stationary mixing trace plot');
    },

    // Slide 17: Nested sampling prior volume compression
    'nested-compression'() {
      const W = 460, H = 330;
      const mx = 54, mw = 382;
      const out = [];
      // Top panel: ln L vs -ln X
      const ty = 24, th = 122;
      out.push(rect(mx, ty, mw, th, 4, 'fill:var(--panel);stroke:var(--rule);stroke-width:1.1'));
      out.push(txt(mx + mw / 2, 15, 'Likelihood climbs as prior volume shrinks  (X_k ≈ e^{−k/N_live})', 'fill:var(--ink);font-size:14px;font-weight:700'));
      const xs = Array.from({ length: 120 }, (_, i) => (18 * i) / 119); // u = -ln X
      const logL = u => 34 * (1 - Math.exp(-u / 3.4));
      const toX = u => mx + (u / 18) * mw;
      const toYt = v => ty + th - 10 - (v / 38) * (th - 18);
      out.push(poly(xs.map(u => [toX(u), toYt(logL(u))]), 'stroke:var(--draw);stroke-width:2.3'));
      out.push(txt(mx - 8, ty + th / 2, 'ln L', 'fill:var(--draw);font-size:14px;font-style:italic', 'end'));

      // Bottom panel: posterior weight L(X) dX = L(u) e^{-u} du
      const by = 174, bh = 120;
      out.push(rect(mx, by, mw, bh, 4, 'fill:var(--panel);stroke:var(--rule);stroke-width:1.1'));
      out.push(txt(mx + mw / 2, 165, 'Posterior mass  w(u) ∝ L(X) X  peaks at the typical set', 'fill:var(--ink);font-size:14px;font-weight:700'));
      const logW = xs.map(u => logL(u) - u);
      const maxLW = Math.max(...logW);
      const wVals = logW.map(v => Math.exp(v - maxLW));
      const toYb = v => by + bh - 8 - v * (bh - 20);
      const areaPts = [[toX(0), toYb(0)], ...xs.map((u, i) => [toX(u), toYb(wVals[i])]), [toX(18), toYb(0)]];
      out.push(polygon(areaPts, 'fill:var(--mag);fill-opacity:0.25;stroke:var(--mag);stroke-width:2.2'));
      // Peak marker H_KL
      const peakIdx = wVals.indexOf(Math.max(...wVals));
      const uPeak = xs[peakIdx];
      out.push(line(toX(uPeak), ty, toX(uPeak), by + bh, 'stroke:var(--brown);stroke-width:1.4;stroke-dasharray:4 3'));
      out.push(txt(toX(uPeak) + 8, by + 26, '−ln X ≈ H_KL', 'fill:var(--brown);font-size:13.5px;font-weight:700', 'start'));
      out.push(txt(mx + mw / 2, H - 10, 'Compression  −ln X  (prior → peak)', 'fill:var(--ink);font-size:14.5px;font-style:italic'));
      return wrapSvg(W, H, out.join(''), 'Nested sampling prior-volume compression and typical set weight peak');
    },

    // Slide 19: Relative Binning speedup
    'relbin-speedup'() {
      const W = 1040, H = 220;
      const out = [];
      // Left: rapid oscillation Re[h(f)]
      const lx = 54, ly = 26, lw = 445, lh = 154;
      out.push(rect(lx, ly, lw, lh, 4, 'fill:var(--panel);stroke:var(--rule);stroke-width:1.1'));
      out.push(txt(lx + lw / 2, 16, 'Raw waveform Re[h̃(f)]: 10⁵ bins needed to track fast phase', 'fill:var(--ink);font-size:14.5px;font-weight:700'));
      const p1 = Array.from({ length: 320 }, (_, i) => {
        const u = i / 319;
        const amp = Math.pow(0.18 + u, -0.42) * 0.42;
        const y = amp * Math.cos(145 * Math.pow(0.2 + u, -0.65));
        return [lx + 8 + u * (lw - 16), ly + lh / 2 - y * (lh * 0.44)];
      });
      out.push(poly(p1, 'stroke:var(--draw);stroke-width:1.5'));
      out.push(txt(lx + lw / 2, H - 14, 'Frequency f [Hz]  (Δf = 1/T ≈ 0.008 Hz for BNS)', 'fill:var(--mute);font-size:13.5px;font-style:italic'));

      out.push(txt(522, ly + lh / 2 + 4, '÷ h̃₀(f) →', 'fill:var(--brown);font-size:15px;font-weight:700'));

      // Right: smooth ratio h(f) / h_0(f) with coarse bins
      const rx = 566, ry = 26, rw = 452, rh = 154;
      out.push(rect(rx, ry, rw, rh, 4, 'fill:var(--panel);stroke:var(--rule);stroke-width:1.1'));
      out.push(txt(rx + rw / 2, 16, 'Heterodyned ratio r(f) = h̃(f)/h̃₀(f): smooth across ~10² bins!', 'fill:var(--ink);font-size:14.5px;font-weight:700'));
      const ratio = u => 0.55 * Math.sin(3.4 * u + 0.3) + 0.28 * Math.cos(1.6 * u);
      const p2 = Array.from({ length: 160 }, (_, i) => {
        const u = i / 159;
        return [rx + 10 + u * (rw - 20), ry + rh / 2 - ratio(u) * (rh * 0.42)];
      });
      // Coarse bin nodes (non-uniformly spaced like Zackay et al. 2018)
      const nodes = [0, 0.05, 0.11, 0.18, 0.27, 0.38, 0.51, 0.66, 0.82, 1.0];
      nodes.forEach(u => {
        const px = rx + 10 + u * (rw - 20);
        out.push(line(px, ry + 6, px, ry + rh - 6, 'stroke:var(--rule);stroke-width:1;stroke-dasharray:3 3'));
      });
      const piecewise = nodes.map(u => [rx + 10 + u * (rw - 20), ry + rh / 2 - ratio(u) * (rh * 0.42)]);
      out.push(poly(p2, 'stroke:var(--mute);stroke-width:1.6'));
      out.push(poly(piecewise, 'stroke:var(--mag);stroke-width:2.3'));
      piecewise.forEach(([x, y]) => out.push(circle(x, y, 4, 'fill:var(--mag);stroke:var(--panel);stroke-width:1.2')));
      out.push(txt(rx + rw / 2, H - 14, 'Piecewise-linear summary bins: 10³–10⁴× faster likelihood!', 'fill:var(--mag);font-size:13.5px;font-weight:700'));
      return wrapSvg(W, H, out.join(''), 'Relative binning heterodyned waveform ratio speedup');
    },

    // Slide 20: GWTC-3/4 Primary BH mass distribution (selection bias vs astrophysical)
    'gwtc-population'() {
      const W = 490, H = 335;
      const mx = 62, my = 26, mw = 404, mh = 248;
      const out = [];
      out.push(rect(mx, my, mw, mh, 4, 'fill:var(--panel);stroke:var(--rule);stroke-width:1.1'));
      out.push(txt(mx + mw / 2, 16, 'Primary BH Mass Spectrum: Raw vs. Selection-Corrected', 'fill:var(--ink);font-size:15px;font-weight:700'));
      const toX = m => mx + ((m - 5) / 80) * mw;
      const toY = logR => my + mh * (1 - (logR - (-3.2)) / 3.8);

      for (const m of [10, 20, 35, 50, 70]) {
        out.push(line(toX(m), my, toX(m), my + mh, 'stroke:var(--rule);stroke-width:0.8;stroke-dasharray:2 3'));
        out.push(txt(toX(m), my + mh + 17, String(m), 'fill:var(--mute);font-size:13px'));
      }
      const ms = Array.from({ length: 160 }, (_, i) => 6 + (78 * i) / 159);
      // Power-law + Peak astro rate (peaks at ~10 Msun and ~35 Msun, dropoff > 70 Msun)
      const astroRate = m => {
        const turnOn = 1 / (1 + Math.exp(-(m - 7.5) / 0.9));
        const pl = 1.8 * Math.pow(m / 10, -3.2);
        const pk10 = 0.95 * Math.exp(-0.5 * Math.pow((m - 10.2) / 1.9, 2));
        const pk35 = 0.085 * Math.exp(-0.5 * Math.pow((m - 34.5) / 4.2, 2));
        const hiCut = 1 / (1 + Math.exp((m - 74) / 6));
        return Math.max(1e-4, turnOn * hiCut * (pl + pk10 + pk35));
      };
      // Observed (selection-weighted by ~ m^2.2) normalized for visual comparison
      const obsRate = m => astroRate(m) * Math.pow(m / 18, 2.15) * 0.45;

      // Uncertainty band around astro rate
      const bandHi = [], bandLo = [], astroPts = [], obsPts = [];
      ms.forEach(m => {
        const lr = Math.log10(astroRate(m));
        const err = 0.22 + 0.005 * Math.max(0, m - 40);
        astroPts.push([toX(m), Math.min(my + mh - 2, toY(lr))]);
        bandHi.push([toX(m), Math.max(my + 2, toY(lr + err))]);
        bandLo.unshift([toX(m), Math.min(my + mh - 2, toY(lr - err))]);
        obsPts.push([toX(m), Math.min(my + mh - 2, Math.max(my + 2, toY(Math.log10(obsRate(m)))))]);
      });
      out.push(polygon([...bandHi, ...bandLo], 'fill:var(--draw);fill-opacity:0.22'));
      out.push(poly(astroPts, 'stroke:var(--draw);stroke-width:2.5'));
      out.push(poly(obsPts, 'stroke:var(--brown);stroke-width:2.2;stroke-dasharray:6 4'));

      out.push(txt(toX(14), toY(0.32), '~10 M_☉ peak', 'fill:var(--draw);font-size:13px;font-weight:700', 'start'));
      out.push(txt(toX(36), toY(-0.55), '~35 M_☉ overdensity', 'fill:var(--draw);font-size:13px;font-weight:700', 'start'));
      out.push(txt(toX(50), toY(0.05), 'Detected (Malmquist-biased)', 'fill:var(--brown);font-size:13px;font-weight:700'));
      out.push(txt(toX(22), toY(-2.45), 'True astrophysical dR/dm₁', 'fill:var(--draw);font-size:13.5px;font-weight:700'));
      out.push(txt(mx + mw / 2, H - 12, 'Primary black-hole mass m₁ [M_☉]', 'fill:var(--ink);font-size:15px;font-style:italic'));
      out.push(`<text x="20" y="${my + mh / 2}" text-anchor="middle" transform="rotate(-90 20 ${my + mh / 2})" style="font-family:'Times New Roman',Times,serif;fill:var(--ink);font-size:14.5px;font-style:italic">log₁₀ dR / dm₁ (arb.)</text>`);
      return wrapSvg(W, H, out.join(''), 'Selection-biased vs selection-corrected primary BH mass distribution');
    },

    // Slide 25: SBC / PP-plot diagnostic archetypes
    'sbc-archetypes'() {
      const W = 440, H = 220;
      const mx = 52, my = 20, mw = 210, mh = 160;
      const out = [];
      out.push(rect(mx, my, mw, mh, 4, 'fill:var(--panel);stroke:var(--rule);stroke-width:1.1'));
      const toX = p => mx + p * mw;
      const toY = p => my + (1 - p) * mh;
      // 95% KS band
      const bandTop = [], bandBot = [];
      for (let i = 0; i <= 40; i++) {
        const p = i / 40;
        const w = 1.96 * Math.sqrt(p * (1 - p) / 150);
        bandTop.push([toX(p), toY(Math.min(1, p + w))]);
        bandBot.unshift([toX(p), toY(Math.max(0, p - w))]);
      }
      out.push(polygon([...bandTop, ...bandBot], 'fill:var(--mute);fill-opacity:0.18'));
      out.push(line(toX(0), toY(0), toX(1), toY(1), 'stroke:var(--ink);stroke-width:1.6;stroke-dasharray:5 3'));

      const ps = Array.from({ length: 60 }, (_, i) => i / 59);
      // Overconfident (S-curve: below diag for p<0.5, above for p>0.5 in rank CDF, or below diagonal in central credibility!)
      const over = ps.map(p => [toX(p), toY(Math.max(0, Math.min(1, p - 0.17 * Math.sin(Math.PI * p))))]);
      const under = ps.map(p => [toX(p), toY(Math.max(0, Math.min(1, p + 0.16 * Math.sin(Math.PI * p))))]);
      const shifted = ps.map(p => [toX(p), toY(Math.pow(p, 1.55))]);
      out.push(poly(over, 'stroke:var(--truth);stroke-width:2.2'));
      out.push(poly(under, 'stroke:var(--draw);stroke-width:2.2'));
      out.push(poly(shifted, 'stroke:var(--brown);stroke-width:2;stroke-dasharray:4 3'));

      out.push(txt(mx + mw / 2, H - 10, 'Nominal credibility (1 − α)', 'fill:var(--ink);font-size:13.5px;font-style:italic'));
      out.push(`<text x="16" y="${my + mh / 2}" text-anchor="middle" transform="rotate(-90 16 ${my + mh / 2})" style="font-family:'Times New Roman',Times,serif;fill:var(--ink);font-size:13.5px;font-style:italic">Empirical coverage</text>`);

      // Legend on right
      const lx = mx + mw + 16;
      const leg = [
        { y: 44, col: 'var(--ink)', dash: '5 3', txt: 'Calibrated (ideal)' },
        { y: 76, col: 'var(--draw)', dash: '', txt: 'Conservative (safe)' },
        { y: 108, col: 'var(--truth)', dash: '', txt: 'Overconfident (danger!)' },
        { y: 140, col: 'var(--brown)', dash: '4 3', txt: 'Biased / OOD shift' },
      ];
      leg.forEach(l => {
        out.push(line(lx, l.y, lx + 24, l.y, `stroke:${l.col};stroke-width:2.2;${l.dash ? 'stroke-dasharray:' + l.dash : ''}`));
        out.push(txt(lx + 30, l.y + 4, l.txt, 'fill:var(--ink);font-size:13.5px', 'start'));
      });
      return wrapSvg(W, H, out.join(''), 'SBC empirical coverage PP-plot diagnostic archetypes');
    },

    // Slide 22b: How NPE, NLE, and NRE map onto Bayes' theorem
    'sbi-bayes-map'() {
      const W = 1040, H = 228;
      const out = [];
      // Top box: Forward simulator generating joint (theta, x)
      out.push(rect(285, 8, 470, 44, 8, 'fill:var(--sea);fill-opacity:0.55;stroke:var(--ink);stroke-width:1.4'));
      out.push(txt(520, 27, 'Physics Simulator + Prior:   (θᵢ, xᵢ) ~ p(θ) p(x | θ) = p(θ, x)', 'fill:var(--ink);font-size:15px;font-weight:700'));
      out.push(txt(520, 44, 'Same forward simulations feed all three neural SBI families', 'fill:var(--mute);font-size:13px;font-style:italic'));

      // Three branches
      const cols = [
        { x: 24,  w: 312, col: 'var(--mag)',      title: 'NPE / FMPE',   eq: 'q_φ(θ | x)  ≈  p(θ | x)',            loss: 'Loss: −E[log q_φ(θ | x)]',            post: 'Direct amortized draws θ ~ q_φ(θ | x_obs)' },
        { x: 364, w: 312, col: 'var(--draw)',     title: 'NLE',          eq: 'q_φ(x | θ)  ≈  p(x | θ)',            loss: 'Loss: −E[log q_φ(x | θ)]',            post: 'Explicit Bayes: MCMC on q_φ(x_obs | θ) p(θ)' },
        { x: 704, w: 312, col: 'var(--eq-green)', title: 'NRE / TMNRE',  eq: 'r_ω(θ, x)  ≈  p(x | θ) / p(x)',      loss: 'Loss: Binary cross-entropy (joint vs marg)', post: 'Explicit Bayes: p(θ | x_obs) ≈ r_ω(θ, x_obs) p(θ)' },
      ];
      cols.forEach(c => {
        const cx = c.x + c.w / 2;
        // Arrow down from simulator
        out.push(line(520, 52, cx, 78, 'stroke:var(--mute);stroke-width:1.5'));
        out.push(polygon([[cx - 4.5, 72], [cx + 4.5, 72], [cx, 79]], 'fill:var(--mute)'));
        // Box
        out.push(rect(c.x, 80, c.w, 88, 9, `fill:var(--panel);stroke:${c.col};stroke-width:1.8`));
        out.push(rect(c.x, 80, c.w, 24, 8, `fill:${c.col};fill-opacity:0.12`));
        out.push(txt(cx, 97, `${c.title}:  ${c.eq}`, `fill:${c.col};font-size:14.2px;font-weight:700`));
        out.push(txt(cx, 125, c.loss, 'fill:var(--ink);font-size:13.5px'));
        out.push(txt(cx, 150, c.post, 'fill:var(--mute);font-size:13px;font-style:italic'));
        // Arrow down to unified Bayes posterior
        out.push(line(cx, 168, 520, 190, `stroke:${c.col};stroke-width:1.6`));
      });
      // Bottom unified box: Same Bayesian Posterior
      out.push(rect(240, 188, 560, 34, 8, 'fill:var(--panel);stroke:var(--mag);stroke-width:2'));
      out.push(txt(520, 210, 'Target Inverse-Problem Solution:   the exact Bayesian posterior  p(θ | x_obs)', 'fill:var(--ink);font-size:15px;font-weight:700'));
      return wrapSvg(W, H, out.join(''), 'How NPE, NLE, and NRE learn different factors of Bayes theorem');
    },
  };

  function renderAll() {
    document.querySelectorAll('.svgfig[data-figure]').forEach(box => {
      const fn = figures[box.dataset.figure];
      box.innerHTML = fn ? fn() : `<p class="aside">Missing figure: ${esc(box.dataset.figure)}</p>`;
    });
  }
  renderAll();
  new MutationObserver(renderAll).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', renderAll);
})();
