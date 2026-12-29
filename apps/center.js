/* App Center — a store-style front end over the same window.APP_GARDEN data.
   URL resolution mirrors app.js exactly so both front ends launch identically. */
(function () {
  const PALETTES = {
    dusk:   ['#7a2840', '#d8806a'],
    rose:   ['#a02060', '#ff60c0'],
    ocean:  ['#1a2a78', '#4080e8'],
    stone:  ['#2c2b29', '#57544f'],
    violet: ['#2c2b29', '#57544f'],
    mint:   ['#1a5848', '#60c0a0'],
    honey:  ['#785828', '#e8b860'],
    ember:  ['#7a2818', '#e88058'],
    slate:  ['#28484c', '#5a7878']
  };

  const THEMES = [
    { id: 'eden',     name: 'Eden',     scheme: 'light', swatch: 'linear-gradient(135deg,#ffaf7b,#7b8fe6 55%,#ffb3c1)', color: '#fbf4ea' },
    { id: 'metal',    name: 'Metal',    scheme: 'dark',  swatch: 'linear-gradient(135deg,#63646d,#2b2b2f)', color: '#131315' },
    { id: 'paper',    name: 'Paper',    scheme: 'light', swatch: 'linear-gradient(135deg,#e8e3d9,#c8bfa8)', color: '#e8e3d9' },
    { id: 'ash',      name: 'Warm ash', scheme: 'dark',  swatch: 'linear-gradient(135deg,#1a1612,#3a3128)', color: '#1a1612' }
  ];

  const TABS = [
    { id: 'today', name: 'Today', icon: '<path d="M12 21v-8"></path><path d="M12 13c0-3.3-2.7-6-6-6 0 3.3 2.7 6 6 6z"></path><path d="M12 13c0-2.8 2.2-5 5-5 0 2.8-2.2 5-5 5z"></path>' },
    { id: 'apps', name: 'Apps', icon: '<rect x="3.5" y="3.5" width="7" height="7" rx="2"></rect><rect x="13.5" y="3.5" width="7" height="7" rx="2"></rect><rect x="3.5" y="13.5" width="7" height="7" rx="2"></rect><rect x="13.5" y="13.5" width="7" height="7" rx="2"></rect>' },
    { id: 'categories', name: 'Categories', icon: '<path d="M12 3l8 4.5-8 4.5-8-4.5z"></path><path d="M4 12.5l8 4.5 8-4.5"></path><path d="M4 16.5l8 4.5 8-4.5"></path>' },
    { id: 'play', name: 'Play', icon: '<circle cx="12" cy="12" r="2.2"></circle><circle cx="12" cy="5.5" r="2.3"></circle><circle cx="18.2" cy="10" r="2.3"></circle><circle cx="15.8" cy="17.3" r="2.3"></circle><circle cx="8.2" cy="17.3" r="2.3"></circle><circle cx="5.8" cy="10" r="2.3"></circle>' }
  ];

  const MODE_KEY = 'appGarden.mode';
  const THEME_KEY = 'appGarden.theme.v2';
  const TAB_KEY = 'appCenter.tab';
  const MODES = ['local', 'public'];

  const SORT_KEY = 'appGarden.sort.v2';
  const SORTS = [
    { id: 'modified', name: 'Most recently updated', heading: 'All apps · recently updated' },
    { id: 'created', name: 'Date created', heading: 'All apps · newest first' },
    { id: 'category', name: 'Category', heading: '' },
    { id: 'alpha', name: 'Name A–Z', heading: 'All apps · A–Z' },
    { id: 'used', name: 'Last used', heading: 'All apps · last opened' }
  ];
  // Sort ids that have been renamed, so a saved preference still resolves.
  const SORT_ALIASES = { added: 'created' };
  const RECENT_KEY = 'appGarden.recentlyUsed';
  const RECENT_LIMIT = 6;

  // Hosts that are only reachable from this machine / this LAN.
  const PRIVATE_HOST = /^(localhost|127\.|0\.0\.0\.0|\[?::1|192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/i;

  function defaultMode() {
    if (window.location.protocol === 'file:') return 'local';
    if (!PRIVATE_HOST.test(window.location.hostname || '')) return 'public';
    return 'local';
  }

  // Is this Lucy? Local buttons only make sense on her own machines: the launcher, a local or LAN copy of
  // the site, or a browser she has marked once by opening /apps/?owner=1 (?owner=0 unmarks it). Everyone
  // else gets "Get" (add to Home Screen) where Local would be, and never sees the LAN addresses.
  const OWNER_KEY = 'appGarden.owner';
  const OWNER = (function () {
    try {
      const flag = new URLSearchParams(window.location.search).get('owner');
      if (flag === '1') localStorage.setItem(OWNER_KEY, '1');
      if (flag === '0') localStorage.removeItem(OWNER_KEY);
    } catch (e) { /* storage disabled */ }
    if (window.APP_GARDEN_LAUNCHER === true) return true;
    if (defaultMode() === 'local') return true;
    try { return localStorage.getItem(OWNER_KEY) === '1'; } catch (e) { return false; }
  })();

  const state = {
    mode: OWNER ? readStored(MODE_KEY, MODES, defaultMode()) : 'public',
    theme: readTheme(),
    tab: readStored(TAB_KEY, TABS.map(t => t.id), 'today'),
    sort: readSort(),
    detail: null,
    filter: null,
    query: ''
  };

  function readTheme() {
    let saved = null;
    try { saved = localStorage.getItem(THEME_KEY); } catch (e) { /* ignore */ }
    if (saved === 'machined') saved = 'metal';
    let id = THEMES.some(t => t.id === saved) ? saved : 'eden';
    // Day/night is shared with the rest of the site ('reader-theme'): keep the palette, swap the scheme.
    const site = readStored('reader-theme', ['night', 'paper'], null);
    const dark = THEMES.find(t => t.id === id).scheme === 'dark';
    if (site === 'night' && !dark) id = readStored('appGarden.lastDark', ['metal', 'ash'], 'metal');
    if (site === 'paper' && dark) id = readStored('appGarden.lastLight', ['eden', 'paper'], 'eden');
    return id;
  }

  let data = null;
  let catById = {};
  let catIndex = {};
  let toastTimer = null;
  let recentUse = {};

  function readStored(key, allowed, fallback) {
    try {
      const saved = localStorage.getItem(key);
      if (allowed.indexOf(saved) !== -1) return saved;
    } catch (e) { /* storage disabled */ }
    return fallback;
  }

  function writeStored(key, value) {
    try { localStorage.setItem(key, value); } catch (e) { /* ignore */ }
  }

  function readSort() {
    let saved = null;
    try { saved = localStorage.getItem(SORT_KEY); } catch (e) { /* storage disabled */ }
    saved = SORT_ALIASES[saved] || saved;
    return SORTS.some(s => s.id === saved) ? saved : 'modified';
  }

  /* ------------------------------------------------------------ url logic */

  function isLauncherMode() {
    return window.APP_GARDEN_LAUNCHER === true;
  }

  function isPublicUrl(url) {
    if (!url || url === '#') return false;
    if (!/^https?:\/\//i.test(url)) return false;
    return !PRIVATE_HOST.test(url.replace(/^https?:\/\//i, ''));
  }

  // Local target: launcher route or a local/LAN url. Never falls back to web. Only for Lucy (see OWNER).
  function localHref(app) {
    if (!OWNER) return '';
    if (isLauncherMode() && app.launchId) {
      return '/launch/' + encodeURIComponent(app.launchId);
    }
    if (app.url && app.url !== '#' && !isPublicUrl(app.url)) return app.url;
    return '';
  }

  // Web target: only ever a real deployed url — never a LAN address.
  function publicHref(app) {
    if (app.publicUrl) return app.publicUrl;
    if (isPublicUrl(app.url)) return app.url;
    return '';
  }

  // "Get" target for visitors: an app hosted here under /apps/<folder>/ has a manifest and Home Screen
  // icon, and its page opens the add-to-Home-Screen sheet (install.js) when the address ends in ?install.
  const HOSTED_APP = /^https:\/\/(?:www\.)?lucylu\.org\/apps\/([\w-]+)\/?/i;
  function installHref(app) {
    if (OWNER || app.status !== 'live') return '';
    const m = HOSTED_APP.exec(publicHref(app));
    return m ? '/apps/' + m[1] + '/?install' : '';
  }

  const TOUCH = window.matchMedia('(pointer: coarse)').matches;

  function isLive(app) {
    return app.status === 'live' && Boolean(localHref(app) || publicHref(app));
  }

  function isModeLive(app) {
    if (app.status !== 'live') return false;
    return Boolean(state.mode === 'public' ? publicHref(app) : localHref(app));
  }

  function unavailableTag(app) {
    if (app.status !== 'live') return 'Soon';
    return state.mode === 'public' ? 'Local only' : 'Web only';
  }

  /* --------------------------------------------------------------- helpers */

  function escapeHtml(str) {
    return String(str || '').replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function el(html) {
    const t = document.createElement('template');
    t.innerHTML = html.trim();
    return t.content.firstElementChild;
  }

  function paletteOf(app) {
    const cat = catById[app.category];
    return PALETTES[cat && cat.palette] || PALETTES.dusk;
  }

  function palVars(app) {
    const p = paletteOf(app);
    const i = catIndex[app.category] || 0;
    return '--pal-a:' + p[0] + ';--pal-b:' + p[1] + ';--pal-i:' + i + ';';
  }

  function catVars(cat, i) {
    const p = PALETTES[cat.palette] || PALETTES.dusk;
    return '--pal-a:' + p[0] + ';--pal-b:' + p[1] + ';--pal-i:' + i + ';';
  }

  // Newest first. Apps with no date sink to the bottom; because most apps share
  // a date, name is the tiebreak so the order is stable and visibly ordered.
  function byDate(field) {
    return function (a, b) {
      const av = a[field] || '';
      const bv = b[field] || '';
      if (av !== bv) {
        if (!av) return 1;
        if (!bv) return -1;
        return bv.localeCompare(av);
      }
      return a.name.localeCompare(b.name);
    };
  }

  // Most recently opened first; never-opened apps fall to the bottom.
  function byUse(a, b) {
    const av = recentUse[a.id] || 0;
    const bv = recentUse[b.id] || 0;
    if (av !== bv) return bv - av;
    return a.name.localeCompare(b.name);
  }

  function isoDay(ms) {
    const d = new Date(ms);
    return isNaN(d) ? '' : d.toISOString().slice(0, 10);
  }

  // 'category' keeps the apps.js order inside each category section. Every
  // other sort drops the grouping and orders the whole library at once —
  // see viewApps(), which switches between the two layouts.
  function sortApps(list) {
    if (state.sort === 'alpha') {
      return list.slice().sort((a, b) => a.name.localeCompare(b.name));
    }
    if (state.sort === 'created') return list.slice().sort(byDate('dateCreated'));
    if (state.sort === 'modified') return list.slice().sort(byDate('dateModified'));
    if (state.sort === 'used') return list.slice().sort(byUse);
    return list;
  }

  function sortHeading() {
    const def = SORTS.find(s => s.id === state.sort);
    return (def && def.heading) || 'All apps';
  }

  // When sorting by date, show it on the row so the ordering is legible.
  function rowMeta(app) {
    if (state.sort === 'created') return app.dateCreated || '';
    if (state.sort === 'modified') return app.dateModified || '';
    if (state.sort === 'used') {
      return recentUse[app.id] ? isoDay(recentUse[app.id]) : 'never opened';
    }
    return '';
  }

  function appsIn(catId) {
    return sortApps(data.apps.filter(a => a.category === catId));
  }

  // Last-opened timestamps, refreshed once per render so sorting and the row
  // labels agree on the same snapshot.
  function readRecent() {
    try {
      const raw = localStorage.getItem(RECENT_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (e) { /* ignore */ }
    return {};
  }

  function recordOpen(appId) {
    try {
      const recent = readRecent();
      recent[appId] = Date.now();
      localStorage.setItem(RECENT_KEY, JSON.stringify(recent));
    } catch (e) { /* ignore */ }
  }

  function recentApps() {
    return Object.keys(recentUse)
      .map(id => data.apps.find(a => a.id === id))
      .filter(app => app && isLive(app))
      .sort((a, b) => recentUse[b.id] - recentUse[a.id])
      .slice(0, RECENT_LIMIT);
  }

  function initial(app) {
    return escapeHtml((app.name || '?').trim().charAt(0).toUpperCase());
  }

  // Icons: the borderless, full-bleed copy in icons/bleed/ (tools/make-bleed-icons.py) where there is one,
  // so the tile's own rounded corners don't cut into an icon's old corners or outline; else the original.
  function iconSrcAttrs(app) {
    const m = /^icons\/([^/]+)\.(png|ico)$/i.exec(app.icon || '');
    if (!m) return 'src="' + escapeHtml(app.icon || '') + '"';
    return 'src="icons/bleed/' + escapeHtml(m[1]) + '.png" data-fallback="' + escapeHtml(app.icon) + '"';
  }
  document.addEventListener('error', function (e) {
    const img = e.target;
    if (img && img.tagName === 'IMG' && img.dataset.fallback) {
      const src = img.dataset.fallback;
      delete img.dataset.fallback;
      img.src = src;
    }
  }, true);

  function iconMarkup(app, cls) {
    if (app.icon) {
      return '<img class="' + cls + '" ' + iconSrcAttrs(app) + ' alt="" />';
    }
    return '<div class="' + cls.replace('icon', 'mono').replace('row-icon', 'row-mono') +
      '" style="' + palVars(app) + '">' + initial(app) + '</div>';
  }

  /* ---------------------------------------------------------------- toast */

  function showToast(app, href) {
    const toast = document.getElementById('toast');
    document.getElementById('toast-name').textContent = (/\?install$/.test(href || '') ? 'Getting ' : 'Opening ') + app.name;
    document.getElementById('toast-url').textContent = href;
    toast.classList.add('is-open');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, 3600);
  }

  function hideToast() {
    document.getElementById('toast').classList.remove('is-open');
  }

  /* ----------------------------------------------------------- components */

  function openPill(app, extraClass) {
    const loc = app.status === 'live' ? localHref(app) : '';
    const web = app.status === 'live' ? publicHref(app) : '';
    if (!loc && !web) {
      return '<span class="pill pill-off">' + escapeHtml(unavailableTag(app)) + '</span>';
    }
    const base = 'pill' + (extraClass ? ' ' + extraClass : '');
    const get = installHref(app);
    if (get) {
      // Visitors: Get sits where Local would. On phones a row shows just Get; tap the row for Open.
      const getPill = '<a class="' + base + (TOUCH ? '' : ' pill-secondary') + '" data-launch="' + escapeHtml(app.id) + '" ' +
        'href="' + escapeHtml(get) + '" target="_blank" rel="noopener" ' +
        'title="Add ' + escapeHtml(app.name) + ' to your Home Screen">Get</a>';
      if (!extraClass && window.matchMedia('(max-width: 680px)').matches) return '<div class="pill-group">' + getPill + '</div>';
      return '<div class="pill-group">' + getPill +
        '<a class="' + base + (TOUCH ? ' pill-secondary' : '') + '" data-launch="' + escapeHtml(app.id) + '" ' +
        'href="' + escapeHtml(web) + '" target="_blank" rel="noopener" ' +
        'title="Open ' + escapeHtml(app.name) + ' in the browser">Open</a></div>';
    }
    // On phones, rows show one button (the preferred one) so names have room.
    if (loc && web && !extraClass && window.matchMedia('(max-width: 680px)').matches) {
      const only = state.mode === 'public'
        ? Object.assign({}, app, { url: '', launchId: '' })
        : Object.assign({}, app, { publicUrl: '' });
      if (state.mode !== 'public' || publicHref(only)) return openPill(only, extraClass);
    }
    const both = Boolean(loc && web);
    const localCls = base + (both && state.mode === 'public' ? ' pill-secondary' : '');
    const webCls = base + (both && state.mode === 'local' ? ' pill-secondary' : '');
    let html = '<div class="pill-group">';
    if (loc) {
      html += '<a class="' + localCls + '" data-launch="' + escapeHtml(app.id) + '" ' +
        'href="' + escapeHtml(loc) + '" target="_blank" rel="noopener" ' +
        'title="Open local version of ' + escapeHtml(app.name) + '">Local</a>';
    }
    if (web) {
      html += '<a class="' + webCls + '" data-launch="' + escapeHtml(app.id) + '" ' +
        'href="' + escapeHtml(web) + '" target="_blank" rel="noopener" ' +
        'title="Open web version of ' + escapeHtml(app.name) + '">Web</a>';
    }
    html += '</div>';
    return html;
  }

  function rowMarkup(app) {
    const live = isLive(app);
    const icon = app.icon
      ? '<img class="row-icon" ' + iconSrcAttrs(app) + ' alt="" />'
      : '<div class="row-mono" style="' + palVars(app) + '">' + initial(app) + '</div>';
    const sub = [app.tagline, rowMeta(app)].filter(Boolean).join(' · ');
    return '' +
      '<div class="row' + (live ? '' : ' is-off') + '" role="button" tabindex="0" data-app="' + escapeHtml(app.id) + '">' +
        icon +
        '<div class="row-body">' +
          '<div class="row-name">' + escapeHtml(app.name) + '</div>' +
          '<div class="row-tag">' + escapeHtml(sub) + '</div>' +
        '</div>' +
        openPill(app) +
      '</div>';
  }

  /* ------------------------------------------------ botanical / Matisse charms */

  function charmWashiTape(colors) {
    const angles = [8, 68, 128];
    const strip = 'M-16,-78 L-9,-83 L-1,-78 L8,-83 L15,-78 L18,-81 L19,0 L16,78 L8,83 L0,78 L-8,83 L-15,78 L-18,81 L-19,0 Z';
    let s = '';
    for (let i = 0; i < 3; i++) {
      const col = colors[i % colors.length];
      s += '<path d="' + strip + '" fill="' + col + '" fill-opacity=".62" style="mix-blend-mode:multiply" transform="rotate(' + angles[i] + ')"/>';
    }
    return '<svg viewBox="-100 -100 200 200" aria-hidden="true"><g class="pt">' + s + '</g><circle r="13" fill="#fffcf6" fill-opacity=".86" style="pointer-events:none"/></svg>';
  }

  function charmWashiFlower(n, colors) {
    let s = '';
    const rx = n > 6 ? 17 : 22;
    for (let i = 0; i < n; i++) {
      const col = colors[i % colors.length];
      s += '<ellipse cx="0" cy="-46" rx="' + rx + '" ry="48" fill="' + col + '" fill-opacity=".56" transform="rotate(' + (i * 360 / n) + ')"/>';
    }
    return '<svg viewBox="-100 -100 200 200" aria-hidden="true"><g class="pt">' + s + '</g><circle r="10" fill="#fffcf6" fill-opacity=".82" style="pointer-events:none"/></svg>';
  }

  function charmMatisseFrond(col) {
    return '<svg viewBox="-100 -100 200 200" aria-hidden="true"><g class="pt" fill="' + col + '" fill-opacity=".56">' +
      '<path d="M0,82 C-16,66 -22,52 -54,48 C-48,26 -30,22 -32,8 C-60,-2 -64,-22 -30,-26 C-48,-46 -42,-66 -14,-58 C-10,-78 0,-90 0,-90 C0,-90 10,-78 14,-58 C42,-66 48,-46 30,-26 C64,-22 60,-2 32,8 C30,22 48,26 54,48 C22,52 16,66 0,82 Z"/>' +
      '</g></svg>';
  }

  function charmMatisseBloom(col, dotCol) {
    return '<svg viewBox="-100 -100 200 200" aria-hidden="true"><g class="pt" fill="' + col + '" fill-opacity=".58">' +
      '<path d="M-16,-30 C-36,-76 -6,-92 14,-82 C28,-74 20,-42 18,-26 C56,-56 88,-34 80,-6 C72,18 42,10 26,12 C62,40 48,80 18,78 C-4,76 -6,42 -12,26 C-34,68 -74,62 -76,30 C-78,4 -42,0 -28,-8 C-74,-18 -82,-54 -52,-68 C-30,-78 -22,-46 -16,-30 Z"/>' +
      '</g><circle r="18" fill="' + (dotCol || '#fffcf6') + '" fill-opacity=".85" style="pointer-events:none"/></svg>';
  }

  function charmMatisseTulip(petalCol, leafCol) {
    return '<svg viewBox="-100 -100 200 200" aria-hidden="true"><g class="pt">' +
      '<path d="M0,74 C-44,68 -76,30 -66,-6 C-46,24 -24,42 0,50 C24,42 46,24 66,-6 C76,30 44,68 0,74 Z" fill="' + leafCol + '" fill-opacity=".54"/>' +
      '<path d="M0,54 C-46,42 -64,-12 -46,-54 C-28,-58 -16,-24 -12,-14 C-10,-46 -4,-74 0,-80 C4,-74 10,-46 12,-14 C16,-24 28,-58 46,-54 C64,-12 46,42 0,54 Z" fill="' + petalCol + '" fill-opacity=".62"/>' +
      '</g><circle cy="8" r="13" fill="#f6be32" fill-opacity=".82" style="pointer-events:none"/></svg>';
  }

  const HERO_CHARMS = [
    () => charmWashiTape(['#6276da', '#8a9ef0', '#7e7ae0']),
    () => charmMatisseBloom('#6f86e0', '#f6be32'),
    () => charmWashiFlower(6, ['#667ee0', '#8ca8f0', '#8882e0'])
  ];

  function heroMarkup(app, idx) {
    const cat = catById[app.category];
    const charm = HERO_CHARMS[(idx || 0) % HERO_CHARMS.length]();
    return '' +
      '<div class="hero-wrap">' +
        '<div class="hero-rim"></div>' +
        '<div class="hero" role="button" tabindex="0" data-app="' + escapeHtml(app.id) + '" style="' + palVars(app) + '">' +
          '<div class="hero-charm" aria-hidden="true">' + charm + '</div>' +
          '<div class="hero-eyebrow">Featured' + (cat ? ' · ' + escapeHtml(cat.name) : '') + '</div>' +
          '<div class="hero-head">' +
            (app.icon
              ? '<img class="hero-icon" ' + iconSrcAttrs(app) + ' alt="" />'
              : '<div class="hero-mono" style="' + palVars(app) + '">' + initial(app) + '</div>') +
            '<div>' +
              '<div class="hero-name">' + escapeHtml(app.name) + '</div>' +
              '<div class="hero-tag">' + escapeHtml(app.tagline || '') + '</div>' +
            '</div>' +
          '</div>' +
          '<div class="hero-foot">' +
            (app.description ? '<div class="hero-desc">' + escapeHtml(app.description) + '</div>' : '') +
            '<div class="hero-actions">' + openPill(app, 'pill-hero') + '</div>' +
          '</div>' +
        '</div>' +
      '</div>';
  }

  /* --------------------------------------------------------------- views */

  function viewToday() {
    const featuredIds = Array.isArray(data.featured)
      ? data.featured
      : (data.featured ? [data.featured] : []);
    const featuredList = featuredIds
      .map(id => data.apps.find(a => a.id === id))
      .filter(Boolean);
    if (!featuredList.length && data.apps[0]) featuredList.push(data.apps[0]);
    const featuredSet = new Set(featuredList);

    const recent = recentApps().filter(a => !featuredSet.has(a));
    const others = sortApps(
      data.apps.filter(a => !featuredSet.has(a) && isLive(a) && recent.indexOf(a) === -1)
    ).slice(0, 3);

    const heroBlock = featuredList.length > 1
      ? '<div class="hero-grid">' + featuredList.map((a, i) => heroMarkup(a, i)).join('') + '</div>'
      : (featuredList[0] ? heroMarkup(featuredList[0], 0) : '');

    const todayLabel = new Intl.DateTimeFormat('en-US', {
      weekday: 'long', month: 'long', day: 'numeric'
    }).format(new Date());

    let html = '<div class="title-block">' +
      '<div class="eyebrow">' + escapeHtml(todayLabel) + ' · A personal garden</div>' +
      '<h2 class="view-title">Today</h2></div>' +
      '<div class="section">' + heroBlock + '</div>';

    if (recent.length) {
      html += '<div class="section">' +
        '<div class="section-head"><div class="eyebrow">Recently Used</div></div>' +
        '<div class="stack">' + recent.map(rowMarkup).join('') + '</div></div>';
    }

    if (others.length) {
      html += '<div class="section">' +
        '<div class="section-head"><div class="eyebrow">Also in the garden</div></div>' +
        '<div class="stack">' + others.map(rowMarkup).join('') + '</div></div>';
    }

    html += '<div class="section"><div class="eyebrow" style="text-align:center;font-size:10px;color:var(--faint);">' +
      data.apps.length + ' apps · ' + data.categories.length + ' categories</div></div>';
    return html;
  }

  function matchesQuery(app, q) {
    if (!q) return true;
    const cat = catById[app.category];
    const hay = [app.name, app.tagline, app.description, cat && cat.name].filter(Boolean).join(' ').toLowerCase();
    return hay.indexOf(q) !== -1;
  }

  function renderAppsResults() {
    const q = state.query.trim().toLowerCase();
    const cats = state.filter
      ? data.categories.filter(c => c.id === state.filter)
      : data.categories;

    // Searching or flat sort without category filter: one unified list.
    if (q || (state.sort !== 'category' && !state.filter)) {
      const base = state.filter
        ? appsIn(state.filter)
        : sortApps(data.apps);
      const apps = base.filter(a => matchesQuery(a, q));
      if (!apps.length) {
        return '<div class="empty">No apps match “' + escapeHtml(state.query.trim()) + '”</div>';
      }
      const heading = q
        ? 'Search results'
        : sortHeading();
      return '<div class="section">' +
        '<div class="section-head"><div class="eyebrow">' + escapeHtml(heading) + '</div>' +
        '<div class="section-count">' + apps.length + '</div></div>' +
        '<div class="stack grid-wide">' + apps.map(rowMarkup).join('') + '</div></div>';
    }

    let html = '';
    cats.forEach(function (cat) {
      const apps = appsIn(cat.id);
      if (!apps.length) return;
      html += '<div class="section">' +
        '<div class="section-head"><div class="eyebrow">' + escapeHtml(cat.name) + '</div>' +
        '<div class="section-count">' + apps.length + '</div></div>' +
        '<div class="stack grid-wide">' + apps.map(rowMarkup).join('') + '</div></div>';
    });
    return html;
  }

  function viewSearch() {
    const q = state.query.trim().toLowerCase();
    const apps = sortApps(data.apps).filter(a => matchesQuery(a, q));
    let html = '<div class="title-block">' +
      '<div class="eyebrow">Search · ' + apps.length + (apps.length === 1 ? ' match' : ' matches') + '</div>' +
      '<h2 class="view-title">Results</h2></div>';
    if (!apps.length) {
      return html + '<div class="empty">No apps match “' + escapeHtml(state.query.trim()) + '”</div>';
    }
    return html + '<div class="section">' +
      '<div class="stack grid-wide">' + apps.map(rowMarkup).join('') + '</div></div>';
  }

  function viewApps() {
    const reachable = data.apps.filter(isModeLive).length;
    const where = state.mode === 'public' ? 'on the web' : 'locally';

    let html = '<div class="title-block">' +
      '<h2 class="view-title">Apps</h2>' +
      '<div class="eyebrow" style="margin-top:10px;font-size:10px;">' +
        reachable + ' of ' + data.apps.length + ' open ' + where +
      '</div>';

    if (state.filter || state.sort !== 'category') {
      html += '<div class="chips">';
      if (state.filter) {
        const cat = catById[state.filter];
        html += '<button type="button" class="chip" data-clear-filter="1">' +
          escapeHtml(cat ? cat.name : state.filter) + ' ×</button>';
      }
      if (state.sort !== 'category') {
        const sortDef = SORTS.find(s => s.id === state.sort);
        html += '<span class="chip">Sorted: ' + escapeHtml(sortDef ? sortDef.name : state.sort) + '</span>';
      }
      html += '</div>';
    }
    html += '</div><div id="apps-results">' + renderAppsResults() + '</div>';
    return html;
  }

  function viewCategories() {
    let html = '<div class="title-block"><h2 class="view-title">Categories</h2></div><div class="section"><div class="tiles">';

    data.categories.forEach(function (cat, i) {
      const apps = appsIn(cat.id);
      const withIcons = apps.filter(a => a.icon).slice(0, 3);
      html += '<div class="tile" role="button" tabindex="0" data-cat="' + escapeHtml(cat.id) + '" style="' + catVars(cat, i) + '">' +
        '<div><div class="tile-name">' + escapeHtml(cat.name) + '</div>' +
        '<div class="tile-count">' + apps.length + (apps.length === 1 ? ' app' : ' apps') + '</div></div>' +
        '<div class="tile-icons">' +
          withIcons.map(a => '<img ' + iconSrcAttrs(a) + ' alt="" />').join('') +
        '</div></div>';
    });

    html += '</div></div>';

    const off = sortApps(data.apps.filter(a => !isModeLive(a)));
    if (off.length) {
      html += '<div class="section">' +
        '<div class="section-head"><div class="eyebrow">Not open ' +
        (state.mode === 'public' ? 'on the web' : 'locally') + '</div>' +
        '<div class="section-count">' + off.length + '</div></div>' +
        '<div class="stack">' + off.map(rowMarkup).join('') + '</div></div>';
    }
    return html;
  }

  function viewPlay() {
    return '<div class="title-block">' +
      '<div class="eyebrow">Interactive · Flower Boy</div>' +
      '<h2 class="view-title">Colour <em>playground</em></h2>' +
      '<p class="play-copy">Drag on empty space to pull out a globe, a flower (five kinds) or a bug; the further you drag, the bigger it grows. Bees visit flowers and carry colour from one to the next. Drag an object to throw it, click one to recolour it, and colliding objects trade colours.</p>' +
    '</div>' +
    '<div class="play-wrap">' +
      '<div class="play-tools" role="group" aria-label="Playground controls">' +
        '<button class="play-btn tl" type="button" data-t="globe" aria-pressed="true">Globes</button>' +
        '<button class="play-btn tl" type="button" data-t="flower" aria-pressed="false">Flowers</button>' +
        '<button class="play-btn tl" type="button" data-t="bug" aria-pressed="false">Bugs</button>' +
        '<button class="play-btn tl" type="button" data-t="mix" aria-pressed="false">Mix</button>' +
        '<button class="play-btn play-gv" type="button" id="gv" aria-pressed="true">Gravity on</button>' +
        '<button class="play-btn" type="button" id="sk">Shake</button>' +
        '<button class="play-btn" type="button" id="cr">Clear</button>' +
        '<button class="play-btn eden-only" type="button" id="play-turn">Turn the light</button>' +
      '</div>' +
      '<canvas id="play" class="play-canvas" tabindex="0" aria-label="Physics playground" aria-describedby="play-keys"></canvas>' +
      '<p id="play-keys" class="play-keys">Press Enter or Space while the playground is focused to add an object.</p>' +
    '</div>';
  }

  function routeRow(key, value, active, appId, href) {
    const inner =
      '<div class="route-key">' + escapeHtml(key) + '</div>' +
      '<div class="route-val' + (value ? '' : ' is-empty') + '">' +
        escapeHtml(value || 'not set') + '</div>' +
      (active ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;"><path d="M4 12.5l5 5L20 6.5"></path></svg>' : '');
    if (href) {
      return '<a class="route is-link' + (active ? ' is-active' : '') + '" data-launch="' + escapeHtml(appId) +
        '" href="' + escapeHtml(href) + '" target="_blank" rel="noopener">' + inner + '</a>';
    }
    return '<div class="route' + (active ? ' is-active' : '') + '">' + inner + '</div>';
  }

  function viewDetail(app) {
    const cat = catById[app.category];
    const loc = app.status === 'live' ? localHref(app) : '';
    const web = app.status === 'live' ? publicHref(app) : '';
    const isPub = state.mode === 'public';
    const both = Boolean(loc && web);

    let html = '<div class="title-block">' +
      '<button type="button" class="back-btn" data-back="1">' +
        '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 5L8 12l6.5 7"></path></svg>' +
        'Back</button>' +
      '<div class="detail-head">' +
        (app.icon
          ? '<img class="detail-icon" ' + iconSrcAttrs(app) + ' alt="" />'
          : '<div class="detail-mono" style="' + palVars(app) + '">' + initial(app) + '</div>') +
        '<div style="min-width:0;">' +
          '<div class="detail-name">' + escapeHtml(app.name) + '</div>' +
          '<div class="detail-tag">' + escapeHtml(app.tagline || '') + '</div>' +
          '<div class="chips">' +
            (cat ? '<span class="chip chip-cat" style="' + palVars(app) + '">' + escapeHtml(cat.name) + '</span>' : '') +
            '<span class="chip">' + escapeHtml(app.status === 'live' ? 'Live' : 'Draft') + '</span>' +
          '</div>' +
        '</div>' +
      '</div>';

    const get = installHref(app);
    if (get) {
      html += '<div class="open-wide-group">' +
        '<a class="pill open-wide' + (TOUCH ? '' : ' pill-secondary') + '" data-launch="' + escapeHtml(app.id) +
          '" href="' + escapeHtml(get) + '" target="_blank" rel="noopener">' + (TOUCH ? 'Add to Home Screen' : 'Install') + '</a>' +
        '<a class="pill open-wide' + (TOUCH ? ' pill-secondary' : '') + '" data-launch="' + escapeHtml(app.id) +
          '" href="' + escapeHtml(web) + '" target="_blank" rel="noopener">Open</a>' +
        '</div>';
    } else if (loc || web) {
      html += '<div class="open-wide-group">';
      if (loc) {
        html += '<a class="pill open-wide' + (both && isPub ? ' pill-secondary' : '') + '" data-launch="' + escapeHtml(app.id) +
          '" href="' + escapeHtml(loc) + '" target="_blank" rel="noopener">Open Local</a>';
      }
      if (web) {
        html += '<a class="pill open-wide' + (both && !isPub ? ' pill-secondary' : '') + '" data-launch="' + escapeHtml(app.id) +
          '" href="' + escapeHtml(web) + '" target="_blank" rel="noopener">Open Web</a>';
      }
      html += '</div>';
    } else {
      html += '<div class="pill pill-off open-wide">' + escapeHtml(unavailableTag(app)) + '</div>';
    }
    html += '</div>';

    const localRaw = app.url && app.url !== '#' && !isPublicUrl(app.url) ? app.url : '';
    html += '<div class="section"><div class="section-head"><div class="eyebrow">Where it runs</div></div><div class="routes">';
    if (OWNER && app.launchId) {
      const lHref = isLauncherMode() ? '/launch/' + encodeURIComponent(app.launchId) : '';
      html += routeRow('Launcher', '/launch/' + app.launchId, !isPub && isLauncherMode(), app.id, lHref);
    }
    if (OWNER) html += routeRow('Local', localRaw, !isPub && Boolean(localRaw), app.id, localRaw);
    html += routeRow('Web', web, isPub && Boolean(web), app.id, web);
    if (app.altPublicUrl) {
      html += routeRow('Alt Web', app.altPublicUrl, false, app.id, app.altPublicUrl);
    }
    html += '</div></div>';

    if (app.description) {
      html += '<div class="section"><div class="section-head"><div class="eyebrow">About</div></div>' +
        '<div class="about">' + escapeHtml(app.description) + '</div></div>';
    }

    const siblings = appsIn(app.category).filter(a => a.id !== app.id);
    if (siblings.length) {
      html += '<div class="section">' +
        '<div class="section-head"><div class="eyebrow">More in ' + escapeHtml(cat ? cat.name : 'this category') + '</div></div>' +
        '<div class="stack">' + siblings.map(rowMarkup).join('') + '</div></div>';
    }
    return html;
  }

  /* --------------------------------------------------------------- chrome */

  function renderModeToggle() {
    const host = document.getElementById('mode-toggle');
    host.innerHTML = '';
    host.setAttribute('role', 'group');
    host.setAttribute('aria-label', 'Launch mode');
    if (!OWNER) { host.hidden = true; return; }

    MODES.forEach(function (key) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mode-btn' + (state.mode === key ? ' is-active' : '');
      btn.textContent = key === 'local' ? 'Local' : 'Web';
      btn.title = key === 'local'
        ? 'Prefer Local buttons (this machine / LAN)'
        : 'Prefer Web buttons (deployed online)';
      btn.setAttribute('aria-pressed', String(state.mode === key));
      btn.addEventListener('click', function () {
        if (state.mode === key) return;
        state.mode = key;
        writeStored(MODE_KEY, key);
        renderModeToggle();
        renderView();
      });
      host.appendChild(btn);
    });
  }

  let lastLightTheme = readStored('appGarden.lastLight', ['eden', 'paper'], 'eden');
  let lastDarkTheme = readStored('appGarden.lastDark', ['metal', 'ash'], 'metal');

  function updateDarkToggleBtn() {
    const btn = document.getElementById('dark-toggle-btn');
    if (!btn) return;
    const def = THEMES.find(t => t.id === state.theme);
    const isDark = def && def.scheme === 'dark';
    const moon = btn.querySelector('.icon-moon');
    const sun = btn.querySelector('.icon-sun');
    if (moon) moon.hidden = isDark;
    if (sun) sun.hidden = !isDark;
    const label = isDark ? 'Switch to light mode' : 'Switch to dark mode';
    btn.setAttribute('aria-label', label);
    btn.title = label;
  }

  function applyTheme(id) {
    state.theme = id;
    writeStored(THEME_KEY, id);
    document.body.setAttribute('data-theme', id);
    const meta = document.querySelector('meta[name="theme-color"]');
    const def = THEMES.find(t => t.id === id);
    if (def) {
      if (def.scheme === 'dark') lastDarkTheme = id;
      else lastLightTheme = id;
      writeStored(def.scheme === 'dark' ? 'appGarden.lastDark' : 'appGarden.lastLight', id);
      writeStored('reader-theme', def.scheme === 'dark' ? 'night' : 'paper');
    }
    if (meta && def && def.color) meta.setAttribute('content', def.color);
    updateDarkToggleBtn();
    if (edenEngine) edenEngine.syncTheme();
  }

  function renderThemeMenu() {
    const menu = document.getElementById('theme-menu');
    menu.innerHTML = '';
    THEMES.forEach(function (t) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'theme-opt' + (state.theme === t.id ? ' is-active' : '');
      btn.setAttribute('role', 'menuitemradio');
      btn.setAttribute('aria-checked', String(state.theme === t.id));
      btn.innerHTML = '<span class="theme-swatch" style="background:' + t.swatch + '"></span>' + escapeHtml(t.name);
      btn.addEventListener('click', function () {
        applyTheme(t.id);
        closeThemeMenu();
        renderThemeMenu();
      });
      menu.appendChild(btn);
    });
  }

  function closeThemeMenu() {
    document.getElementById('theme-menu').classList.remove('is-open');
    document.getElementById('theme-btn').setAttribute('aria-expanded', 'false');
  }

  function renderSortMenu() {
    const menu = document.getElementById('sort-menu');
    menu.innerHTML = '';
    SORTS.forEach(function (s) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'theme-opt' + (state.sort === s.id ? ' is-active' : '');
      btn.setAttribute('role', 'menuitemradio');
      btn.setAttribute('aria-checked', String(state.sort === s.id));
      btn.textContent = s.name;
      btn.addEventListener('click', function () {
        state.sort = s.id;
        writeStored(SORT_KEY, s.id);
        closeSortMenu();
        renderSortMenu();
        // Today is a curated view (featured + recents), so a sort barely shows
        // there. Send the tap somewhere it's visible: the full Apps list.
        if (s.id !== 'category' && state.tab === 'today' && !state.detail) {
          state.tab = 'apps';
          state.filter = null;
          writeStored(TAB_KEY, 'apps');
          renderTabs();
          window.scrollTo(0, 0);
        }
        renderView();
      });
      menu.appendChild(btn);
    });
  }

  function closeSortMenu() {
    document.getElementById('sort-menu').classList.remove('is-open');
    document.getElementById('sort-btn').setAttribute('aria-expanded', 'false');
  }

  function renderTabs() {
    const bar = document.getElementById('tabbar');
    bar.innerHTML = '';
    TABS.forEach(function (t) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tab' + (state.tab === t.id && !state.detail ? ' is-active' : '');
      btn.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
        'stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' + t.icon + '</svg>' +
        '<span>' + t.name + '</span>';
      btn.addEventListener('click', function () {
        state.tab = t.id;
        state.detail = null;
        if (state.query) {
          state.query = '';
          const si = document.getElementById('app-search');
          const sc = document.getElementById('search-clear');
          if (si) si.value = '';
          if (sc) sc.hidden = true;
        }
        if (t.id !== 'apps') state.filter = null;
        writeStored(TAB_KEY, t.id);
        renderTabs();
        renderView();
        window.scrollTo(0, 0);
      });
      bar.appendChild(btn);
    });
  }

  let playgroundCleanup = null;

  function destroyPlayground() {
    if (playgroundCleanup) {
      playgroundCleanup();
      playgroundCleanup = null;
    }
  }

  function renderView() {
    destroyPlayground();
    const host = document.getElementById('view');
    const searchBox = document.getElementById('global-search');
    if (searchBox) searchBox.hidden = Boolean(state.detail || state.tab === 'play');
    recentUse = readRecent();
    document.body.classList.toggle('in-detail', Boolean(state.detail));
    if (state.detail) {
      const app = data.apps.find(a => a.id === state.detail);
      host.innerHTML = app ? viewDetail(app) : viewApps();
    } else if (state.query.trim()) {
      host.innerHTML = viewSearch();
    } else if (state.tab === 'apps') {
      host.innerHTML = viewApps();
    } else if (state.tab === 'categories') {
      host.innerHTML = viewCategories();
    } else if (state.tab === 'play') {
      host.innerHTML = viewPlay();
      playgroundCleanup = mountPlayground();
    } else {
      host.innerHTML = viewToday();
    }
    if (isLauncherMode()) decorateForLauncher(host);
    if (edenEngine) edenEngine.onViewChange();
  }

  /* ------------------------------------------------------- launcher extras */

  function decorateForLauncher(host) {
    host.querySelectorAll('.row').forEach(function (row) {
      const id = row.getAttribute('data-app');
      const app = data.apps.find(a => a.id === id);
      if (!app) return;
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'delete-btn';
      del.title = 'Delete ' + app.name;
      del.setAttribute('aria-label', 'Delete ' + app.name);
      del.textContent = '×';
      del.addEventListener('click', function (evt) {
        evt.preventDefault();
        evt.stopPropagation();
        deleteApp(app);
      });
      row.appendChild(del);
    });
  }

  async function deleteApp(app) {
    if (!confirm('Delete "' + app.name + '"? This edits apps.js and can\'t be undone.')) return;
    try {
      const res = await fetch('/api/apps/' + encodeURIComponent(app.id), { method: 'DELETE' });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || 'Request failed (' + res.status + ')');
      location.reload();
    } catch (e) {
      alert('Could not delete: ' + e.message);
    }
  }

  function buildAddDialog() {
    const options = data.categories
      .map(c => '<option value="' + escapeHtml(c.id) + '">' + escapeHtml(c.name) + '</option>')
      .join('');
    const dialog = el('<dialog class="add-dialog"></dialog>');
    dialog.innerHTML =
      '<form method="dialog" class="add-form">' +
        '<h2>Add app</h2>' +
        '<label>Name<input name="name" required autocomplete="off"></label>' +
        '<label>Tagline<input name="tagline" autocomplete="off"></label>' +
        '<label>Description<textarea name="description" rows="2"></textarea></label>' +
        '<label>Category<select name="category">' + options + '</select></label>' +
        '<label>Local URL<input name="url" placeholder="http://192.168.1.65:3000/"></label>' +
        '<label>Public URL<input name="publicUrl" type="url" placeholder="https://... (optional)"></label>' +
        '<label>Source folder<input name="source" placeholder="L:\\Projects\\... (optional — sets the dates)"></label>' +
        '<label>Status<select name="status">' +
          '<option value="draft">Draft (Soon)</option><option value="live">Live</option>' +
        '</select></label>' +
        '<p class="form-error" hidden></p>' +
        '<div class="form-actions">' +
          '<button type="button" class="btn-cancel">Cancel</button>' +
          '<button type="submit" class="btn-submit">Add</button>' +
        '</div>' +
      '</form>';

    const form = dialog.querySelector('form');
    const errorEl = dialog.querySelector('.form-error');
    dialog.querySelector('.btn-cancel').addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => form.reset());
    form.addEventListener('submit', async function (evt) {
      evt.preventDefault();
      errorEl.hidden = true;
      const payload = Object.fromEntries(new FormData(form).entries());
      try {
        const res = await fetch('/api/apps', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.error || 'Request failed (' + res.status + ')');
        location.reload();
      } catch (e) {
        errorEl.textContent = e.message;
        errorEl.hidden = false;
      }
    });
    document.body.appendChild(dialog);
    return dialog;
  }

  function buildAddButton() {
    const dialog = buildAddDialog();
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'add-fab';
    btn.title = 'Add app';
    btn.setAttribute('aria-label', 'Add app');
    btn.textContent = '+';
    btn.addEventListener('click', () => dialog.showModal());
    document.body.appendChild(btn);
  }

  /* ---------------------------------------------------------------- events */

  function openDetail(id) {
    state.detail = id;
    renderTabs();
    renderView();
    window.scrollTo(0, 0);
  }

  function wireGlobalEvents() {
    document.addEventListener('click', function (evt) {
      const launch = evt.target.closest('[data-launch]');
      if (launch) {
        const app = data.apps.find(a => a.id === launch.getAttribute('data-launch'));
        if (app) {
          showToast(app, launch.getAttribute('href'));
          recordOpen(app.id);
        }
        evt.stopPropagation();
        return;
      }

      const back = evt.target.closest('[data-back]');
      if (back) {
        state.detail = null;
        renderTabs();
        renderView();
        return;
      }

      const clear = evt.target.closest('[data-clear-filter]');
      if (clear) {
        state.filter = null;
        renderView();
        return;
      }

      const clearSearch = evt.target.closest('[data-clear-search]');
      if (clearSearch) {
        state.query = '';
        renderView();
        const input = document.getElementById('app-search');
        if (input) input.focus();
        return;
      }

      const tile = evt.target.closest('[data-cat]');
      if (tile) {
        state.filter = tile.getAttribute('data-cat');
        state.tab = 'apps';
        state.detail = null;
        writeStored(TAB_KEY, 'apps');
        renderTabs();
        renderView();
        window.scrollTo(0, 0);
        return;
      }

      const card = evt.target.closest('[data-app]');
      if (card) {
        openDetail(card.getAttribute('data-app'));
        return;
      }

      if (!evt.target.closest('.theme-wrap')) closeThemeMenu();
      if (!evt.target.closest('.sort-wrap')) closeSortMenu();
    });

    document.addEventListener('keydown', function (evt) {
      if (evt.key !== 'Enter' && evt.key !== ' ') return;
      const target = evt.target.closest('[data-app], [data-cat]');
      if (!target || target.tagName === 'A') return;
      evt.preventDefault();
      target.click();
    });

    const darkBtn = document.getElementById('dark-toggle-btn');
    if (darkBtn) {
      darkBtn.addEventListener('click', function () {
        const def = THEMES.find(t => t.id === state.theme);
        const next = (def && def.scheme === 'dark') ? lastLightTheme : lastDarkTheme;
        applyTheme(next);
        renderThemeMenu();
      });
    }

    const themeBtn = document.getElementById('theme-btn');
    themeBtn.addEventListener('click', function (evt) {
      evt.stopPropagation();
      closeSortMenu();
      const menu = document.getElementById('theme-menu');
      const open = menu.classList.toggle('is-open');
      themeBtn.setAttribute('aria-expanded', String(open));
    });

    const sortBtn = document.getElementById('sort-btn');
    sortBtn.addEventListener('click', function (evt) {
      evt.stopPropagation();
      closeThemeMenu();
      const menu = document.getElementById('sort-menu');
      const open = menu.classList.toggle('is-open');
      sortBtn.setAttribute('aria-expanded', String(open));
    });

    document.getElementById('toast-close').addEventListener('click', hideToast);

    const searchInput = document.getElementById('app-search');
    const searchClear = document.getElementById('search-clear');
    if (searchInput) {
      searchInput.placeholder = 'Search ' + data.apps.length + ' apps…';
      searchInput.addEventListener('input', function () {
        state.query = searchInput.value;
        if (searchClear) searchClear.hidden = !state.query;
        renderView();
      });
      searchInput.addEventListener('keydown', function (evt) {
        if (evt.key === 'Escape' && state.query) {
          state.query = '';
          searchInput.value = '';
          if (searchClear) searchClear.hidden = true;
          renderView();
        }
      });
    }
    if (searchClear) {
      searchClear.addEventListener('click', function () {
        state.query = '';
        if (searchInput) {
          searchInput.value = '';
          searchInput.focus();
        }
        searchClear.hidden = true;
        renderView();
      });
    }
  }

  /* ------------------------------------------------ eden ambient light */

  let edenEngine = null;

  function pulse() {
    if (typeof navigator.vibrate === 'function') navigator.vibrate(12);
  }

  function mountPlayground() {
    const cv = document.getElementById('play');
    if (!cv) return null;
    const cx = cv.getContext('2d');
    if (!cx) return null;

    const motionMQ = window.matchMedia('(prefers-reduced-motion: reduce)');
    const cl = (v, a, b) => Math.max(a, Math.min(b, v));
    const rnd = (a, b) => a + Math.random() * (b - a);
    const hs = (a, s, l, o) => 'hsla(' + a + ',' + s + '%,' + l + '%,' + o + ')';
    const HUES = [340, 15, 35, 50, 210, 255, 290, 170];
    const FT = ['classic', 'daisy', 'poppy', 'tulip', 'star', 'washi', 'matisse'];
    const BR = { bee: [14, 30], ladybug: [12, 26], ant: [9, 20] };
    const BUGS = Object.keys(BR);
    const R1 = a => a[Math.floor(Math.random() * a.length)];

    const objs = [];
    let w = 0, h = 0, d = 1, tool = 'globe', grav = true, drag = null, mk = null;
    let last = performance.now(), raf = 0, alive = true;

    const nc = document.createElement('canvas');
    nc.width = nc.height = 128;
    {
      const n = nc.getContext('2d');
      const im = n.createImageData(128, 128);
      for (let i = 0; i < im.data.length; i += 4) {
        im.data[i] = im.data[i + 1] = im.data[i + 2] = Math.random() * 255;
        im.data[i + 3] = 34;
      }
      n.putImageData(im, 0, 0);
    }
    const nz = cx.createPattern(nc, 'repeat');

    function fit() {
      const r = cv.getBoundingClientRect();
      d = Math.min(devicePixelRatio || 1, 2);
      w = Math.max(1, r.width);
      h = Math.max(1, r.height);
      cv.width = Math.round(w * d);
      cv.height = Math.round(h * d);
      for (const o of objs) {
        o.r = Math.min(o.r, Math.min(w, h) / 2 - 2);
        o.m = o.r * o.r;
      }
    }
    fit();
    window.addEventListener('resize', fit);

    const pick = () => {
      const t = tool === 'mix' ? R1(['globe', 'flower', 'bug']) : tool;
      return t === 'bug' ? R1(BUGS) : t;
    };
    const bugR = (k, dist) => {
      const [a, b] = BR[k];
      return dist < 8 ? rnd(a, a + (b - a) * 0.4) : cl(a + dist * 0.2, a, b);
    };
    const objectRadius = (kind, dist) =>
      kind in BR ? bugR(kind, dist) : cl(dist, 18, Math.min(160, Math.min(w, h) / 2 - 2));

    function make(x, y, r, k, hh, t) {
      hh = hh ?? HUES[Math.floor(Math.random() * HUES.length)] + rnd(-12, 12);
      r = Math.min(r, Math.min(w, h) / 2 - 2);
      x = cl(x, r, w - r);
      y = cl(y, r, h - r);
      const bug = k in BR;
      const o = {
        x, y, vx: rnd(-60, 60), vy: 0, r, m: r * r, k,
        t: t || R1(FT), bug, h: hh, ht: hh,
        rot: bug ? 0 : rnd(0, 6.28), vr: bug ? 0 : rnd(-0.8, 0.8),
        n: 5 + Math.floor(Math.random() * 4), hit: 0,
        dir: Math.random() < 0.5 ? -1 : 1, ph: rnd(0, 6), tm: 0, car: null, f: null
      };
      objs.push(o);
      if (objs.length > 70) objs.shift();
      return o;
    }

    function bugAI(o, dt, G, now) {
      o.ph += dt * (o.k === 'bee' ? 45 : o.k === 'ant' ? 22 : 12);
      o.tm -= dt;
      let tgt = o.dir * 1.5708;
      if (o.k === 'bee') {
        if (!o.f || !objs.includes(o.f)) {
          const fs = objs.filter(q => q.k === 'flower');
          o.f = fs.length ? R1(fs) : null;
        }
        const f = o.f;
        const tx = (f ? f.x : w / 2 + Math.sin(now / 1400 + o.dir) * w * 0.35) + Math.cos(o.ph * 0.04) * o.r * 1.4;
        const ty = (f ? f.y - f.r * 0.3 : h * 0.3) + Math.sin(o.ph * 0.05) * o.r * 1.2;
        o.vx += (tx - o.x) * 5 * dt;
        o.vy += (ty - o.y) * 5 * dt;
        o.vx *= 0.985; o.vy *= 0.985;
        if (f && o.tm <= 0 && Math.hypot(f.x - o.x, f.y - o.y) < f.r + o.r) {
          o.tm = 1.8;
          const c = o.car;
          o.car = f.h;
          f.ht = c == null ? f.ht + 35 : c;
          const fs = objs.filter(q => q.k === 'flower' && q !== f);
          o.f = fs.length ? R1(fs) : f;
        }
        tgt = Math.atan2(o.vy, o.vx) + 1.5708;
      } else if (G) {
        const sp = o.k === 'ant' ? 120 : 55;
        if (o.y >= h - o.r - 2) {
          o.vx += (o.dir * sp - o.vx) * 0.2;
          if (o.tm <= 0) {
            o.tm = rnd(1, 4);
            if (Math.random() < 0.35) o.dir *= -1;
            if (Math.random() < 0.2) o.vy = -rnd(260, 430);
          }
        }
        o.vy += G * dt;
      } else {
        o.vx += Math.cos(now / 700 + o.ph) * 80 * dt;
        o.vy += Math.sin(now / 900 + o.ph) * 80 * dt;
        o.vx *= 0.995; o.vy *= 0.995;
        tgt = Math.atan2(o.vy, o.vx) + 1.5708;
      }
      if (o.x < o.r + 3) o.dir = 1;
      if (o.x > w - o.r - 3) o.dir = -1;
      o.x += o.vx * dt;
      o.y += o.vy * dt;
      const da = Math.atan2(Math.sin(tgt - o.rot), Math.cos(tgt - o.rot));
      o.rot += da * 0.15;
    }

    function petals(o, g) {
      const r = o.r;
      cx.fillStyle = g;
      const ring = (c, rx, ry, cy) => {
        for (let i = 0; i < c; i++) {
          cx.rotate(6.2832 / c);
          cx.beginPath();
          cx.ellipse(0, cy * r, rx * r, ry * r, 0, 0, 7);
          cx.fill();
        }
      };
      switch (o.t) {
        case 'daisy':
          ring(16, 0.09, 0.42, -0.56);
          cx.fillStyle = hs(48, 100, 58, 0.95);
          cx.beginPath(); cx.arc(0, 0, r * 0.2, 0, 7); cx.fill();
          return;
        case 'poppy':
          ring(5, 0.4, 0.36, -0.46);
          cx.fillStyle = hs(o.h, 40, 18, 0.85);
          cx.beginPath(); cx.arc(0, 0, r * 0.14, 0, 7); cx.fill();
          for (let i = 0; i < 10; i++) {
            cx.rotate(0.628);
            cx.beginPath(); cx.arc(0, -r * 0.22, r * 0.025, 0, 7); cx.fill();
          }
          return;
        case 'tulip':
          for (const s of [-1, 0, 1]) {
            cx.save();
            cx.rotate(s * 0.38);
            cx.beginPath();
            cx.moveTo(0, 0);
            cx.bezierCurveTo(-r * 0.45, -r * 0.35, -r * 0.3, -r * 0.85, 0, -r);
            cx.bezierCurveTo(r * 0.3, -r * 0.85, r * 0.45, -r * 0.35, 0, 0);
            cx.fill();
            cx.restore();
          }
          return;
        case 'star':
          for (let i = 0; i < 8; i++) {
            cx.rotate(0.7854);
            cx.beginPath();
            cx.moveTo(0, 0);
            cx.quadraticCurveTo(-r * 0.3, -r * 0.5, 0, -r);
            cx.quadraticCurveTo(r * 0.3, -r * 0.5, 0, 0);
            cx.fill();
          }
          cx.fillStyle = hs(o.h + 60, 100, 70, 0.9);
          cx.beginPath(); cx.arc(0, 0, r * 0.1, 0, 7); cx.fill();
          return;
        case 'washi':
          cx.save();
          cx.globalCompositeOperation = 'multiply';
          for (let i = 0; i < 3; i++) {
            cx.save();
            cx.rotate(i * (Math.PI / 3) + 0.14);
            cx.fillStyle = hs(o.h + i * 38, 76, 66, 0.72);
            const tw = r * 0.23, th = r * 0.94;
            cx.beginPath();
            cx.moveTo(-tw, -th);
            cx.lineTo(-tw * 0.4, -th * 1.06);
            cx.lineTo(tw * 0.25, -th * 0.98);
            cx.lineTo(tw, -th * 1.05);
            cx.lineTo(tw * 1.04, 0);
            cx.lineTo(tw, th);
            cx.lineTo(tw * 0.35, th * 1.06);
            cx.lineTo(-tw * 0.3, th * 0.98);
            cx.lineTo(-tw, th * 1.05);
            cx.lineTo(-tw * 1.04, 0);
            cx.closePath();
            cx.fill();
            cx.restore();
          }
          cx.restore();
          cx.fillStyle = 'rgba(255,252,246,.9)';
          cx.beginPath(); cx.arc(0, 0, r * 0.16, 0, 7); cx.fill();
          return;
        case 'matisse':
          for (let i = 0; i < 5; i++) {
            cx.save();
            cx.rotate(i * 1.2566 + (i % 2 ? 0.08 : -0.05));
            const len = r * (i % 2 ? 0.94 : 0.84);
            cx.fillStyle = hs(o.h, 82, 54, 0.92);
            cx.beginPath();
            cx.moveTo(-r * 0.18, 0);
            cx.quadraticCurveTo(-r * 0.36, -len * 0.62, -r * 0.16, -len);
            cx.quadraticCurveTo(r * 0.04, -len * 1.06, r * 0.22, -len * 0.94);
            cx.quadraticCurveTo(r * 0.32, -len * 0.56, r * 0.18, 0);
            cx.closePath();
            cx.fill();
            cx.restore();
          }
          cx.fillStyle = hs(o.h + 150, 88, 62, 0.95);
          cx.beginPath(); cx.arc(0, 0, r * 0.22, 0, 7); cx.fill();
          return;
        default:
          ring(o.n, o.n > 6 ? 0.24 : 0.31, 0.49, -0.5);
          cx.fillStyle = 'rgba(255,255,255,.75)';
          cx.beginPath(); cx.arc(0, 0, r * 0.11, 0, 7); cx.fill();
      }
    }

    function drawBug(o) {
      const u = o.r * (o.k === 'ant' ? 0.63 : 0.75), dk = '#2b1c12';
      cx.save();
      cx.translate(o.x, o.y);
      cx.rotate(o.rot);
      if (o.k === 'bee') {
        const fl = 0.4 + 0.6 * Math.abs(Math.sin(o.ph));
        cx.fillStyle = 'rgba(255,255,255,.6)';
        for (const s of [-1, 1]) {
          cx.beginPath();
          cx.ellipse(s * 0.6 * u, -0.25 * u, 0.55 * u, 0.28 * u * fl, s * 0.5, 0, 7);
          cx.fill();
        }
        cx.save();
        cx.fillStyle = 'hsl(46,100%,55%)';
        cx.beginPath(); cx.ellipse(0, 0.1 * u, 0.55 * u, 0.85 * u, 0, 0, 7); cx.fill();
        cx.clip();
        cx.fillStyle = dk;
        cx.fillRect(-u, -0.15 * u, 2 * u, 0.28 * u);
        cx.fillRect(-u, 0.42 * u, 2 * u, 0.3 * u);
        cx.restore();
        cx.fillStyle = dk;
        cx.beginPath(); cx.arc(0, -0.8 * u, 0.34 * u, 0, 7); cx.fill();
        if (o.car != null) {
          cx.fillStyle = hs(o.car, 95, 60, 1);
          cx.beginPath(); cx.arc(0.5 * u, 0.5 * u, 0.2 * u, 0, 7); cx.fill();
        }
      } else if (o.k === 'ladybug') {
        cx.fillStyle = '#1c1416';
        cx.beginPath(); cx.arc(0, -0.78 * u, 0.38 * u, 0, 7); cx.fill();
        cx.fillStyle = 'hsl(4,86%,50%)';
        cx.beginPath(); cx.ellipse(0, 0.1 * u, 0.8 * u, 0.92 * u, 0, 0, 7); cx.fill();
        cx.strokeStyle = '#1c1416'; cx.lineWidth = 0.07 * u;
        cx.beginPath(); cx.moveTo(0, -0.7 * u); cx.lineTo(0, 1 * u); cx.stroke();
        cx.fillStyle = '#1c1416';
        [[-0.38, -0.2], [0.38, -0.2], [-0.42, 0.38], [0.42, 0.38], [0, 0.7]].forEach(([a, b]) => {
          cx.beginPath(); cx.arc(a * u, b * u, 0.16 * u, 0, 7); cx.fill();
        });
        cx.fillStyle = 'rgba(255,255,255,.35)';
        cx.beginPath(); cx.ellipse(-0.3 * u, -0.15 * u, 0.14 * u, 0.3 * u, 0.3, 0, 7); cx.fill();
      } else {
        const sw = Math.sin(o.ph);
        cx.strokeStyle = cx.fillStyle = '#3b2418';
        cx.lineWidth = 0.1 * u; cx.lineCap = 'round';
        for (let i = 0; i < 3; i++) {
          const y = (-0.1 + i * 0.3) * u;
          for (const s of [-1, 1]) {
            cx.beginPath(); cx.moveTo(0, y);
            cx.lineTo(s * 0.95 * u, y + sw * (i % 2 ? -1 : 1) * 0.35 * u);
            cx.stroke();
          }
        }
        for (const s of [-1, 1]) {
          cx.beginPath(); cx.moveTo(s * 0.12 * u, -0.8 * u); cx.lineTo(s * 0.42 * u, -1.2 * u); cx.stroke();
        }
        [[0.85, 0.5, 0.68], [0.15, 0.34, 0.42], [-0.5, 0.34, 0.34]].forEach(([y, a, b]) => {
          cx.beginPath(); cx.ellipse(0, y * u, a * u, b * u, 0, 0, 7); cx.fill();
        });
      }
      cx.restore();
    }

    function step(dt, now) {
      const G = grav ? 1500 : 0;
      for (const o of objs) {
        if (drag && drag.o === o) continue;
        if (o.bug) { bugAI(o, dt, G, now); continue; }
        o.vy += G * dt; o.x += o.vx * dt; o.y += o.vy * dt;
        o.rot += o.vr * dt; o.vr *= 0.996;
        if (!grav) { o.vx *= 0.9995; o.vy *= 0.9995; }
      }
      for (let i = 0; i < objs.length; i++) {
        for (let j = i + 1; j < objs.length; j++) {
          const a = objs[i], b = objs[j], dx = b.x - a.x, dy = b.y - a.y, mn = a.r + b.r;
          if (dx * dx + dy * dy >= mn * mn || (a.k === 'bee' && b.k !== 'bee') || (b.k === 'bee' && a.k !== 'bee')) continue;
          const dist = Math.hypot(dx, dy) || 0.01, nx = dx / dist, ny = dy / dist;
          const ia = drag && drag.o === a ? 0 : 1 / a.m, ib = drag && drag.o === b ? 0 : 1 / b.m, is = ia + ib;
          if (!is) continue;
          const ov = mn - dist;
          a.x -= nx * ov * ia / is; a.y -= ny * ov * ia / is;
          b.x += nx * ov * ib / is; b.y += ny * ov * ib / is;
          const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
          if (vn < 0) {
            const j2 = -1.85 * vn / is;
            a.vx -= j2 * ia * nx; a.vy -= j2 * ia * ny;
            b.vx += j2 * ib * nx; b.vy += j2 * ib * ny;
            a.vr -= vn * 0.002; b.vr += vn * 0.002;
            if (vn < -60 && !a.bug && !b.bug && now - a.hit > 300 && now - b.hit > 300) {
              a.hit = b.hit = now;
              const ha = a.ht, hb = b.ht;
              if (Math.abs(ha - hb) % 360 < 25) a.ht += 70;
              else { a.ht = hb; b.ht = ha; }
            }
          }
        }
      }
      for (const o of objs) {
        if (o.x < o.r) { o.x = o.r; o.vx = Math.abs(o.vx) * 0.8; }
        if (o.x > w - o.r) { o.x = w - o.r; o.vx = -Math.abs(o.vx) * 0.8; }
        if (o.y < o.r) { o.y = o.r; o.vy = Math.abs(o.vy) * 0.8; }
        if (o.y > h - o.r) {
          o.y = h - o.r;
          o.vy = Math.abs(o.vy) < 60 ? 0 : -Math.abs(o.vy) * 0.78;
          o.vx *= 0.99;
          o.vr += (o.vx / o.r - o.vr) * 0.05;
        }
      }
    }

    function draw(o) {
      o.h += (o.ht - o.h) * 0.12;
      if (o.bug) { drawBug(o); return; }
      if (o.k === 'globe') {
        const g = cx.createRadialGradient(o.x - o.r * 0.18, o.y - o.r * 0.18, 0, o.x, o.y, o.r);
        g.addColorStop(0, hs(o.h + 38, 100, 66, 1));
        g.addColorStop(0.5, hs(o.h, 92, 60, 0.92));
        g.addColorStop(1, hs(o.h - 28, 90, 62, 0));
        cx.fillStyle = g;
        cx.beginPath(); cx.arc(o.x, o.y, o.r, 0, 7); cx.fill();
      } else {
        cx.save();
        cx.translate(o.x, o.y);
        cx.rotate(o.rot);
        const g = cx.createRadialGradient(0, 0, 0, 0, 0, o.r);
        g.addColorStop(0, hs(o.h + 35, 100, 68, 0.95));
        g.addColorStop(1, hs(o.h, 90, 62, 0.5));
        petals(o, g);
        cx.restore();
      }
    }

    function loop(now) {
      if (!alive) return;
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.033, (now - last) / 1000) || 0.016;
      last = now;
      if (drag) {
        const o = drag.o;
        o.vx = cl(o.vx + ((drag.px - o.x) / dt - o.vx) * 0.4, -2500, 2500);
        o.vy = cl(o.vy + ((drag.py - o.y) / dt - o.vy) * 0.4, -2500, 2500);
        o.x = drag.px; o.y = drag.py;
      }
      for (let s = 0; s < 3; s++) step(dt / 3, now);
      cx.setTransform(d, 0, 0, d, 0, 0);
      cx.clearRect(0, 0, w, h);
      objs.forEach(draw);
      if (mk) {
        const dm = Math.hypot(mk.px - mk.x, mk.py - mk.y);
        const bg = mk.k in BR;
        const r = dm < 8 ? mk.initialRadius : objectRadius(mk.k, dm);
        const x = cl(mk.x, r, w - r), y = cl(mk.y, r, h - r);
        cx.globalAlpha = 0.7;
        draw({ x, y, r, k: mk.k, t: mk.t, bug: bg, ph: now / 60, dir: 1, car: null, h: mk.h, ht: mk.h, rot: bg ? 0 : now / 900, n: 6 });
        cx.globalAlpha = 1;
        cx.strokeStyle = hs(mk.h, 90, 45, 0.5);
        cx.setLineDash([5, 6]);
        cx.beginPath(); cx.arc(x, y, Math.max(1, r - 1), 0, 7); cx.stroke();
        cx.setLineDash([]);
      }
      cx.save();
      cx.globalCompositeOperation = 'source-atop';
      cx.setTransform(1, 0, 0, 1, 0, 0);
      cx.fillStyle = nz;
      cx.fillRect(0, 0, cv.width, cv.height);
      cx.restore();
    }

    const P = e => {
      const r = cv.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };

    cv.addEventListener('pointerdown', e => {
      if (!e.isPrimary || e.button !== 0) return;
      cv.setPointerCapture(e.pointerId);
      const p = P(e);
      let hit = null;
      for (let i = objs.length - 1; i >= 0; i--) {
        const o = objs[i];
        if (Math.hypot(o.x - p.x, o.y - p.y) < (e.pointerType === 'touch' ? Math.max(22, o.r) : o.r)) {
          hit = o; break;
        }
      }
      pulse();
      if (hit) {
        objs.push(objs.splice(objs.indexOf(hit), 1)[0]);
        drag = { o: hit, px: p.x, py: p.y, x0: p.x, y0: p.y, moved: 0 };
      } else {
        const k = pick();
        mk = {
          x: p.x, y: p.y, px: p.x, py: p.y, k, t: R1(FT),
          h: HUES[Math.floor(Math.random() * HUES.length)] + rnd(-12, 12),
          initialRadius: objectRadius(k, 32)
        };
      }
    });

    cv.addEventListener('pointermove', e => {
      if (!e.isPrimary) return;
      const p = P(e);
      if (drag) {
        drag.px = cl(p.x, drag.o.r, w - drag.o.r);
        drag.py = cl(p.y, drag.o.r, h - drag.o.r);
        drag.moved = Math.max(drag.moved, Math.hypot(p.x - drag.x0, p.y - drag.y0));
      } else if (mk) {
        mk.px = p.x; mk.py = p.y;
      }
    });

    cv.addEventListener('pointerup', e => {
      if (!e.isPrimary) return;
      if (drag) {
        if (drag.moved < (e.pointerType === 'touch' ? 12 : 6)) {
          if (drag.o.bug) { drag.o.dir *= -1; drag.o.vy = -480; drag.o.vx = 0; }
          else { drag.o.ht += 55; drag.o.hit = performance.now(); drag.o.vx = drag.o.vy = 0; }
        }
        drag = null;
      } else if (mk) {
        const p = P(e);
        const dist = Math.hypot(p.x - mk.x, p.y - mk.y);
        const r = dist < 8 ? mk.initialRadius : objectRadius(mk.k, dist);
        make(mk.x, mk.y, r, mk.k, mk.h, mk.t);
        mk = null;
      }
    });

    ['pointercancel', 'lostpointercapture'].forEach(type => {
      cv.addEventListener(type, e => { if (e.isPrimary) { drag = null; mk = null; } });
    });

    cv.addEventListener('keydown', e => {
      if (e.repeat || (e.key !== 'Enter' && e.key !== ' ')) return;
      e.preventDefault();
      const kind = pick();
      make(rnd(0.25, 0.75) * w, 0.22 * h, objectRadius(kind, 38), kind);
    });

    document.querySelectorAll('.play-tools .tl').forEach(b => {
      b.onclick = () => {
        tool = b.dataset.t;
        document.querySelectorAll('.play-tools .tl').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
        pulse();
      };
    });

    const gvBtn = document.getElementById('gv');
    if (gvBtn) {
      gvBtn.onclick = () => {
        grav = !grav;
        gvBtn.setAttribute('aria-pressed', String(grav));
        gvBtn.textContent = grav ? 'Gravity on' : 'Gravity off';
        pulse();
      };
    }

    const skBtn = document.getElementById('sk');
    if (skBtn) {
      skBtn.onclick = () => {
        objs.forEach(o => { o.vx += rnd(-700, 700); o.vy -= rnd(300, 1100); o.vr += rnd(-4, 4); });
        pulse();
      };
    }

    const crBtn = document.getElementById('cr');
    if (crBtn) {
      crBtn.onclick = () => { objs.length = 0; pulse(); };
    }

    const playTurnBtn = document.getElementById('play-turn');
    if (playTurnBtn) {
      if (!edenEngine) playTurnBtn.style.display = "none";
      else playTurnBtn.onclick = () => edenEngine.turnLight();
    }

    if (!motionMQ.matches) {
      for (let i = 0; i < 6; i++) {
        make(rnd(0.15, 0.85) * w, rnd(0.05, 0.5) * h, rnd(28, 64), i % 2 ? 'flower' : 'globe');
      }
      ['bee', 'bee', 'ladybug', 'ant', 'ant'].forEach(k => {
        make(rnd(0.1, 0.9) * w, rnd(0.1, 0.5) * h, bugR(k, 0), k);
      });
    }

    raf = requestAnimationFrame(loop);

    return function cleanup() {
      alive = false;
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener('resize', fit);
    };
  }

  function initEdenEngine() {
    const cv = document.getElementById('eden-gl');
    const floraHost = document.getElementById('eden-flora');
    const bfEl = document.getElementById('eden-bf');
    const wl = document.getElementById('eden-wl');
    const wr = document.getElementById('eden-wr');
    const motionBtn = document.getElementById('eden-motion-btn');
    const turnBtn = document.getElementById('eden-turn-btn');
    const sceneNav = document.getElementById('eden-scenes');
    const hintEl = document.getElementById('eden-hint');
    if (!cv || !floraHost) return null;

    const motionMQ = window.matchMedia('(prefers-reduced-motion: reduce)');
    let paused = motionMQ.matches;

    if (hintEl && window.matchMedia('(any-pointer: coarse)').matches) {
      hintEl.textContent = 'Swipe to scroll · hold and drag the light · tap to turn it';
    }
    const hideHint = () => { if (hintEl) hintEl.style.opacity = '0'; };

    const rgb = h => [1, 3, 5].map(i => parseInt(h.substr(i, 2), 16) / 255);
    const lr = (a, b, f) => a.map((v, i) => v + (b[i] - v) * f);
    const cl = (v, a, b) => Math.max(a, Math.min(b, v));

    /* Exact CodePen / Flowerboy 5-scene palette sequence */
    const SCENE_NAMES = ['Bloom, blur & light', 'Out of focus', 'Refraction', 'Slow sun', 'Your turn'];
    const SCENES = [
      { bg: '#fbf4ea', c: ['#7b8fe6', '#ff9a62', '#ffb3c1', '#c7b8f0', '#ffd2b0'], p: [[-0.20, -0.05, 0.27], [0.20, 0.20, 0.20], [0.04, -0.26, 0.20], [0.32, -0.12, 0.17], [-0.30, 0.26, 0.20]], ink: '#2b2233', accent: '#555aad', sp: 0.006 },
      { bg: '#d9d6d8', c: ['#ff3b0a', '#ff1f6b', '#ff6a3d', '#f48fb1', '#ff8a5c'], p: [[0.06, 0.00, 0.24], [-0.38, -0.12, 0.27], [0.00, -0.14, 0.28], [0.22, 0.12, 0.16], [-0.15, 0.22, 0.14]], ink: '#2b1620', accent: '#7c2d4a', sp: 0.010 },
      { bg: '#120d1a', c: ['#ff2d7a', '#a23cff', '#ffe600', '#ff7a00', '#00b8ff'], p: [[0.00, 0.27, 0.30], [0.00, -0.27, 0.30], [0.00, 0.00, 0.09], [0.30, 0.12, 0.13], [-0.30, -0.14, 0.13]], ink: '#fff3e6', accent: '#b4c0ff', sp: 0.026 },
      { bg: '#b3cde8', c: ['#ffb01f', '#ff7a2a', '#e8a0c0', '#ffd36b', '#f59a7a'], p: [[-0.08, 0.00, 0.27], [0.12, 0.04, 0.24], [0.06, 0.13, 0.15], [0.24, -0.10, 0.19], [-0.22, -0.16, 0.14]], ink: '#22304a', accent: '#3d518c', sp: 0.008 },
      { bg: '#f6e9ef', c: ['#ff5c8a', '#ffa36b', '#8aa0ff', '#ffe27a', '#c9a0ff'], p: [[-0.25, 0.10, 0.22], [0.25, -0.10, 0.24], [0.00, 0.25, 0.17], [0.10, -0.28, 0.19], [-0.05, 0.00, 0.15]], ink: '#2b2233', accent: '#555aad', sp: 0.012 }
    ].map(d => ({ bg: rgb(d.bg), c: d.c.flatMap(rgb), p: d.p.flat(), ink: rgb(d.ink), accent: rgb(d.accent), sp: d.sp }));
    const N_SCENES = SCENES.length;

    let gl = null;
    try { gl = cv.getContext('webgl', { antialias: false }); } catch (e) { gl = null; }
    let W = innerWidth, H = innerHeight, dpr = 1;
    function resize() {
      W = innerWidth; H = innerHeight;
      dpr = Math.min(devicePixelRatio || 1, 1.5, Math.sqrt(1600000 / Math.max(1, W * H)));
      cv.width = Math.round(W * dpr);
      cv.height = Math.round(H * dpr);
      if (gl) gl.viewport(0, 0, cv.width, cv.height);
    }
    resize();
    window.addEventListener('resize', resize);

    const U = {};
    if (gl) {
      const VS = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
      const FS = `precision highp float;
        uniform vec2 R;uniform float T,hue,split;uniform vec3 bg,c[5],b[5],m,k;
        vec3 scene(vec2 p){vec3 col=bg;for(int i=0;i<5;i++){float d=length(p-b[i].xy)/b[i].z;col=mix(col,c[i],exp(-d*d*1.4)*.93);}return col;}
        vec3 hr(vec3 c,float a){vec3 u=vec3(.57735);return c*cos(a)+cross(u,c)*sin(a)+u*dot(u,c)*(1.-cos(a));}
        void main(){
          vec2 p=(gl_FragCoord.xy-.5*R)/R.y;
          vec2 dk=p-k.xy;float dd=length(dk);
          vec2 q=p+normalize(dk+1e-5)*sin(dd*40.-k.z*7.)*.014*exp(-k.z*1.5)*exp(-dd*2.);
          vec2 dm=q-m.xy;float dl=length(dm);vec2 dir=normalize(dm+1e-5);
          float s=split*(.35+exp(-dl*dl*6.)*1.4);
          vec3 col=vec3(scene(q+dir*s).r,scene(q).g,scene(q-dir*s).b);
          col+=vec3(1.,.85,.6)*exp(-dl*dl*40.)*m.z*.32;
          col=hr(col,hue);
          float n=fract(sin(dot(gl_FragCoord.xy+floor(T*10.),vec2(12.9898,78.233)))*43758.5453);
          col+=(n-.5)*.085;
          gl_FragColor=vec4(col,1.);
        }`;
      const mk = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; };
      const pr = gl.createProgram();
      gl.attachShader(pr, mk(gl.VERTEX_SHADER, VS));
      gl.attachShader(pr, mk(gl.FRAGMENT_SHADER, FS));
      gl.linkProgram(pr);
      if (gl.getProgramParameter(pr, gl.LINK_STATUS)) {
        gl.useProgram(pr);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
        const a = gl.getAttribLocation(pr, 'a');
        gl.enableVertexAttribArray(a);
        gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
        ['R', 'T', 'hue', 'split', 'bg', 'c[0]', 'b[0]', 'm', 'k'].forEach(n => { U[n] = gl.getUniformLocation(pr, n); });
        cv.classList.add('has-webgl');
      } else {
        gl = null;
      }
    }
    cv.addEventListener('webglcontextlost', () => { gl = null; cv.classList.remove('has-webgl'); });

    /* Curated hodge-podge of Garden Charms: torn washi tape, tissue flowers & Matisse cut-outs */
    const FLORA_SPEC = [
      { x: 88, y:  7, size: 32, depth: 1.0,  blend: 'multiply', minBlur: 0, maxBlur: 1.4, svg: () => charmWashiTape(['#6276da', '#8a9ef0', '#7e7ae0']) },
      { x: 10, y: 18, size: 24, depth: 0.65, blend: 'multiply', minBlur: 0, maxBlur: 1.8, svg: () => charmMatisseFrond('#4c6cd4') },
      { x: 86, y: 30, size: 30, depth: 0.85, blend: 'multiply', minBlur: 0, maxBlur: 1.8, svg: () => charmWashiFlower(7, ['#ff6c92', '#ffa46c']) },
      { x: 12, y: 42, size: 30, depth: 1.05, blend: 'multiply', minBlur: 0, maxBlur: 1.8, svg: () => charmMatisseBloom('#f05a3e', '#fbf4ea') },
      { x: 88, y: 52, size: 30, depth: 1.0,  blend: 'screen',   minBlur: 0, maxBlur: 1.8, svg: () => charmWashiFlower(6, ['#ffd1e6', '#9ad8ff', '#ffba8a']) },
      { x: 14, y: 62, size: 26, depth: 0.75, blend: 'screen',   minBlur: 0, maxBlur: 1.8, svg: () => charmWashiTape(['#9ab2ff', '#c7b8f0', '#ffd1e6']) },
      { x: 85, y: 74, size: 28, depth: 0.95, blend: 'multiply', minBlur: 0, maxBlur: 1.8, svg: () => charmMatisseTulip('#ec5438', '#4c6cd4') },
      { x: 10, y: 82, size: 28, depth: 0.75, blend: 'multiply', minBlur: 0, maxBlur: 1.8, svg: () => charmWashiFlower(6, ['#6f86e0', '#6ec49c', '#ff9a62']) },
      { x: 84, y: 91, size: 30, depth: 1.0,  blend: 'multiply', minBlur: 0, maxBlur: 1.8, svg: () => charmWashiFlower(6, ['#6078de', '#86a6f2', '#8882e2']) },
      { x: 16, y: 96, size: 25, depth: 0.8,  blend: 'multiply', minBlur: 0, maxBlur: 1.8, svg: () => charmWashiTape(['#6276da', '#8a9ef0', '#7e7ae0']) }
    ];
    const flowers = FLORA_SPEC.map(f => {
      const d = document.createElement('div');
      d.className = 'eden-fl';
      d.style.cssText = '--x:' + f.x + '%;--y:' + f.y + '%;--size:min(' + f.size + 'vw, 340px);mix-blend-mode:' + f.blend + ';';
      d.innerHTML = f.svg();
      floraHost.appendChild(d);
      const o = { el: d, svg: d.firstChild, depth: f.depth, minBlur: f.minBlur, maxBlur: f.maxBlur, b: 0, bt: 0, h: 0, ht: 0, base: Math.random() * 60 };
      d.querySelector('.pt').addEventListener('click', function (evt) {
        evt.stopPropagation();
        o.bt = o.bt ? 0 : 1;
        o.ht += 70;
        pulse();
      });
      return o;
    });

    /* 5-scene navigation dots (matches CodePen / Flowerboy) */
    let sceneOverride = null;
    const sceneDots = [];
    if (sceneNav) {
      sceneNav.innerHTML = '';
      SCENE_NAMES.forEach((name, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.setAttribute('aria-label', 'Scene ' + (idx + 1) + ': ' + name);
        btn.title = name;
        btn.addEventListener('click', function () {
          pulse();
          hideHint();
          const maxScroll = Math.max(0, document.documentElement.scrollHeight - H);
          if (maxScroll > H * 0.6) {
            sceneOverride = null;
            window.scrollTo({
              top: (idx / (N_SCENES - 1)) * maxScroll,
              behavior: motionMQ.matches ? 'instant' : 'smooth'
            });
          } else {
            sceneOverride = idx;
            if (paused) drawFrame(tNow, performance.now());
          }
        });
        sceneNav.appendChild(btn);
        sceneDots.push(btn);
      });
    }

    const bl = Array.from({ length: 5 }, (_, i) => ({ x: SCENES[0].p[i * 3] * (W / Math.max(1, H)), y: SCENES[0].p[i * 3 + 1], vx: 0, vy: 0 }));
    const bArr = new Float32Array(15);
    const ptr = { x: 0, y: 0, sx: 0, sy: 0, on: 0, g: 0, speed: 0 };
    const bf = { x: -200, y: -200, tx: innerWidth * 0.7, ty: innerHeight * 0.3, vx: 0 };
    let sm = 0, hue = 0, hueT = 0, grab = -1, down = null, ct = -99999, vel = 0, lastY = window.scrollY;
    let clk = { x: 0, y: 0 };

    const toG = e => ({ x: (e.clientX - W / 2) / Math.max(1, H), y: -(e.clientY - H / 2) / Math.max(1, H) });

    function turnLight() {
      hueT += 0.7;
      ct = performance.now();
      clk = { x: 0, y: 0 };
      hideHint();
      pulse();
      if (paused) drawFrame(tNow, performance.now());
    }

    if (turnBtn) {
      turnBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        turnLight();
      });
    }

    window.addEventListener('pointermove', function (e) {
      if (!e.isPrimary || state.theme !== 'eden') return;
      const g = toG(e);
      ptr.speed = Math.hypot(g.x - ptr.x, g.y - ptr.y);
      ptr.x = g.x; ptr.y = g.y; ptr.on = 1;
      bf.tx = e.clientX; bf.ty = e.clientY;
      hideHint();
    }, { passive: true });
    document.documentElement.addEventListener('pointerleave', () => { ptr.on = 0; });

    window.addEventListener('pointerdown', function (e) {
      if (!e.isPrimary || e.button !== 0 || state.theme !== 'eden' || paused) return;
      if (e.target.closest('a, button, input, select, textarea, dialog, #play, .play-tools, .eden-scenes, .hero, .row, .tile, .route, .tabbar, .theme-menu, .toast, .search-wrap')) return;
      const g = toG(e);
      ptr.x = g.x; ptr.y = g.y; ptr.on = 1;
      down = { x: e.clientX, y: e.clientY, start: performance.now(), touch: e.pointerType === 'touch', locked: false };
      bf.tx = e.clientX; bf.ty = e.clientY;
      let best = 9, bi = -1;
      bl.forEach((o, i) => {
        const d = Math.hypot(o.x - g.x, o.y - g.y);
        if (d < best) { best = d; bi = i; }
      });
      grab = best < 0.6 ? bi : -1;
      if (grab > -1) document.body.classList.add('eden-drag');
      clk = { x: g.x, y: g.y };
      ct = performance.now();
      hideHint();
    });

    // Keep a quick vertical swipe native; lock a deliberate drag before mobile starts scrolling.
    window.addEventListener('touchmove', function (e) {
      if (!down || !down.touch || grab < 0 || e.touches.length !== 1 || !e.cancelable) return;
      const t = e.touches[0];
      if (!down.locked && performance.now() - down.start < 180 &&
          Math.abs(t.clientY - down.y) > Math.abs(t.clientX - down.x)) return;
      e.preventDefault();
      if (!down.locked) { down.locked = true; pulse(); }
    }, { passive: false });

    const onUp = function (e) {
      if (!e.isPrimary) return;
      if (e.type === 'pointerup' && down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 10) {
        hueT += 0.7;
        pulse();
      }
      if (e.pointerType === 'touch') ptr.on = 0;
      down = null; grab = -1;
      document.body.classList.remove('eden-drag');
    };
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);

    let raf = 0;
    let tNow = 0;
    let lastStamp = 0;

    function drawFrame(t, nowMs) {
      const asp = W / Math.max(1, H);
      const maxScroll = Math.max(0, document.documentElement.scrollHeight - H);
      const scrollFrac = maxScroll > 20 ? cl(window.scrollY / maxScroll, 0, 1) : 0;
      const target = sceneOverride !== null ? sceneOverride : scrollFrac * (N_SCENES - 1);

      vel = paused ? 0 : vel * 0.9 + Math.abs(window.scrollY - lastY) / Math.max(1, H) * 0.4;
      lastY = window.scrollY;
      sm += (target - sm) * (paused ? 1 : 0.07);

      const i = Math.min(N_SCENES - 2, Math.floor(sm));
      const f0 = sm - i;
      const f = f0 * f0 * (3 - 2 * f0);
      const A = SCENES[i], B = SCENES[i + 1];
      const bg = lr(A.bg, B.bg, f);
      const C = lr(A.c, B.c, f);
      const P = lr(A.p, B.p, f);
      const ink = lr(A.ink, B.ink, f);
      const accent = lr(A.accent, B.accent, f);
      const sp = A.sp + (B.sp - A.sp) * f;

      const rs = x => Math.round(x * 255);
      const rgbInk = ink.map(rs);
      const rgbBg = bg.map(rs);
      const rgbAccent = accent.map(rs);
      document.body.style.setProperty('--eden-ink', 'rgb(' + rgbInk.join(',') + ')');
      document.body.style.setProperty('--eden-ink-muted', 'rgba(' + rgbInk.join(',') + ',0.68)');
      document.body.style.setProperty('--eden-ink-line', 'rgba(' + rgbInk.join(',') + ',0.16)');
      document.body.style.setProperty('--eden-bg', 'rgb(' + rgbBg.join(',') + ')');
      document.body.style.setProperty('--eden-accent', 'rgb(' + rgbAccent.join(',') + ')');

      const activeScene = cl(Math.round(sm), 0, N_SCENES - 1);
      sceneDots.forEach((dot, k) => {
        if (dot.classList.toggle('on', k === activeScene)) dot.setAttribute('aria-current', 'location');
        else dot.removeAttribute('aria-current');
      });

      ptr.sx += (ptr.x - ptr.sx) * 0.14;
      ptr.sy += (ptr.y - ptr.sy) * 0.14;
      ptr.g += (ptr.on - ptr.g) * 0.05;
      ptr.speed *= 0.9;
      hue += (hueT - hue) * (paused ? 1 : 0.05);

      bl.forEach((o, k) => {
        const hx = P[k * 3] * asp + Math.sin(t * 0.3 + k * 1.7) * 0.04;
        const hy = P[k * 3 + 1] + Math.cos(t * 0.27 + k * 2.1) * 0.035;
        let tx = hx, ty = hy, st = 0.012;
        if (grab === k) { tx = ptr.x; ty = ptr.y; st = 0.14; }
        else if (ptr.on && !paused) {
          const dx = ptr.x - o.x, dy = ptr.y - o.y, d = Math.hypot(dx, dy);
          if (d < 0.5) { o.vx += dx * 0.0007; o.vy += dy * 0.0007; }
        }
        o.vx = (o.vx + (tx - o.x) * st) * 0.86;
        o.vy = (o.vy + (ty - o.y) * st) * 0.86;
        o.x += o.vx; o.y += o.vy;
        bArr[k * 3] = o.x;
        bArr[k * 3 + 1] = o.y;
        bArr[k * 3 + 2] = P[k * 3 + 2] * (1 + 0.06 * Math.sin(t * 0.8 + k)) * (grab === k ? 1.15 : 1);
      });

      if (gl) {
        gl.uniform2f(U.R, cv.width, cv.height);
        gl.uniform1f(U.T, t);
        gl.uniform1f(U.hue, hue);
        gl.uniform1f(U.split, sp + vel * 0.05 + (paused ? 0 : ptr.speed * 0.2 * (grab > -1 ? 1 : 0.3)));
        gl.uniform3fv(U.bg, bg);
        gl.uniform3fv(U['c[0]'], C);
        gl.uniform3fv(U['b[0]'], bArr);
        gl.uniform3f(U.m, ptr.sx, ptr.sy, paused ? 0 : ptr.g);
        gl.uniform3f(U.k, clk.x, clk.y, paused ? 99 : (nowMs - ct) / 1000);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      } else {
        cv.style.filter = 'hue-rotate(' + hue + 'rad)';
        const x = 50 + ptr.x * 100 / asp, y = 50 - ptr.y * 100;
        cv.style.backgroundPosition = grab < 0 ? '' : '0 0, ' + (x - 72) + 'vw ' + (y - 24) + 'vh, 0 0, 0 0, 0 0';
        cv.style.backgroundRepeat = grab < 0 ? '' : 'repeat, no-repeat, no-repeat, no-repeat, no-repeat';
      }

      /* Focus-pulling blossoms: sharp near viewport center, dreamy bokeh above & below */
      flowers.forEach(o => {
        const r = o.el.getBoundingClientRect();
        if (r.bottom < -H * 0.5 || r.top > H * 1.5) return;
        const d = ((r.top + r.height / 2) - H / 2) / Math.max(1, H);
        const ad = Math.abs(d);
        if (Math.abs(o.bt - o.b) > 0.001) {
          o.b += (o.bt - o.b) * 0.09;
          o.el.style.setProperty('--radius', (0.52 + o.b * 0.2).toFixed(3));
        }
        o.h += (o.ht - o.h) * 0.08;
        const blur = Math.min(34, W * o.maxBlur / 100, Math.max(W * o.minBlur / 100, 1.5 + Math.pow(ad * 2.4, 1.6) * 24 * o.depth));
        o.svg.style.transform =
          'translateY(' + (paused ? 0 : (-d * 70 * o.depth).toFixed(1)) + 'px) ' +
          'rotate(' + (o.base + (paused ? 0 : d * 55) + o.b * 50 + t * 2).toFixed(1) + 'deg) ' +
          'scale(' + (1 + o.b * 0.4 + (1 - Math.min(1, ad)) * 0.06).toFixed(3) + ')';
        o.svg.style.filter = 'blur(' + blur.toFixed(1) + 'px) hue-rotate(' + (o.h + hue * 57).toFixed(0) + 'deg)';
        o.svg.style.opacity = cl(1.05 - ad * 0.6, 0.25, 1).toFixed(2);
      });

      /* Butterfly trailing pointer (84px, matching CodePen / Flowerboy) */
      if (bfEl && wl && wr) {
        if (paused) {
          bfEl.style.visibility = 'hidden';
        } else {
          bfEl.style.visibility = '';
          const px = bf.tx + Math.cos(t * 1.3) * 40;
          const py = bf.ty + Math.sin(t * 1.7) * 30 - 60;
          const ox = bf.x;
          bf.x += (px - bf.x) * 0.035;
          bf.y += (py - bf.y) * 0.035;
          bf.vx += ((bf.x - ox) - bf.vx) * 0.1;
          const flap = 0.3 + 0.7 * Math.abs(Math.sin(t * (9 + Math.min(14, Math.abs(bf.vx) * 4))));
          wl.setAttribute('transform', 'scale(' + flap.toFixed(3) + ',1)');
          wr.setAttribute('transform', 'scale(' + flap.toFixed(3) + ',1)');
          bfEl.style.transform = 'translate(' + (bf.x - 42).toFixed(1) + 'px,' + (bf.y - 42).toFixed(1) + 'px) rotate(' + cl(bf.vx * 4, -35, 35).toFixed(1) + 'deg)';
          bfEl.style.filter = 'hue-rotate(' + (hue * 57).toFixed(0) + 'deg) drop-shadow(0 4px 10px rgba(80,100,220,.25))';
        }
      }
    }

    function loop(now) {
      if (state.theme !== 'eden' || paused) { raf = 0; return; }
      if (!lastStamp) lastStamp = now;
      tNow += Math.min(0.05, (now - lastStamp) / 1000);
      lastStamp = now;
      drawFrame(tNow, now);
      raf = requestAnimationFrame(loop);
    }

    /* Clear manual scene override when scrolling a tall page; update static frame when paused */
    window.addEventListener('scroll', function () {
      if (state.theme !== 'eden') return;
      const maxScroll = Math.max(0, document.documentElement.scrollHeight - H);
      if (maxScroll > H * 0.6 && sceneOverride !== null) sceneOverride = null;
      if (paused) drawFrame(tNow, performance.now());
    }, { passive: true });

    function updateMotionBtn() {
      if (!motionBtn) return;
      const pauseIcon = motionBtn.querySelector('.icon-pause');
      const playIcon = motionBtn.querySelector('.icon-play');
      if (pauseIcon) pauseIcon.hidden = paused;
      if (playIcon) playIcon.hidden = !paused;
      const label = paused ? 'Play ambient light' : 'Pause ambient light';
      motionBtn.setAttribute('aria-label', label);
      motionBtn.title = label;
    }

    function syncTheme() {
      if (state.theme === 'eden') {
        resize();
        drawFrame(tNow, performance.now());
        if (!paused && !raf) {
          lastStamp = 0;
          raf = requestAnimationFrame(loop);
        }
      } else if (raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
      updateMotionBtn();
    }

    function onViewChange() {
      const maxScroll = Math.max(0, document.documentElement.scrollHeight - H);
      if (maxScroll > H * 0.6) sceneOverride = null;
      if (state.theme === 'eden' && paused) drawFrame(tNow, performance.now());
    }

    if (motionBtn) {
      motionBtn.addEventListener('click', function () {
        paused = !paused;
        pulse();
        syncTheme();
      });
    }
    motionMQ.addEventListener('change', function () {
      paused = motionMQ.matches;
      syncTheme();
    });

    syncTheme();
    return { syncTheme, turnLight, onViewChange };
  }

  /* ------------------------------------------------------------------ init */

  function init() {
    if (!window.APP_GARDEN) {
      document.getElementById('view').innerHTML = '<div class="empty">apps.js failed to load</div>';
      return;
    }
    data = window.APP_GARDEN;
    // hidden: true keeps an app out of the store for visitors; Lucy still sees it (see OWNER).
    if (!OWNER) data = Object.assign({}, data, { apps: data.apps.filter(a => !a.hidden) });
    catById = Object.fromEntries(data.categories.map(c => [c.id, c]));
    catIndex = Object.fromEntries(data.categories.map((c, i) => [c.id, i]));

    edenEngine = initEdenEngine();
    applyTheme(state.theme);
    renderModeToggle();
    renderThemeMenu();
    renderSortMenu();
    renderTabs();
    renderView();
    wireGlobalEvents();
    if (isLauncherMode()) buildAddButton();

    // /apps/#<id> (linked from the home page) opens that app's details.
    const openFromHash = function () {
      const id = decodeURIComponent(location.hash.slice(1));
      if (id && data.apps.some(a => a.id === id) && state.detail !== id) openDetail(id);
    };
    openFromHash();
    window.addEventListener('hashchange', openFromHash);

    // Rotating a phone/tablet across the phone breakpoint changes how many buttons a row shows.
    window.matchMedia('(max-width: 680px)').addEventListener('change', function () {
      if (state.tab !== 'play' || state.detail) renderView();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
