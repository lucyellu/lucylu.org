// Blog posts: theme, text size, index drawer, progress line and the current-section label.
(() => {
  if (!document.querySelector('script[src*="/eden-ambient.js"]')) {
    const s = document.createElement('script');
    s.src = '/eden-ambient.js';
    s.defer = true;
    document.head.appendChild(s);
  }
  const root = document.documentElement;
  const store = {
    get: k => { try { return localStorage.getItem(k); } catch { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
  };

  // theme + size (the inline head script already applied any saved choice before first paint)
  const themeBtns = [...document.querySelectorAll('[data-theme-btn]')];
  const sizeBtns = [...document.querySelectorAll('[data-size-btn]')];
  const syncPressed = () => {
    const theme = root.dataset.theme || 'paper', size = root.dataset.size || 'm';
    themeBtns.forEach(b => b.setAttribute('aria-pressed', b.dataset.themeBtn === theme));
    sizeBtns.forEach(b => b.setAttribute('aria-pressed', b.dataset.sizeBtn === size));
  };
  themeBtns.forEach(b => b.addEventListener('click', () => {
    root.dataset.theme = b.dataset.themeBtn; store.set('reader-theme', b.dataset.themeBtn); syncPressed();
  }));
  sizeBtns.forEach(b => b.addEventListener('click', () => {
    // keep the paragraph you're reading in place while the text reflows
    const anchor = [...document.querySelectorAll('.body > *')].find(el => el.getBoundingClientRect().bottom > 80);
    const before = anchor?.getBoundingClientRect().top;
    root.dataset.size = b.dataset.sizeBtn; store.set('reader-size', b.dataset.sizeBtn); syncPressed();
    if (anchor) window.scrollBy(0, anchor.getBoundingClientRect().top - before);
  }));
  syncPressed();

  // index drawer
  const indexBtn = document.querySelector('.index-btn');
  const toc = document.getElementById('toc');
  const setOpen = open => {
    if (!toc) return;
    toc.hidden = !open; indexBtn.setAttribute('aria-expanded', open);
  };
  indexBtn?.addEventListener('click', e => { e.stopPropagation(); setOpen(toc.hidden); });
  toc?.addEventListener('click', e => { if (e.target.closest('a')) setOpen(false); });
  document.addEventListener('click', e => { if (toc && !toc.hidden && !toc.contains(e.target)) setOpen(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && toc && !toc.hidden) { setOpen(false); indexBtn.focus(); } });

  // progress line + current section
  const bar = document.querySelector('.progress span');
  const label = document.querySelector('.topbar .current');
  const chapters = [...document.querySelectorAll('.chapter')];
  const tocLinks = toc ? [...toc.querySelectorAll('a')] : [];
  const title = label?.textContent || '';
  let current = null, queued = false;
  const update = () => {
    queued = false;
    const max = document.documentElement.scrollHeight - innerHeight;
    if (bar) bar.style.transform = `scaleX(${max > 0 ? Math.min(1, scrollY / max) : 0})`;
    let here = null;
    for (const c of chapters) if (c.getBoundingClientRect().top < innerHeight * 0.3) here = c;
    if (here !== current) {
      current = here;
      if (label) label.textContent = here?.dataset.label || title;
      tocLinks.forEach(a => a.classList.toggle('is-current', here && a.hash === '#' + here.id));
    }
  };
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(update); } };
  addEventListener('scroll', queue, { passive: true });
  addEventListener('resize', queue);
  update();
})();
