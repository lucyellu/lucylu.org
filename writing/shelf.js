// The Writing index: reads the plain lists Blog Studio keeps in /writing/index.html, lays them out as a
// contents page (newest post first, then each section by year), and fills in each post's kicker, reading
// time and subtitle from the post's own masthead, so a newly published post needs nothing extra here.
(() => {
  const shelf = document.getElementById('shelf');
  if (!shelf) return;

  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];
  const CACHE = 'writing-shelf-v1';
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const pieces = n => `${n} ${n === 1 ? 'piece' : 'pieces'}`;
  const dayMonth = iso => { const [, m, d] = iso.split('-'); return `${+d} ${MONTHS[+m - 1]}`; };

  const sections = [...shelf.querySelectorAll('section.source')].map(s => ({
    name: s.querySelector('h2')?.textContent.trim() || '',
    items: [...s.querySelectorAll('li')].map(li => {
      const a = li.querySelector('a');
      return a && { href: a.getAttribute('href'), title: a.innerHTML, date: li.querySelector('.note')?.textContent.trim() || '' };
    }).filter(Boolean),
  })).filter(s => s.items.length);
  if (!sections.length) return;

  const all = sections.flatMap(s => s.items);
  const lead = all.reduce((a, b) => (b.date > a.date ? b : a));
  const metaSlots = new Map(); // href -> [{meta, dek}]
  const slot = (href, meta, dek, withYear) => {
    if (!metaSlots.has(href)) metaSlots.set(href, []);
    metaSlots.get(href).push({ meta, dek, withYear });
  };

  const titleLink = (item, arrow) => {
    const a = el('a');
    a.href = item.href;
    a.innerHTML = item.title; // from our own index page
    if (arrow) a.append(el('span', 'arrow', '→'));
    a.querySelector('.arrow')?.setAttribute('aria-hidden', 'true');
    return a;
  };

  const frag = document.createDocumentFragment();

  // the newest post, set large
  {
    const art = el('article', 'lead');
    const rail = el('div', 'rail');
    rail.append(el('span', 'lead-label', 'Latest'));
    const body = el('div', 'lead-body');
    const meta = el('p', 'entry-meta');
    const h = el('h2', 'lead-title');
    h.append(titleLink(lead));
    const dek = el('p', 'lead-dek');
    dek.hidden = true;
    const more = el('span', 'lead-more', 'Read ');
    more.append(el('span', 'arrow', '→'));
    more.setAttribute('aria-hidden', 'true');
    body.append(meta, h, dek, more);
    art.append(rail, body);
    frag.append(art);
    slot(lead.href, meta, dek, true);
    renderMeta(meta, lead, null, true);
  }

  // each section, by year
  sections.forEach((sec, si) => {
    const items = sec.items;
    if (si > 0) {
      const br = el('div', 'break');
      br.setAttribute('aria-hidden', 'true');
      br.append(el('div', 'fleuron'));
      frag.append(br);
    }
    const section = el('section', 'shelf-section');
    section.id = sec.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const head = el('div', 'shelf-head');
    const hr = el('div', 'rail');
    hr.append(el('span', 'rail-num', ROMAN[si] || String(si + 1)));
    const hb = el('div', 'shelf-head-body');
    hb.append(el('h2', null, sec.name), el('p', 'shelf-head-count', pieces(sec.items.length)));
    head.append(hr, hb);
    section.append(head);

    const years = new Map();
    items.forEach(i => {
      const y = i.date.slice(0, 4) || '—';
      if (!years.has(y)) years.set(y, []);
      years.get(y).push(i);
    });
    for (const [y, list] of years) {
      const yr = el('div', 'year');
      const rail = el('div', 'rail');
      const inner = el('div', 'rail-inner');
      inner.append(el('span', 'year-num', y), el('span', 'year-count', pieces(list.length)));
      rail.append(inner);
      const body = el('div', 'year-body');
      const ol = el('ol', 'entries');
      list.forEach(item => {
        const li = el('li', 'entry');
        const meta = el('p', 'entry-meta');
        const h = el('h3', 'entry-title');
        h.append(titleLink(item, true));
        const dek = el('p', 'entry-dek');
        dek.hidden = true;
        li.append(meta, h, dek);
        ol.append(li);
        slot(item.href, meta, dek, false);
        renderMeta(meta, item, null, false);
      });
      body.append(ol);
      yr.append(rail, body);
      section.append(yr);
    }
    frag.append(section);
  });

  shelf.replaceChildren(frag);

  const count = document.querySelector('.shelf-count');
  if (count) {
    const ys = all.map(i => i.date.slice(0, 4)).filter(Boolean).sort();
    count.textContent = `${pieces(all.length)}${ys.length ? `, ${ys[0]}–${ys[ys.length - 1]}` : ''}`;
    count.hidden = false;
  }

  // kicker · date · reading time (and co-authors), then the subtitle
  function renderMeta(metaEl, item, info, withYear) {
    const parts = [];
    if (info?.kicker && !['Blog', 'Writing'].includes(info.kicker)) parts.push(['k', info.kicker]);
    if (item.date) {
      const t = el('time', null, withYear ? `${dayMonth(item.date)} ${item.date.slice(0, 4)}` : dayMonth(item.date));
      t.dateTime = item.date;
      parts.push(['t', t]);
    }
    if (info?.mins && !/^1 min/.test(info.mins)) parts.push(['m', info.mins]); // ("1 min" is a page that mostly links out)
    if (info?.by && info.by !== 'Lucy Lu') parts.push(['by', info.by]);
    metaEl.replaceChildren(...parts.map(([cls, v]) => {
      const s = el('span', cls);
      if (typeof v === 'string') s.textContent = v; else s.append(v);
      return s;
    }));
  }
  const apply = (href, info) => {
    const item = all.find(i => i.href === href);
    (metaSlots.get(href) || []).forEach(({ meta, dek, withYear }) => {
      renderMeta(meta, item, info, withYear);
      const text = info?.dek || '';
      if (dek.textContent !== text) {
        dek.textContent = text;
        dek.hidden = !text;
        if (text) { dek.classList.remove('fill'); void dek.offsetWidth; dek.classList.add('fill'); }
      }
    });
  };

  const read = () => { try { return JSON.parse(localStorage.getItem(CACHE)) || {}; } catch { return {}; } };
  const write = v => { try { localStorage.setItem(CACHE, JSON.stringify(v)); } catch { /* private mode */ } };
  const cache = read();
  all.forEach(i => { if (cache[i.href]) apply(i.href, cache[i.href]); });

  const parse = html => {
    const d = new DOMParser().parseFromString(html, 'text/html');
    const ps = [...d.querySelectorAll('.masthead-meta p')];
    const txt = p => p.textContent.replace(/\s+/g, ' ').trim();
    const mins = ps.map(txt).find(t => /\bmin read$/i.test(t));
    const by = ps.find(p => !p.className && !p.querySelector('time') && !/\bmin read$/i.test(txt(p)));
    const dek = d.querySelector('.masthead .dek');
    return {
      kicker: txt(d.querySelector('.masthead-meta .kicker') || el('p')),
      mins: mins || '',
      by: by ? txt(by) : '',
      dek: dek ? txt(dek) : '',
    };
  };
  Promise.all(all.map(i => fetch(i.href)
    .then(r => (r.ok ? r.text() : Promise.reject(r.status)))
    .then(html => { const info = parse(html); cache[i.href] = info; apply(i.href, info); })
    .catch(() => { /* keep whatever we had */ })))
    .then(() => {
      const keep = {};
      all.forEach(i => { if (cache[i.href]) keep[i.href] = cache[i.href]; });
      write(keep);
    });
})();
