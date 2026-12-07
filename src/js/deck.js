// Slide deck engine: click-to-reveal steps, Page view notes mode, keyboard nav, pinned controls, light/dark toggle.
(() => {
  const slides = [...document.querySelectorAll('.slide')];
  const selectBox = document.getElementById('deck-sel');
  const prevBtn = document.getElementById('deck-prev');
  const nextBtn = document.getElementById('deck-next');
  const counter = document.getElementById('deck-count');
  const showAllBox = document.getElementById('deck-showall');
  const pageViewBox = document.getElementById('deck-pageview');
  const themeBtn = document.getElementById('deck-theme');
  const progressBar = document.getElementById('deck-progress');
  const deckBar = document.querySelector('.deckbar');

  const SHOW_ALL_KEY = 'gw-desy-show-all';
  const PAGE_VIEW_KEY = 'gw-desy-page-view';
  const THEME_KEY = 'gw-desy-theme';
  const readBool = k => { try { return localStorage.getItem(k) === '1'; } catch { return false; } };
  const saveBool = (k, v) => { try { localStorage.setItem(k, v ? '1' : '0'); } catch {} };

  // Theme toggle (white light mode by default, optional dark mode)
  function applyTheme(mode) {
    const target = mode === 'dark' ? 'dark' : 'light';
    document.documentElement.dataset.theme = target;
    try { localStorage.setItem(THEME_KEY, target); } catch {}
    themeBtn.textContent = target === 'dark' ? '☀ Light' : '☾ Dark';
  }
  const savedTheme = (() => { try { return localStorage.getItem(THEME_KEY); } catch { return null; } })();
  applyTheme(savedTheme === 'dark' ? 'dark' : 'light');
  themeBtn.addEventListener('click', () => {
    const darkNow = document.documentElement.dataset.theme === 'dark';
    applyTheme(darkNow ? 'light' : 'dark');
    themeBtn.blur();
  });

  let showAll = readBool(SHOW_ALL_KEY) || /[?&]all\b/.test(location.search);
  let pageView = readBool(PAGE_VIEW_KEY) || /[?&]page\b/.test(location.search);
  showAllBox.checked = showAll;
  document.body.classList.toggle('show-all', showAll);
  pageViewBox.checked = pageView;

  const stepGroups = slides.map(slide => {
    const groups = [], byKey = new Map();
    slide.querySelectorAll('.step').forEach(el => {
      const k = el.dataset.step;
      if (k !== undefined && byKey.has(k)) { byKey.get(k).push(el); return; }
      const g = [el];
      groups.push(g);
      if (k !== undefined) byKey.set(k, g);
    });
    return groups;
  });

  selectBox.innerHTML = slides.map((s, i) => `<option value="${i}">${i + 1}. ${s.dataset.title}</option>`).join('');
  let currentSlide = -1, nRevealed = 0;

  const announce = slideChanged =>
    document.dispatchEvent(new CustomEvent('deck:change', { detail: { slideChanged, pageView, slideIndex: currentSlide } }));

  function updateControls() {
    const rem = pageView ? 0 : stepGroups[currentSlide].length - nRevealed;
    prevBtn.disabled = currentSlide === 0 && nRevealed === 0;
    nextBtn.disabled = currentSlide === slides.length - 1 && rem === 0;
    counter.textContent = `${currentSlide + 1} / ${slides.length}` + (rem ? ` · ${rem} more` : '');
    if (progressBar) {
      const pct = slides.length > 1 ? (100 * currentSlide) / (slides.length - 1) : 100;
      progressBar.style.width = pct.toFixed(1) + '%';
    }
  }

  function setRevealed(count, { slideChanged = false } = {}) {
    const groups = stepGroups[currentSlide];
    nRevealed = (showAll || pageView) ? groups.length : Math.max(0, Math.min(groups.length, count));
    groups.forEach((g, idx) => g.forEach(el => el.classList.toggle('shown', idx < nRevealed)));
    updateControls();
    announce(slideChanged);
  }

  function setCurrent(index, updateHash) {
    currentSlide = index;
    selectBox.value = String(index);
    if (updateHash && location.hash !== '#' + slides[index].id) {
      history.replaceState(null, '', '#' + slides[index].id);
    }
  }

  function showSlide(index, { revealAll = false, updateHash = true } = {}) {
    index = Math.max(0, Math.min(slides.length - 1, index));
    if (pageView) {
      const top = slides[index].getBoundingClientRect().top + window.scrollY - deckBar.getBoundingClientRect().height;
      setCurrent(index, updateHash);
      updateControls();
      window.scrollTo({ top: Math.max(0, top) });
      return;
    }
    const slideChanged = index !== currentSlide;
    if (slideChanged) {
      setCurrent(index, updateHash);
      slides.forEach((s, i) => { s.hidden = i !== index; });
      window.scrollTo(0, 0);
    }
    setRevealed(revealAll ? Infinity : 0, { slideChanged });
  }

  function forward() {
    if (!pageView && nRevealed < stepGroups[currentSlide].length) setRevealed(nRevealed + 1);
    else if (currentSlide < slides.length - 1) showSlide(currentSlide + 1);
  }
  function backward() {
    if (!pageView && nRevealed > 0 && !showAll) setRevealed(nRevealed - 1);
    else if (currentSlide > 0) showSlide(currentSlide - 1, { revealAll: true });
  }

  function slideAtScroll() {
    const line = deckBar.getBoundingClientRect().bottom + window.innerHeight * 0.25;
    let idx = 0;
    slides.forEach((s, i) => { if (s.getBoundingClientRect().top <= line) idx = i; });
    return idx;
  }
  window.addEventListener('scroll', () => {
    if (!pageView) return;
    const idx = slideAtScroll();
    if (idx !== currentSlide) { setCurrent(idx, true); updateControls(); }
  }, { passive: true });

  function setPageView(on) {
    pageView = on;
    document.body.classList.toggle('page-view', on);
    showAllBox.disabled = on;
    document.querySelectorAll('details.derivation').forEach(d => {
      if (on) { d.dataset.wasOpen = d.open ? '1' : ''; d.open = true; }
      else d.open = d.dataset.wasOpen === '1';
    });
    slides.forEach((s, i) => {
      s.hidden = !on && i !== currentSlide;
      stepGroups[i].flat().forEach(el => el.classList.toggle('shown', on || showAll));
    });
    if (on) {
      announce(true);
      requestAnimationFrame(() => showSlide(currentSlide));
    } else {
      const idx = currentSlide;
      currentSlide = -1;
      showSlide(idx, { revealAll: true });
    }
  }

  selectBox.addEventListener('change', () => { showSlide(+selectBox.value); selectBox.blur(); });
  prevBtn.addEventListener('click', backward);
  nextBtn.addEventListener('click', forward);

  document.addEventListener('keydown', e => {
    if (e.target.closest('input,select,textarea,button,summary,[contenteditable]')) return;
    const fwd = pageView ? ['ArrowRight'] : ['ArrowRight', 'PageDown', ' '];
    const bwd = pageView ? ['ArrowLeft'] : ['ArrowLeft', 'PageUp'];
    if (fwd.includes(e.key)) { e.preventDefault(); forward(); }
    else if (bwd.includes(e.key)) { e.preventDefault(); backward(); }
  });

  document.addEventListener('click', e => {
    if (pageView) return;
    const slide = e.target.closest('.slide.tslide');
    if (!slide || e.target.closest('a,button,input,select,label,textarea,canvas,summary,details,.fn-note')) return;
    if (window.getSelection && String(window.getSelection()).length) return;
    if (nRevealed < stepGroups[currentSlide].length) setRevealed(nRevealed + 1);
  });

  showAllBox.addEventListener('change', () => {
    showAll = showAllBox.checked;
    document.body.classList.toggle('show-all', showAll);
    saveBool(SHOW_ALL_KEY, showAll);
    setRevealed(showAll ? Infinity : 0);
    showAllBox.blur();
  });
  pageViewBox.addEventListener('change', () => {
    saveBool(PAGE_VIEW_KEY, pageViewBox.checked);
    setPageView(pageViewBox.checked);
    pageViewBox.blur();
  });

  // "Things to look out for": clickable answer toggles in reading modes
  document.querySelectorAll('details.lookout li').forEach(item => {
    const ans = item.querySelector('.lookout-answer');
    if (!ans) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'lookout-toggle';
    const upd = () => {
      const open = item.classList.contains('open');
      btn.textContent = open ? '▾ answer' : '▸ answer';
      btn.setAttribute('aria-expanded', String(open));
    };
    btn.addEventListener('click', () => { item.classList.toggle('open'); upd(); });
    ans.before(btn);
    upd();
  });

  // Pinned app control bands + equation band hide/show tabs
  new ResizeObserver(() =>
    document.documentElement.style.setProperty('--deckbar-height', deckBar.getBoundingClientRect().height + 'px')
  ).observe(deckBar);

  document.querySelectorAll('.ctl.pinned').forEach(band => {
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.className = 'pin-tab';
    const upd = () => {
      const c = band.classList.contains('collapsed');
      tab.textContent = c ? '▾ show controls' : '▴ hide controls';
      tab.setAttribute('aria-expanded', String(!c));
    };
    tab.addEventListener('click', () => { band.classList.toggle('collapsed'); upd(); });
    const tabs = document.createElement('div');
    tabs.className = 'pin-tabs';
    tabs.appendChild(tab);
    band.appendChild(tabs);
    upd();
    const slide = band.closest('.slide');
    new ResizeObserver(() =>
      slide.style.setProperty('--pinned-height', band.getBoundingClientRect().height + 'px')
    ).observe(band);
  });

  document.querySelectorAll('.ctl-eq').forEach(band => {
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'eq-toggle';
    const upd = () => {
      const h = band.classList.contains('eq-hidden');
      toggle.textContent = h ? '▾ show equations' : '▴ hide equations';
      toggle.setAttribute('aria-expanded', String(!h));
    };
    toggle.addEventListener('click', () => { band.classList.toggle('eq-hidden'); upd(); });
    const pinnedTabs = band.closest('.slide')?.querySelector('.ctl.pinned .pin-tabs');
    if (pinnedTabs) { toggle.classList.add('pin-tab'); pinnedTabs.prepend(toggle); }
    else band.querySelector('.wrap').prepend(toggle);
    upd();
  });

  const slideFromHash = () => {
    const idx = slides.findIndex(s => '#' + s.id === location.hash);
    return idx < 0 ? 0 : idx;
  };
  window.addEventListener('hashchange', () => showSlide(slideFromHash(), { updateHash: false }));

  const startSlide = slideFromHash();
  if (pageView) {
    currentSlide = startSlide;
    setPageView(true);
    window.addEventListener('load', () =>
      Promise.resolve(window.MathJax?.startup?.promise).then(() => showSlide(startSlide, { updateHash: false }))
    );
  } else {
    showSlide(startSlide, { updateHash: false });
  }
})();
