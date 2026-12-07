// Resizable plot heights, hide/show figure toggles, and draggable column dividers for explorer slides.
(() => {
  const PREFIX = 'gw-desy-layout-';
  const MIN_H = 150, MAX_H = 1100, MIN_COL = 240, COLLAPSED_COL = '210px';
  const WIDE = matchMedia('(min-width: 901px)');
  const read = k => { try { return localStorage.getItem(PREFIX + k); } catch { return null; } };
  const write = (k, v) => { try { v === null ? localStorage.removeItem(PREFIX + k) : localStorage.setItem(PREFIX + k, v); } catch {} };
  const updaters = [];

  function setHeight(box, h) {
    if (h === null) { box.style.height = ''; box.style.minHeight = ''; box.style.aspectRatio = ''; return; }
    box.style.height = h + 'px';
    box.style.minHeight = '0';
    box.style.aspectRatio = 'auto';
  }

  document.querySelectorAll('.slide .fig[id]').forEach(box => {
    const key = 'h-' + box.id;
    const saved = read(key);
    if (saved !== null) setHeight(box, Math.max(MIN_H, Math.min(MAX_H, +saved)));

    const grip = document.createElement('div');
    grip.className = 'fig-grip';
    grip.title = 'Drag to resize plot height; double-click to reset';
    grip.setAttribute('role', 'separator');
    grip.setAttribute('aria-orientation', 'horizontal');
    box.appendChild(grip);

    grip.addEventListener('pointerdown', e => {
      e.preventDefault();
      grip.setPointerCapture(e.pointerId);
      const startY = e.clientY, startH = box.getBoundingClientRect().height;
      document.body.classList.add('fig-resizing-rows');
      const move = ev => setHeight(box, Math.round(Math.max(MIN_H, Math.min(MAX_H, startH + ev.clientY - startY))));
      const stop = () => {
        grip.removeEventListener('pointermove', move);
        document.body.classList.remove('fig-resizing-rows');
        write(key, String(Math.round(box.getBoundingClientRect().height)));
      };
      grip.addEventListener('pointermove', move);
      grip.addEventListener('pointerup', stop, { once: true });
      grip.addEventListener('pointercancel', stop, { once: true });
    });
    grip.addEventListener('dblclick', () => { setHeight(box, null); write(key, null); });
  });

  document.querySelectorAll('.slide figure').forEach(figure => {
    const box = figure.querySelector('.fig[id]');
    const caption = figure.querySelector(':scope > figcaption');
    if (!box || !caption || figure.closest('.flow-strip')) return;
    const key = 'hide-' + box.id;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'fig-hide';
    const apply = hidden => {
      figure.classList.toggle('fig-collapsed', hidden);
      btn.textContent = hidden ? '▸ show' : '▴ hide';
      btn.setAttribute('aria-expanded', String(!hidden));
    };
    btn.addEventListener('click', () => {
      const hidden = !figure.classList.contains('fig-collapsed');
      apply(hidden);
      write(key, hidden ? '1' : null);
      updaters.forEach(fn => fn());
    });
    caption.appendChild(btn);
    apply(read(key) === '1');
  });

  document.querySelectorAll('[data-layout]').forEach(grid => {
    const key = 'col-' + grid.dataset.layout;
    const defaults = grid.dataset.columns.split(/\s+/).map(Number);
    const cols = [...grid.children].filter(c => !c.hasAttribute('data-layout-span'));
    let weights = (read(key) || '').split(' ').map(Number);
    if (weights.length !== cols.length || !weights.every(w => w > 0)) weights = [...defaults];
    const isCollapsed = col => {
      const figs = col.matches('figure') ? [col] : [...col.querySelectorAll('figure')];
      return figs.length > 0 && figs.every(f => f.classList.contains('fig-collapsed'));
    };

    const dividers = cols.slice(0, -1).map((_, idx) => {
      const div = document.createElement('div');
      div.className = 'col-divider';
      div.title = 'Drag to resize columns; double-click to reset';
      div.setAttribute('role', 'separator');
      div.setAttribute('aria-orientation', 'vertical');
      grid.appendChild(div);
      div.addEventListener('pointerdown', e => {
        e.preventDefault();
        div.setPointerCapture(e.pointerId);
        const widths = cols.map(c => c.getBoundingClientRect().width);
        const left = cols[idx], right = cols[idx + 1];
        const startX = left.getBoundingClientRect().left;
        const pairW = widths[idx] + widths[idx + 1];
        const gap = right.getBoundingClientRect().left - left.getBoundingClientRect().right;
        document.body.classList.add('fig-resizing-columns');
        const move = ev => {
          const lw = Math.max(MIN_COL, Math.min(pairW - MIN_COL, ev.clientX - startX - gap / 2));
          widths[idx] = lw;
          widths[idx + 1] = pairW - lw;
          weights = widths.map(w => +(w / 100).toFixed(3));
          update();
        };
        const stop = () => {
          div.removeEventListener('pointermove', move);
          document.body.classList.remove('fig-resizing-columns');
          write(key, weights.join(' '));
        };
        div.addEventListener('pointermove', move);
        div.addEventListener('pointerup', stop, { once: true });
        div.addEventListener('pointercancel', stop, { once: true });
      });
      div.addEventListener('dblclick', () => { weights = [...defaults]; write(key, null); update(); });
      return div;
    });

    function placeDividers() {
      const gBox = grid.getBoundingClientRect();
      dividers.forEach((div, idx) => {
        const l = cols[idx].getBoundingClientRect(), r = cols[idx + 1].getBoundingClientRect();
        const ok = !isCollapsed(cols[idx]) && !isCollapsed(cols[idx + 1]) && l.width > 0 && r.width > 0;
        div.hidden = !ok;
        if (!ok) return;
        div.style.left = ((l.right + r.left) / 2 - gBox.left) + 'px';
        div.style.top = (Math.max(l.top, r.top) - gBox.top) + 'px';
        div.style.height = Math.max(40, Math.min(l.bottom, r.bottom) - Math.max(l.top, r.top)) + 'px';
      });
    }
    function update() {
      if (!WIDE.matches) {
        grid.style.removeProperty('--columns');
        grid.removeAttribute('data-layout-active');
        dividers.forEach(d => { d.hidden = true; });
        return;
      }
      const colState = cols.map(isCollapsed);
      const allCol = colState.every(Boolean);
      grid.style.setProperty('--columns', cols.map((_, i) =>
        colState[i] && !allCol ? COLLAPSED_COL : `minmax(0, ${weights[i]}fr)`).join(' '));
      grid.setAttribute('data-layout-active', '');
      requestAnimationFrame(placeDividers);
    }
    updaters.push(update);
    WIDE.addEventListener('change', update);
    new ResizeObserver(() => requestAnimationFrame(placeDividers)).observe(grid);
    update();
  });
})();
