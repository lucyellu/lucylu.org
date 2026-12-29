// Blog posts: night mode (dark Flowerboy), text size, index drawer, progress line and current-section label.
(() => {
  if (!document.querySelector('script[src*="/eden-ambient.js"]')) {
    const s = document.createElement('script');
    s.src = '/eden-ambient.js?v=84bfbf61';
    s.defer = true;
    document.head.appendChild(s);
  }
  const root = document.documentElement;
  const store = {
    get: k => { try { return localStorage.getItem(k); } catch { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
  };

  // Normalize any saved legacy 'sepia' choice back to 'paper' (light Flowerboy)
  const savedTheme = store.get('reader-theme');
  if (savedTheme && savedTheme !== 'night' && savedTheme !== 'paper') {
    root.dataset.theme = 'paper';
    store.set('reader-theme', 'paper');
  } else if (savedTheme === 'night') {
    root.dataset.theme = 'night';
  }

  const MOON_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';
  const SUN_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg>';

  // Every page on lucylu.org shares one header: wordmark on the left, the site nav on the right.
  // Posts add their reading tools (text size, night, index) in a second pill beside the nav.
  const NAV_LINKS =
    '<a href="/">Home</a>' +
    '<a href="/research/">Research</a>' +
    '<a href="/blog/" aria-current="page">Blog</a>' +
    '<a href="/apps/">Apps</a>' +
    '<a href="#contact">Contact</a>';
  const topbar = document.querySelector('.topbar');
  const topbarLeft = topbar?.querySelector('.topbar-left');
  const topbarRight = topbar?.querySelector('.topbar-right');
  if (topbar && topbarLeft && !topbar.classList.contains('site-reader-bar')) {
    topbar.classList.add('site-reader-bar');
    const wordmark = document.createElement('a');
    wordmark.className = 'eden-wordmark reader-wordmark';
    wordmark.href = '/';
    wordmark.setAttribute('aria-label', 'Lucy Lu, home');
    wordmark.innerHTML = '<span aria-hidden="true"><svg class="lu-flower" viewBox="-80.4 -86.4 166 166" width="1em" height="1em" style="vertical-align:-0.14em"><path fill="#a7abeb" d="M-16,-30 C-36,-76 -6,-92 14,-82 C28,-74 20,-42 18,-26 C56,-56 88,-34 80,-6 C72,18 42,10 26,12 C62,40 48,80 18,78 C-4,76 -6,42 -12,26 C-34,68 -74,62 -76,30 C-78,4 -42,0 -28,-8 C-74,-18 -82,-54 -52,-68 C-30,-78 -22,-46 -16,-30 Z"/><circle r="18" fill="#e0b45d"/></svg></span>Lucy Lu';
    const back = topbarLeft.querySelector('.back, .eden-wordmark');
    if (back) back.replaceWith(wordmark); else topbarLeft.prepend(wordmark);
    topbarLeft.querySelector('.reader-site-nav')?.remove();

    const siteNav = document.createElement('nav');
    siteNav.className = 'eden-nav-links reader-site-nav';
    siteNav.setAttribute('aria-label', 'Main navigation');
    siteNav.innerHTML = NAV_LINKS;
    if (topbarRight) {
      const tools = document.createElement('div');
      tools.className = 'reader-tools';
      tools.setAttribute('role', 'group');
      tools.setAttribute('aria-label', 'Reading tools');
      tools.append(...topbarRight.childNodes);
      topbarRight.append(siteNav, tools);
    } else {
      topbar.append(siteNav);
    }
  }
  document.querySelectorAll('.eden-nav-links a[href="/research/#contact"], .eden-nav-links a[href="/#contact"]').forEach(a => a.setAttribute('href', '#contact'));

  // The Contact card and footer line from /research/, as on every main page.
  if (!document.querySelector('script[src*="/site-contact.js"]')) {
    const s = document.createElement('script');
    s.src = '/site-contact.js?v=a9164096';
    s.defer = true;
    document.head.appendChild(s);
  }

  // Upgrade any legacy Paper/Sepia/Night .themes group into a single Night Mode toggle button
  document.querySelectorAll('.themes').forEach(group => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'night-toggle';
    btn.setAttribute('data-night-toggle', '');
    group.replaceWith(btn);
  });

  const nightBtns = [...document.querySelectorAll('[data-night-toggle]')];
  const sizeBtns = [...document.querySelectorAll('[data-size-btn]')];
  const syncPressed = () => {
    const isNight = root.dataset.theme === 'night';
    const size = root.dataset.size || 'm';
    nightBtns.forEach(b => {
      b.setAttribute('aria-pressed', String(isNight));
      b.setAttribute('aria-label', isNight ? 'Switch to light Flowerboy mode' : 'Switch to dark Flowerboy night mode');
      b.innerHTML = (isNight ? SUN_SVG : MOON_SVG) + '<span>' + (isNight ? 'Day' : 'Night') + '</span>';
    });
    sizeBtns.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.sizeBtn === size)));
  };
  nightBtns.forEach(b => b.addEventListener('click', () => {
    const next = root.dataset.theme === 'night' ? 'paper' : 'night';
    root.dataset.theme = next;
    store.set('reader-theme', next);
    syncPressed();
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
