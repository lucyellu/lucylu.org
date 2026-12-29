// Shared header tools for the pages with the .eden-nav bar (blog index, research, search, CV):
// a glass pill after the site nav holding the day/night switch.
// The choice is saved as 'reader-theme' ('paper' or 'night'), the same key blog posts and the
// App Garden read, so it follows the reader from page to page.
// Load it in <head> without defer so a saved night choice applies before the page paints.
(() => {
  const root = document.documentElement;
  const get = k => { try { return localStorage.getItem(k); } catch { return null; } };
  const set = (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };
  if (get('reader-theme') === 'night') root.dataset.theme = 'night';

  const MOON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';
  const SUN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg>';

  const build = () => {
    const nav = document.querySelector('.eden-nav');
    if (!nav || nav.querySelector('.site-tools')) return;
    const tools = document.createElement('div');
    tools.className = 'site-tools';
    tools.setAttribute('role', 'group');
    tools.setAttribute('aria-label', 'Display');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'site-dark-toggle';
    const sync = () => {
      const night = root.dataset.theme === 'night';
      btn.innerHTML = night ? SUN : MOON;
      btn.setAttribute('aria-pressed', String(night));
      const label = night ? 'Switch to light mode' : 'Switch to dark mode';
      btn.setAttribute('aria-label', label);
      btn.title = label;
    };
    btn.addEventListener('click', () => {
      const next = root.dataset.theme === 'night' ? 'paper' : 'night';
      root.dataset.theme = next;
      set('reader-theme', next);
      sync();
    });
    sync();
    tools.append(btn);
    nav.append(tools);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build);
  else build();
})();
