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
    { id: 'eden',     name: 'Eden',     swatch: 'linear-gradient(135deg,#ffaf7b,#7b8fe6 55%,#ffb3c1)', color: '#fbf4ea' },
    { id: 'metal',    name: 'Metal',    swatch: 'linear-gradient(135deg,#63646d,#2b2b2f)', color: '#131315' },
    { id: 'paper',    name: 'Paper',    swatch: 'linear-gradient(135deg,#e8e3d9,#c8bfa8)', color: '#e8e3d9' },
    { id: 'ash',      name: 'Warm ash', swatch: 'linear-gradient(135deg,#1a1612,#3a3128)', color: '#1a1612' },
    { id: 'ink',      name: 'Ink well', swatch: 'linear-gradient(135deg,#12131a,#3a4468)', color: '#12131a' },
    { id: 'lantern',  name: 'Lantern',  swatch: 'linear-gradient(135deg,#221b14,#a06838)', color: '#221b14' }
  ];

  const TABS = [
    { id: 'today', name: 'Today', icon: '<path d="M12 21v-8"></path><path d="M12 13c0-3.3-2.7-6-6-6 0 3.3 2.7 6 6 6z"></path><path d="M12 13c0-2.8 2.2-5 5-5 0 2.8-2.2 5-5 5z"></path>' },
    { id: 'apps', name: 'Apps', icon: '<rect x="3.5" y="3.5" width="7" height="7" rx="2"></rect><rect x="13.5" y="3.5" width="7" height="7" rx="2"></rect><rect x="3.5" y="13.5" width="7" height="7" rx="2"></rect><rect x="13.5" y="13.5" width="7" height="7" rx="2"></rect>' },
    { id: 'categories', name: 'Categories', icon: '<path d="M12 3l8 4.5-8 4.5-8-4.5z"></path><path d="M4 12.5l8 4.5 8-4.5"></path><path d="M4 16.5l8 4.5 8-4.5"></path>' }
  ];

  const MODE_KEY = 'appGarden.mode';
  const THEME_KEY = 'appGarden.theme.v2';
  const TAB_KEY = 'appCenter.tab';
  const MODES = ['local', 'public'];

  const SORT_KEY = 'appGarden.sort';
  const SORTS = [
    { id: 'category', name: 'Category', heading: '' },
    { id: 'alpha', name: 'Name A–Z', heading: 'All apps · A–Z' },
    { id: 'created', name: 'Date created', heading: 'All apps · newest first' },
    { id: 'modified', name: 'Date modified', heading: 'All apps · recently changed' },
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

  const state = {
    mode: readStored(MODE_KEY, MODES, defaultMode()),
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
    return THEMES.some(t => t.id === saved) ? saved : 'eden';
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
    return SORTS.some(s => s.id === saved) ? saved : 'category';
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

  // Local target: launcher route or a local/LAN url. Never falls back to web.
  function localHref(app) {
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

  function iconMarkup(app, cls) {
    if (app.icon) {
      return '<img class="' + cls + '" src="' + escapeHtml(app.icon) + '" alt="" />';
    }
    return '<div class="' + cls.replace('icon', 'mono').replace('row-icon', 'row-mono') +
      '" style="' + palVars(app) + '">' + initial(app) + '</div>';
  }

  /* ---------------------------------------------------------------- toast */

  function showToast(app, href) {
    const toast = document.getElementById('toast');
    document.getElementById('toast-name').textContent = 'Opening ' + app.name;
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
      ? '<img class="row-icon" src="' + escapeHtml(app.icon) + '" alt="" />'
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

  function heroMarkup(app) {
    const cat = catById[app.category];
    return '' +
      '<div class="hero-wrap">' +
        '<div class="hero-rim"></div>' +
        '<div class="hero" role="button" tabindex="0" data-app="' + escapeHtml(app.id) + '" style="' + palVars(app) + '">' +
          '<div class="hero-eyebrow">Featured' + (cat ? ' · ' + escapeHtml(cat.name) : '') + '</div>' +
          '<div class="hero-head">' +
            (app.icon
              ? '<img class="hero-icon" src="' + escapeHtml(app.icon) + '" alt="" />'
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
      ? '<div class="hero-grid">' + featuredList.map(heroMarkup).join('') + '</div>'
      : (featuredList[0] ? heroMarkup(featuredList[0]) : '');

    const todayLabel = new Intl.DateTimeFormat('en-US', {
      weekday: 'long', month: 'long', day: 'numeric'
    }).format(new Date());

    let html = '<div class="title-block">' +
      '<div class="eyebrow">' + escapeHtml(todayLabel) + ' · A personal garden</div>' +
      '<h1 class="view-title">Today</h1></div>' +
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
      '<h1 class="view-title">Results</h1></div>';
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
      '<h1 class="view-title">Apps</h1>' +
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
    let html = '<div class="title-block"><h1 class="view-title">Categories</h1></div><div class="section"><div class="tiles">';

    data.categories.forEach(function (cat, i) {
      const apps = appsIn(cat.id);
      const withIcons = apps.filter(a => a.icon).slice(0, 3);
      html += '<div class="tile" role="button" tabindex="0" data-cat="' + escapeHtml(cat.id) + '" style="' + catVars(cat, i) + '">' +
        '<div><div class="tile-name">' + escapeHtml(cat.name) + '</div>' +
        '<div class="tile-count">' + apps.length + (apps.length === 1 ? ' app' : ' apps') + '</div></div>' +
        '<div class="tile-icons">' +
          withIcons.map(a => '<img src="' + escapeHtml(a.icon) + '" alt="" />').join('') +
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
          ? '<img class="detail-icon" src="' + escapeHtml(app.icon) + '" alt="" />'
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

    if (loc || web) {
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
    if (app.launchId) {
      const lHref = isLauncherMode() ? '/launch/' + encodeURIComponent(app.launchId) : '';
      html += routeRow('Launcher', '/launch/' + app.launchId, !isPub && isLauncherMode(), app.id, lHref);
    }
    html += routeRow('Local', localRaw, !isPub && Boolean(localRaw), app.id, localRaw);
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

  function applyTheme(id) {
    state.theme = id;
    writeStored(THEME_KEY, id);
    document.body.setAttribute('data-theme', id);
    const meta = document.querySelector('meta[name="theme-color"]');
    const def = THEMES.find(t => t.id === id);
    if (meta && def && def.color) meta.setAttribute('content', def.color);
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

  function renderView() {
    const host = document.getElementById('view');
    const searchBox = document.getElementById('global-search');
    if (searchBox) searchBox.hidden = Boolean(state.detail);
    recentUse = readRecent();
    if (state.detail) {
      const app = data.apps.find(a => a.id === state.detail);
      host.innerHTML = app ? viewDetail(app) : viewApps();
    } else if (state.query.trim()) {
      host.innerHTML = viewSearch();
    } else if (state.tab === 'apps') {
      host.innerHTML = viewApps();
    } else if (state.tab === 'categories') {
      host.innerHTML = viewCategories();
    } else {
      host.innerHTML = viewToday();
    }
    if (isLauncherMode()) decorateForLauncher(host);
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

  function initEdenEngine() {
    const cv = document.getElementById('eden-gl');
    const floraHost = document.getElementById('eden-flora');
    const bfEl = document.getElementById('eden-bf');
    const wl = document.getElementById('eden-wl');
    const wr = document.getElementById('eden-wr');
    const motionBtn = document.getElementById('eden-motion-btn');
    if (!cv || !floraHost) return null;

    const motionMQ = window.matchMedia('(prefers-reduced-motion: reduce)');
    let paused = motionMQ.matches;

    const rgb = h => [1, 3, 5].map(i => parseInt(h.substr(i, 2), 16) / 255);
    const lr = (a, b, f) => a.map((v, i) => v + (b[i] - v) * f);
    const cl = (v, a, b) => Math.max(a, Math.min(b, v));

    /* Flowerboy 5-scene palette sequence: dawn parchment -> coral -> twilight garden -> sky honey -> rose mist */
    const SCENES = [
      { bg: '#fbf4ea', c: ['#7b8fe6', '#ff9a62', '#ffb3c1', '#c7b8f0', '#ffd2b0'], p: [[-0.20, -0.05, 0.27], [0.20, 0.20, 0.20], [0.04, -0.26, 0.20], [0.32, -0.12, 0.17], [-0.30, 0.26, 0.20]], ink: '#2b2233', sp: 0.006 },
      { bg: '#e3dce0', c: ['#ff3b0a', '#ff1f6b', '#ff6a3d', '#f48fb1', '#ff8a5c'], p: [[0.06, 0.00, 0.24], [-0.38, -0.12, 0.27], [0.00, -0.14, 0.28], [0.22, 0.12, 0.16], [-0.15, 0.22, 0.14]], ink: '#2b1620', sp: 0.010 },
      { bg: '#140f1e', c: ['#ff2d7a', '#a23cff', '#ffe600', '#ff7a00', '#00b8ff'], p: [[0.00, 0.27, 0.30], [0.00, -0.27, 0.30], [0.00, 0.00, 0.11], [0.30, 0.12, 0.14], [-0.30, -0.14, 0.14]], ink: '#fff3e6', sp: 0.024 },
      { bg: '#bfd4ea', c: ['#ffb01f', '#ff7a2a', '#e8a0c0', '#ffd36b', '#f59a7a'], p: [[-0.08, 0.00, 0.27], [0.12, 0.04, 0.24], [0.06, 0.13, 0.15], [0.24, -0.10, 0.19], [-0.22, -0.16, 0.14]], ink: '#22304a', sp: 0.008 },
      { bg: '#f6e9ef', c: ['#ff5c8a', '#ffa36b', '#8aa0ff', '#ffe27a', '#c9a0ff'], p: [[-0.25, 0.10, 0.22], [0.25, -0.10, 0.24], [0.00, 0.25, 0.17], [0.10, -0.28, 0.19], [-0.05, 0.00, 0.15]], ink: '#2b2233', sp: 0.012 }
    ].map(d => ({ bg: rgb(d.bg), c: d.c.flatMap(rgb), p: d.p.flat(), ink: rgb(d.ink), sp: d.sp }));
    const N_SCENES = SCENES.length;

    let gl = null;
    try { gl = cv.getContext('webgl', { antialias: false }); } catch (e) { gl = null; }
    let W = innerWidth, H = innerHeight, dpr = 1;
    function resize() {
      W = innerWidth; H = innerHeight;
      dpr = Math.min(devicePixelRatio || 1, 1.5, Math.sqrt(1500000 / Math.max(1, W * H)));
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
        vec3 scene(vec2 p){vec3 col=bg;for(int i=0;i<5;i++){float d=length(p-b[i].xy)/b[i].z;col=mix(col,c[i],exp(-d*d*1.4)*.82);}return col;}
        vec3 hr(vec3 c,float a){vec3 u=vec3(.57735);return c*cos(a)+cross(u,c)*sin(a)+u*dot(u,c)*(1.-cos(a));}
        void main(){
          vec2 p=(gl_FragCoord.xy-.5*R)/R.y;
          vec2 dk=p-k.xy;float dd=length(dk);
          vec2 q=p+normalize(dk+1e-5)*sin(dd*40.-k.z*7.)*.014*exp(-k.z*1.5)*exp(-dd*2.);
          vec2 dm=q-m.xy;float dl=length(dm);vec2 dir=normalize(dm+1e-5);
          float s=split*(.35+exp(-dl*dl*6.)*1.4);
          vec3 col=vec3(scene(q+dir*s).r,scene(q).g,scene(q-dir*s).b);
          col+=vec3(1.,.85,.6)*exp(-dl*dl*40.)*m.z*.28;
          col=hr(col,hue);
          float n=fract(sin(dot(gl_FragCoord.xy+floor(T*10.),vec2(12.9898,78.233)))*43758.5453);
          col+=(n-.5)*.055;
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

    /* Flowerboy focus-pulling botanical blossoms distributed across the scroll height */
    function flowerSvg(n, col) {
      let s = '';
      const rx = n > 7 ? 15 : 21;
      for (let i = 0; i < n; i++) {
        s += '<ellipse cx="0" cy="-46" rx="' + rx + '" ry="48" transform="rotate(' + (i * 360 / n) + ')"/>';
      }
      return '<svg viewBox="-100 -100 200 200" aria-hidden="true"><g class="pt" fill="' + col + '" fill-opacity=".56">' + s + '</g><circle r="9" fill="#fff" fill-opacity=".75" style="pointer-events:none"/></svg>';
    }
    /* x%, y% of page height, size vw, color, petals, parallax depth, mix-blend-mode */
    const FLORA_SPEC = [
      [88,  7, 32, '#6f86e0', 5, 1.0, 'multiply'],
      [10, 18, 24, '#ff9a62', 7, 0.6, 'multiply'],
      [86, 30, 30, '#ff3b5c', 8, 0.8, 'multiply'],
      [12, 42, 32, '#ff7a4d', 6, 1.1, 'multiply'],
      [88, 52, 28, '#ffd1e6', 9, 1.0, 'screen'],
      [14, 62, 24, '#9ad8ff', 6, 0.7, 'screen'],
      [85, 74, 30, '#ffffff', 5, 1.0, 'normal'],
      [10, 82, 24, '#e6738f', 7, 0.7, 'multiply'],
      [84, 91, 30, '#6f86e0', 6, 1.0, 'multiply'],
      [16, 96, 24, '#ff7a9a', 8, 0.8, 'multiply']
    ];
    const flowers = FLORA_SPEC.map(f => {
      const d = document.createElement('div');
      d.className = 'eden-fl';
      d.style.cssText = '--x:' + f[0] + '%;--y:' + f[1] + '%;--size:min(' + f[2] + 'vw, 340px);mix-blend-mode:' + f[6] + ';';
      d.innerHTML = flowerSvg(f[4], f[3]);
      floraHost.appendChild(d);
      const o = { el: d, svg: d.firstChild, depth: f[5], b: 0, bt: 0, h: 0, ht: 0, base: Math.random() * 60 };
      d.querySelector('.pt').addEventListener('click', function (evt) {
        evt.stopPropagation();
        o.bt = o.bt ? 0 : 1;
        o.ht += 70;
      });
      return o;
    });

    const bl = Array.from({ length: 5 }, (_, i) => ({ x: SCENES[0].p[i * 3] * (W / Math.max(1, H)), y: SCENES[0].p[i * 3 + 1], vx: 0, vy: 0 }));
    const bArr = new Float32Array(15);
    const ptr = { x: 0, y: 0, sx: 0, sy: 0, on: 0, g: 0, speed: 0 };
    const bf = { x: -200, y: -200, tx: innerWidth * 0.75, ty: innerHeight * 0.25, vx: 0 };
    let sm = 0, hue = 0, hueT = 0, grab = -1, down = null, ct = -99999, vel = 0, lastY = window.scrollY;
    let clk = { x: 0, y: 0 };

    const toG = e => ({ x: (e.clientX - W / 2) / Math.max(1, H), y: -(e.clientY - H / 2) / Math.max(1, H) });

    window.addEventListener('pointermove', function (e) {
      if (!e.isPrimary || state.theme !== 'eden') return;
      const g = toG(e);
      ptr.speed = Math.hypot(g.x - ptr.x, g.y - ptr.y);
      ptr.x = g.x; ptr.y = g.y; ptr.on = 1;
      bf.tx = e.clientX; bf.ty = e.clientY;
    }, { passive: true });
    document.documentElement.addEventListener('pointerleave', () => { ptr.on = 0; });

    window.addEventListener('pointerdown', function (e) {
      if (!e.isPrimary || e.button !== 0 || state.theme !== 'eden' || paused) return;
      if (e.target.closest('a, button, input, select, textarea, dialog, .hero, .row, .tile, .route, .tabbar, .theme-menu, .toast, .search-wrap')) return;
      const g = toG(e);
      ptr.x = g.x; ptr.y = g.y; ptr.on = 1;
      down = { x: e.clientX, y: e.clientY };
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
    });

    const onUp = function (e) {
      if (!e.isPrimary) return;
      if (e.type === 'pointerup' && down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 10) {
        hueT += 0.7;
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
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - H);
      const scrollFrac = cl(window.scrollY / maxScroll, 0, 1);
      const target = scrollFrac * (N_SCENES - 1);

      vel = paused ? 0 : vel * 0.9 + Math.abs(window.scrollY - lastY) / Math.max(1, H) * 0.4;
      lastY = window.scrollY;
      sm += (target - sm) * (paused ? 1 : 0.08);

      const i = Math.min(N_SCENES - 2, Math.floor(sm));
      const f0 = sm - i;
      const f = f0 * f0 * (3 - 2 * f0);
      const A = SCENES[i], B = SCENES[i + 1];
      const bg = lr(A.bg, B.bg, f);
      const C = lr(A.c, B.c, f);
      const P = lr(A.p, B.p, f);
      const ink = lr(A.ink, B.ink, f);
      const sp = A.sp + (B.sp - A.sp) * f;

      const rs = x => Math.round(x * 255);
      const rgbInk = ink.map(rs);
      document.body.style.setProperty('--eden-ink', 'rgb(' + rgbInk.join(',') + ')');
      document.body.style.setProperty('--eden-ink-muted', 'rgba(' + rgbInk.join(',') + ',0.68)');
      document.body.style.setProperty('--eden-ink-line', 'rgba(' + rgbInk.join(',') + ',0.16)');

      ptr.sx += (ptr.x - ptr.sx) * 0.14;
      ptr.sy += (ptr.y - ptr.sy) * 0.14;
      ptr.g += (ptr.on - ptr.g) * 0.05;
      ptr.speed *= 0.9;
      hue += (hueT - hue) * (paused ? 1 : 0.05);

      bl.forEach((o, k) => {
        const hx = P[k * 3] * asp + Math.sin(t * 0.3 + k * 1.7) * 0.04;
        const hy = P[k * 3 + 1] + Math.cos(t * 0.27 + k * 2.1) * 0.035;
        let tx = hx, ty = hy, st = 0.014;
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
        gl.uniform1f(U.split, sp + vel * 0.05 + (paused ? 0 : ptr.speed * 0.18 * (grab > -1 ? 1 : 0.35)));
        gl.uniform3fv(U.bg, bg);
        gl.uniform3fv(U['c[0]'], C);
        gl.uniform3fv(U['b[0]'], bArr);
        gl.uniform3f(U.m, ptr.sx, ptr.sy, paused ? 0 : ptr.g);
        gl.uniform3f(U.k, clk.x, clk.y, paused ? 99 : (nowMs - ct) / 1000);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      } else {
        cv.style.filter = 'hue-rotate(' + hue + 'rad)';
      }

      /* Focus-pulling blossoms: sharp near viewport center, dreamy bokeh above & below */
      flowers.forEach(o => {
        const r = o.el.getBoundingClientRect();
        if (r.bottom < -H * 0.5 || r.top > H * 1.5) return;
        const d = ((r.top + r.height / 2) - H / 2) / Math.max(1, H);
        const ad = Math.abs(d);
        o.b += (o.bt - o.b) * 0.09;
        o.h += (o.ht - o.h) * 0.08;
        const blur = Math.min(30, W * 0.018, 2 + Math.pow(ad * 2.3, 1.6) * 22 * o.depth);
        o.svg.style.transform =
          'translateY(' + (paused ? 0 : (-d * 70 * o.depth).toFixed(1)) + 'px) ' +
          'rotate(' + (o.base + (paused ? 0 : d * 55) + o.b * 50 + t * 2).toFixed(1) + 'deg) ' +
          'scale(' + (1 + o.b * 0.38 + (1 - Math.min(1, ad)) * 0.06).toFixed(3) + ')';
        o.svg.style.filter = 'blur(' + blur.toFixed(1) + 'px) hue-rotate(' + (o.h + hue * 57).toFixed(0) + 'deg)';
        o.svg.style.opacity = cl(0.95 - ad * 0.55, 0.22, 0.95).toFixed(2);
      });

      /* Butterfly trailing pointer */
      if (bfEl && wl && wr) {
        if (paused) {
          bfEl.style.visibility = 'hidden';
        } else {
          bfEl.style.visibility = '';
          const px = bf.tx + Math.cos(t * 1.3) * 36;
          const py = bf.ty + Math.sin(t * 1.7) * 28 - 54;
          const ox = bf.x;
          bf.x += (px - bf.x) * 0.035;
          bf.y += (py - bf.y) * 0.035;
          bf.vx += ((bf.x - ox) - bf.vx) * 0.1;
          const flap = 0.3 + 0.7 * Math.abs(Math.sin(t * (9 + Math.min(14, Math.abs(bf.vx) * 4))));
          wl.setAttribute('transform', 'scale(' + flap.toFixed(3) + ',1)');
          wr.setAttribute('transform', 'scale(' + flap.toFixed(3) + ',1)');
          bfEl.style.transform = 'translate(' + (bf.x - 36).toFixed(1) + 'px,' + (bf.y - 36).toFixed(1) + 'px) rotate(' + cl(bf.vx * 4, -35, 35).toFixed(1) + 'deg)';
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

    /* Update paused static frame on scroll so reduced-motion still shifts scenes gently */
    window.addEventListener('scroll', function () {
      if (state.theme === 'eden' && paused) drawFrame(tNow, performance.now());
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

    if (motionBtn) {
      motionBtn.addEventListener('click', function () {
        paused = !paused;
        syncTheme();
      });
    }
    motionMQ.addEventListener('change', function () {
      paused = motionMQ.matches;
      syncTheme();
    });

    syncTheme();
    return { syncTheme };
  }

  /* ------------------------------------------------------------------ init */

  function init() {
    if (!window.APP_GARDEN) {
      document.getElementById('view').innerHTML = '<div class="empty">apps.js failed to load</div>';
      return;
    }
    data = window.APP_GARDEN;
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
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
