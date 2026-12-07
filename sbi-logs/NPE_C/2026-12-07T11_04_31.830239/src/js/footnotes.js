// Margin footnotes (Grantland / The Ringer style) & Page-view endnotes.
(() => {
  let openMarker = null, pageView = false;
  const allMarkers = [];
  const deckBarHeight = () => document.querySelector('.deckbar')?.getBoundingClientRect().height ?? 0;

  function scrollNoteIntoView(el) {
    const box = el.getBoundingClientRect(), margin = 16;
    if (box.top >= deckBarHeight() + margin && box.bottom <= window.innerHeight - margin) return;
    const tooTall = box.height > window.innerHeight - deckBarHeight() - 2 * margin;
    const top = tooTall ? box.top + window.scrollY - deckBarHeight() - margin
                        : box.bottom + window.scrollY - window.innerHeight + margin;
    window.scrollTo({ top: Math.max(0, top) });
  }
  function scrollMarkerIntoView(el) {
    const box = el.getBoundingClientRect();
    const mid = (deckBarHeight() + window.innerHeight) / 2;
    window.scrollTo({ top: Math.max(0, box.top + window.scrollY - mid) });
  }
  function flash(el) { el.classList.remove('fn-flash'); void el.offsetWidth; el.classList.add('fn-flash'); }

  document.querySelectorAll('.slide').forEach(slide => {
    const notes = [...slide.querySelectorAll('span.fn')];
    if (!notes.length) return;
    const endnotes = document.createElement('aside');
    endnotes.className = 'fn-endnotes';
    endnotes.setAttribute('aria-label', 'Notes');
    endnotes.innerHTML = '<h3>Notes &amp; Citations</h3><ol></ol>';
    slide.append(endnotes);
    const list = endnotes.querySelector('ol');

    notes.forEach((note, idx) => {
      const num = String(idx + 1);
      const marker = document.createElement('button');
      marker.type = 'button';
      marker.className = 'fn-marker';
      marker.textContent = num;
      marker.setAttribute('aria-label', `Footnote ${num}`);
      marker.setAttribute('aria-expanded', 'false');
      note.before(marker);
      note.classList.replace('fn', 'fn-note');
      note.setAttribute('role', 'note');

      const heading = document.createElement('span');
      heading.className = 'fn-number';
      heading.textContent = num;
      const closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'fn-close';
      closeBtn.textContent = '×';
      closeBtn.setAttribute('aria-label', 'Close footnote');
      closeBtn.addEventListener('click', e => { e.stopPropagation(); close(); });
      note.prepend(heading);
      note.append(closeBtn);
      marker.fnNote = note;

      const item = document.createElement('li');
      item.id = `fn-${slide.id}-${num}`;
      const back = document.createElement('a');
      back.href = '#';
      back.className = 'fn-back';
      back.textContent = '↩';
      back.setAttribute('aria-label', 'Back to text');
      back.addEventListener('click', e => { e.preventDefault(); scrollMarkerIntoView(marker); flash(marker); });
      item.append(back);
      list.append(item);
      marker.fnItem = item;
      allMarkers.push(marker);

      marker.addEventListener('click', e => {
        e.stopPropagation();
        if (pageView) { scrollNoteIntoView(item); flash(item); return; }
        openMarker === marker ? close() : open(marker);
      });
      note.addEventListener('click', e => e.stopPropagation());
    });
  });

  function place() {
    if (!openMarker) return;
    const note = openMarker.fnNote;
    const barBottom = document.querySelector('.deckbar')?.getBoundingClientRect().bottom ?? 0;
    const mTop = openMarker.getBoundingClientRect().top;
    const maxTop = window.innerHeight - note.offsetHeight - 12;
    note.style.top = Math.max(barBottom + 12, Math.min(mTop - 14, maxTop)) + 'px';
  }
  function open(marker) {
    close();
    openMarker = marker;
    marker.setAttribute('aria-expanded', 'true');
    marker.fnNote.classList.add('open');
    place();
  }
  function close() {
    if (!openMarker) return;
    openMarker.setAttribute('aria-expanded', 'false');
    openMarker.fnNote.classList.remove('open');
    openMarker = null;
  }

  window.addEventListener('scroll', place, { passive: true });
  window.addEventListener('resize', place);
  document.addEventListener('click', close);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });

  function setPageView(on) {
    if (on === pageView) return;
    pageView = on;
    close();
    allMarkers.forEach(m => on ? m.fnItem.prepend(m.fnNote) : m.after(m.fnNote));
  }
  document.addEventListener('deck:change', e => {
    setPageView(Boolean(e.detail?.pageView));
    if (!openMarker) return;
    if (e.detail?.slideChanged || openMarker.closest('.step:not(.shown)')) close();
  });
})();
