// The Contact card from /research/ (email form, social pills, inline profile previews, "Show all previews")
// and the footer line under it, shared by the site's main pages so they all end the same way.
//
// Put <div id="site-contact"></div> where the block should go (or leave it out: it then goes after <main>).
// data-heading="none" leaves out the small "Contact" heading, for a page that has its own.
// An element with id="mailSlot" elsewhere on the page becomes a second email button.
(() => {
  if (document.querySelector('.site-contact[data-built]')) return;
  if (!document.querySelector('link[href*="/site-contact.css"]')) {
    const l = document.createElement('link');
    l.rel = 'stylesheet';
    l.href = '/site-contact.css?v=e02e02a0';
    document.head.appendChild(l);
  }

  const CONTACT_TO = ['hello', 'lucylu.org'].join('@');
  let mount = document.getElementById('site-contact');
  if (!mount) {
    mount = document.createElement('div');
    mount.id = 'site-contact';
    (document.querySelector('main') || document.body.lastElementChild || document.body).after(mount);
  }
  mount.classList.add('site-contact');
  mount.dataset.built = '';
  const withHeading = mount.dataset.heading !== 'none';
  // The heading carries id="contact" unless the page already has a #contact section around it.
  const headingId = document.getElementById('contact') ? 'site-contact-title' : 'contact';
  const contactHref = '#' + (document.getElementById('contact') ? 'contact' : headingId);

  mount.innerHTML =
    (withHeading ? '<h2 id="' + headingId + '">Contact</h2>' : '') +
`<section class="contact-card"` + (withHeading ? ' aria-labelledby="' + headingId + '"' : ' aria-label="Contact"') + `>
  <div class="contact-pills">
    <button class="contact-pill" id="contact-mail-btn" type="button" hidden>Email</button>
    <a class="contact-pill" data-social="github" href="https://github.com/lucyellu" target="_blank" rel="noopener">GitHub</a>
    <a class="contact-pill" data-social="linkedin" href="https://www.linkedin.com/in/lucyluprofile/" target="_blank" rel="noopener">LinkedIn</a>
    <a class="contact-pill" data-social="youtube" href="https://www.youtube.com/@lucyxlu" target="_blank" rel="noopener">YouTube</a>
    <a class="contact-pill" data-social="instagram" href="https://instagram.com/lucyellu" target="_blank" rel="noopener">Instagram</a>
    <a class="contact-pill" data-social="x" href="https://x.com/laissez_fairie" target="_blank" rel="noopener">X</a>
    <button class="contact-pill" id="show-all-profiles" type="button" aria-expanded="false" aria-controls="profiles-wall">Show all</button>
  </div>
  <div class="profiles-wall" id="profiles-wall" aria-hidden="true">
    <div class="profiles-wall-inner">
      <div class="profiles-grid" id="profiles-grid"></div>
    </div>
  </div>
</section>
<footer class="site-contact-footer"><a href="/">lucylu.org</a> · <a href="/apps/" target="_blank" rel="noopener">App Store</a> · <a href="/text/" target="_blank" rel="noopener">Plain version</a> · <a href="` + contactHref + `">Contact</a></footer>
<dialog class="contact-dlg" id="contact-dlg" aria-labelledby="contact-dlg-title">
  <div class="dlg-head">
    <h3 id="contact-dlg-title">Send a message</h3>
    <button class="dlg-close" id="contact-dlg-close" type="button" aria-label="Close">&times;</button>
  </div>
  <form class="contact-form" id="contact-form">
    <label>Your email<input type="email" name="email" required autocomplete="email" placeholder="you@example.com"></label>
    <label><span>Name<i>optional</i></span><input type="text" name="name" autocomplete="name" placeholder="Your name"></label>
    <label><span>Message<i>optional</i></span><textarea name="message" rows="4" placeholder="Say hello…"></textarea></label>
    <input class="hp" type="text" name="_honey" tabindex="-1" autocomplete="off" aria-hidden="true">
    <div class="contact-form-row">
      <button class="contact-send" type="submit">Send message</button>
      <span class="contact-status" id="contact-status" role="status"></span>
    </div>
  </form>
</dialog>`;

  // Wire both email buttons (intro + Contact card) to open the Contact Form popup
  const contactDlg = document.getElementById('contact-dlg');
  const contactClose = document.getElementById('contact-dlg-close');
  const contactForm = document.getElementById('contact-form');
  const contactStatus = document.getElementById('contact-status');

  function openContactForm() {
    contactStatus.textContent = '';
    contactDlg.showModal();
    contactForm.elements.email.focus({ preventScroll: true });
  }

  const mailSlot = document.getElementById('mailSlot');
  if (mailSlot) {
    const topMailBtn = document.createElement('button');
    topMailBtn.type = 'button';
    topMailBtn.textContent = CONTACT_TO;
    topMailBtn.addEventListener('click', openContactForm);
    mailSlot.replaceWith(topMailBtn);
  }

  const cardMailBtn = document.getElementById('contact-mail-btn');
  cardMailBtn.textContent = CONTACT_TO;
  cardMailBtn.hidden = false;
  cardMailBtn.addEventListener('click', openContactForm);

  contactClose.addEventListener('click', () => contactDlg.close());
  contactDlg.addEventListener('click', e => { if (e.target === contactDlg) contactDlg.close(); });

  contactForm.addEventListener('submit', async e => {
    e.preventDefault();
    const f = contactForm.elements;
    const send = contactForm.querySelector('[type="submit"]');
    if (f._honey.value) return;
    const email = f.email.value.trim(), name = f.name.value.trim();
    send.disabled = true;
    contactStatus.textContent = 'Sending…';
    try {
      const res = await fetch('https://formsubmit.co/ajax/' + CONTACT_TO, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          email,
          name: name || '(not given)',
          message: f.message.value.trim() || '(No message, just their email.)',
          _subject: 'Message from lucylu.org' + (name ? ' · ' + name : ''),
          _template: 'table',
          _captcha: 'false',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || String(data.success) !== 'true') throw new Error(data.message || res.status);
      contactForm.reset();
      contactStatus.textContent = 'Sent! Thanks — I’ll reply to ' + email + '.';
    } catch {
      contactStatus.innerHTML = 'Couldn’t send right now — you can email me directly at <a href="mailto:' + CONTACT_TO + '">' + CONTACT_TO + '</a>.';
    }
    send.disabled = false;
  });

  // Lazy-load official X widgets.js only when an X preview opens
  let xWidgetLoaded = false;
  function loadXWidgets(container) {
    if (window.twttr?.widgets) { window.twttr.widgets.load(container); return; }
    if (xWidgetLoaded) return;
    xWidgetLoaded = true;
    const s = document.createElement('script');
    s.src = 'https://platform.twitter.com/widgets.js';
    s.async = true;
    s.onload = () => { if (window.twttr?.widgets) window.twttr.widgets.load(container); };
    document.head.appendChild(s);
  }

  function buildSocialProfileCard(u, label) {
    const wrap = document.createElement('div');
    wrap.className = 'social-card';
    const host = u.hostname.replace(/^www\./, '').toLowerCase();

    if (host === 'github.com') {
      wrap.innerHTML =
        '<div class="social-top">' +
          '<img class="social-avatar" src="https://github.com/lucyellu.png?size=160" alt="Lucy Lu on GitHub">' +
          '<div><p class="social-name">Lucy Lu</p><p class="social-handle">@lucyellu &middot; GitHub</p></div>' +
        '</div>' +
        '<p class="social-bio" data-gh-bio>Loading live repositories&hellip;</p>' +
        '<ul class="gh-repo-list" data-gh-repos></ul>';
      (async () => {
        try {
          const [uRes, rRes] = await Promise.all([
            fetch('https://api.github.com/users/lucyellu'),
            fetch('https://api.github.com/users/lucyellu/repos?sort=updated&per_page=3'),
          ]);
          const bioEl = wrap.querySelector('[data-gh-bio]');
          const reposEl = wrap.querySelector('[data-gh-repos]');
          if (uRes.ok) {
            const prof = await uRes.json();
            bioEl.textContent = (prof.bio || 'Open-source AI research, clinical ML, and browser instruments.') + ' · ' + prof.public_repos + ' public repos';
          }
          if (rRes.ok) {
            const repos = await rRes.json();
            reposEl.innerHTML = '';
            repos.slice(0, 3).forEach(r => {
              const li = document.createElement('li');
              const a = document.createElement('a');
              a.className = 'gh-repo-item';
              a.href = r.html_url; a.target = '_blank'; a.rel = 'noopener';
              a.innerHTML = '<span class="gh-repo-name"><span>' + r.name + '</span><span>' + (r.language || '') + (r.stargazers_count ? ' ★' + r.stargazers_count : '') + ' ↗</span></span>' +
                (r.description ? '<p class="gh-repo-desc">' + r.description + '</p>' : '');
              li.appendChild(a);
              reposEl.appendChild(li);
            });
          }
        } catch {
          const bioEl = wrap.querySelector('[data-gh-bio]');
          if (bioEl) bioEl.textContent = 'Open-source research code, Qualm sepsis veto, Heatloop, and browser instruments.';
        }
      })();
      return wrap;
    }

    if (host === 'huggingface.co') {
      wrap.innerHTML =
        '<div class="social-top">' +
          '<img class="social-avatar" src="https://huggingface.co/avatars/0e55c2a2158d3350ba3053e6bc862a32.svg" alt="Lucy Lu on Hugging Face">' +
          '<div><p class="social-name">Lucy Lu (lucy143)</p><p class="social-handle">Hugging Face &middot; Spaces, Models &amp; Data</p></div>' +
        '</div>' +
        '<ul class="gh-repo-list">' +
          '<li><a class="gh-repo-item" href="https://huggingface.co/spaces/lucy143/halo-sepsis-veto" target="_blank" rel="noopener"><span class="gh-repo-name"><span>Space: halo-sepsis-veto</span><span>Qualm ↗</span></span><p class="gh-repo-desc">White Circle Halo submission (gpt-oss-20b)</p></a></li>' +
          '<li><a class="gh-repo-item" href="https://huggingface.co/lucy143/gpt-oss-20b-sepsis-veto" target="_blank" rel="noopener"><span class="gh-repo-name"><span>gpt-oss-20b-sepsis-veto</span><span>Weights ↗</span></span><p class="gh-repo-desc">Post-trained ICU sepsis alarm veto model</p></a></li>' +
          '<li><a class="gh-repo-item" href="https://huggingface.co/lucy143/nemotron-3.5-lightning-sepsis-veto" target="_blank" rel="noopener"><span class="gh-repo-name"><span>nemotron-3.5-lightning-sepsis-veto</span><span>Weights ↗</span></span><p class="gh-repo-desc">Nemotron 3.5 Lightning Halo entry</p></a></li>' +
        '</ul>';
      return wrap;
    }

    if (host === 'youtube.com' || host === 'youtu.be') {
      const clips = [
        { id: 'K_Ev_Es7onw', name: 'Beat Bugs (Netflix)' },
        { id: '3yhwtlq6M1Y', name: 'Little Charmers' },
        { id: 'ELOKL_uuzIE', name: 'Starbreaker' },
        { id: '8Jjn_P_nJzQ', name: 'Lunescape' },
      ];
      wrap.innerHTML =
        '<div class="social-top">' +
          '<img class="social-avatar" src="https://yt3.googleusercontent.com/pKLXP7S666s5iri5vLseJ_kbvSv5kxuOI_OzHfKbUJ35a9i4r2iOyvG_qGPYefv4o2EK_5KkvA=s176-c-k-c0x00ffffff-no-rj" alt="Lucy Lu on YouTube">' +
          '<div><p class="social-name">Lucy Lu</p><p class="social-handle">@lucyxlu &middot; YouTube</p></div>' +
        '</div>' +
        '<div class="yt-embed-wrap" hidden><iframe title="YouTube video player" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe></div>' +
        '<div class="yt-thumb-grid" data-yt-grid></div>';
      const grid = wrap.querySelector('[data-yt-grid]');
      const playerWrap = wrap.querySelector('.yt-embed-wrap');
      const ifr = playerWrap.querySelector('iframe');
      clips.forEach(c => {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'yt-thumb-btn';
        b.innerHTML = '<img src="https://i.ytimg.com/vi/' + c.id + '/mqdefault.jpg" alt="' + c.name + '" loading="lazy"><span class="yt-thumb-cap">▶ ' + c.name + '</span>';
        b.addEventListener('click', () => {
          playerWrap.hidden = false;
          ifr.src = 'https://www.youtube-nocookie.com/embed/' + c.id + '?autoplay=1';
        });
        grid.appendChild(b);
      });
      return wrap;
    }

    if (host === 'x.com' || host === 'twitter.com') {
      wrap.style.padding = '8px 10px';
      wrap.innerHTML =
        '<div class="x-embed-slot">' +
          '<blockquote class="twitter-tweet" data-dnt="true" data-cards="hidden" data-conversation="none"><p lang="en" dir="ltr">Can a 20B model tell which sepsis alarms to drop?</p>&mdash; Lucy Lu (@laissez_fairie) <a href="https://twitter.com/laissez_fairie/status/2131737331472449632">December 12, 2026</a></blockquote>' +
        '</div>';
      loadXWidgets(wrap);
      return wrap;
    }

    if (host === 'linkedin.com') {
      // A still of the profile: cover, headline, and the Experience and Education timelines with logos.
      const L = '/assets/images/linkedin/';
      const row = (logo, title, org, when) => '<li class="li-item">' +
        (logo.charAt(0) === '/' ? '<img class="li-logo" src="' + logo + '" alt="" loading="lazy" width="40" height="40">' : '<span class="li-logo li-mono">' + logo + '</span>') +
        '<div><p class="li-role">' + title + '</p><p class="li-org">' + org + ' <span class="li-when">&middot; ' + when + '</span></p></div></li>';
      wrap.classList.add('li-card');
      wrap.innerHTML =
        '<div class="li-cover"><img src="' + L + 'cover.jpg" alt="" loading="lazy" width="800" height="200"></div>' +
        '<div class="li-head">' +
          '<img class="li-avatar" src="/assets/images/linkedin_Lucy%20Lu.jpg" alt="Lucy Lu on LinkedIn" width="72" height="72">' +
          '<p class="social-name">Lucy Lu</p>' +
          '<p class="li-headline">Creative engineer &middot; AI post-training and evaluation</p>' +
        '</div>' +
        '<p class="li-section">Experience</p>' +
        '<ul class="li-timeline">' +
          row(L + 'neuralens.jpg', 'Founder', 'Neuralens', '2019 &ndash; 2023') +
          row('P', 'Founder', 'Paperbox Studio', '2016 &ndash; present') +
          row('B', 'Creative Director', 'BCG Breakthrough Consulting', '2017 &ndash; 2018') +
          row(L + 'atomic-cartoons.jpg', '3D Animator', 'Atomic Cartoons &middot; Beat Bugs (Netflix)', '2014 &ndash; 2016') +
        '</ul>' +
        '<p class="li-section">Education</p>' +
        '<ul class="li-timeline">' +
          row(L + 'vfs.jpg', 'Vancouver Film School', '3D Animation &amp; Visual Effects', '2010 &ndash; 2012') +
          row(L + 'ualberta.jpg', 'University of Alberta', 'Biology', '2008 &ndash; 2010') +
        '</ul>';
      return wrap;
    }

    if (host === 'instagram.com') {
      // A still of the profile grid: the nine newest posts on @lucyellu, copied from the account's own export.
      const caps = ['Meeting folks at Google DeepMind', 'Instagram post', 'Instagram post', 'Don’t forget to wear sunscreen', 'Sunsets', 'Instagram post', 'On my mood board', 'Cherry blossom season in Tokyo', 'For the spread'];
      let tiles = '';
      for (let i = 1; i <= 9; i++) tiles += '<a class="ig-tile" href="https://instagram.com/lucyellu" target="_blank" rel="noopener"><img src="/assets/images/instagram/post-' + i + '.jpg" alt="' + caps[i - 1] + '" loading="lazy" width="300" height="400"></a>';
      wrap.innerHTML =
        '<div class="social-top">' +
          '<img class="social-avatar ig-avatar" src="/assets/images/instagram/avatar.jpg" alt="Lucy Lu on Instagram">' +
          '<div><p class="social-name">lucyellu</p><p class="social-handle">Lucy Lu &middot; Instagram</p></div>' +
        '</div>' +
        '<div class="ig-stats"><span><b>464</b> posts</span><span><b>3,319</b> followers</span><span><b>229</b> following</span></div>' +
        '<div class="ig-grid">' + tiles + '</div>';
      return wrap;
    }

    wrap.innerHTML = '<div class="social-top"><div class="social-avatar">' + label[0].toUpperCase() + '</div><div><p class="social-name">' + label + '</p><p class="social-handle">' + u.hostname + '</p></div></div>';
    return wrap;
  }

  // Expandable Contact shelves (multiple open at once, zero duplicates with Show all previews)
  const contactCard = mount.querySelector('.contact-card');
  const showAllBtn = document.getElementById('show-all-profiles');
  const profilesWall = document.getElementById('profiles-wall');
  const profilesGrid = document.getElementById('profiles-grid');
  const openShelves = new Map();
  let wallBuilt = false;

  function closeShelf(href) {
    const shelf = openShelves.get(href);
    if (!shelf) return;
    openShelves.delete(href);
    shelf.classList.remove('is-open');
    setTimeout(() => { if (shelf.parentNode) shelf.remove(); }, 360);
  }

  function toggleSocialShelf(href, label) {
    const u = new URL(href);
    if (profilesWall.classList.contains('is-open')) {
      const existing = profilesGrid.querySelector('a[href="' + u.href + '"], a[href="' + href + '"]');
      if (existing) { existing.closest('.inline-preview-card')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); return; }
    }
    if (openShelves.has(u.href)) { closeShelf(u.href); return; }

    const shelf = document.createElement('div');
    shelf.className = 'inline-preview';
    const inner = document.createElement('div');
    inner.className = 'inline-preview-inner';
    const card = document.createElement('div');
    card.className = 'inline-preview-card';
    const head = document.createElement('div');
    head.className = 'preview-head';
    head.innerHTML =
      '<div class="preview-meta"><span class="preview-title">' + label + '</span><span class="preview-host">' + u.hostname + '</span></div>' +
      '<div class="preview-actions"><a class="preview-btn is-primary" href="' + u.href + '" target="_blank" rel="noopener">New tab &#8599;</a><button class="preview-btn" type="button">Close &#10005;</button></div>';
    head.querySelector('button').addEventListener('click', () => closeShelf(u.href));
    card.append(head, buildSocialProfileCard(u, label));
    inner.appendChild(card);
    shelf.appendChild(inner);
    contactCard.appendChild(shelf);
    openShelves.set(u.href, shelf);
    requestAnimationFrame(() => {
      shelf.classList.add('is-open');
      shelf.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  }

  contactCard.querySelectorAll('a[data-social]').forEach(a => {
    a.addEventListener('click', e => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      e.preventDefault();
      toggleSocialShelf(a.href, a.textContent.trim());
    });
  });

  showAllBtn.addEventListener('click', () => {
    const open = !profilesWall.classList.contains('is-open');
    if (open) {
      for (const href of [...openShelves.keys()]) closeShelf(href);
      if (!wallBuilt) {
        wallBuilt = true;
        [
          ['GitHub', 'https://github.com/lucyellu'],
          ['X', 'https://x.com/laissez_fairie'],
          ['YouTube', 'https://www.youtube.com/@lucyxlu'],
          ['Hugging Face', 'https://huggingface.co/lucy143'],
          ['LinkedIn', 'https://www.linkedin.com/in/lucyluprofile/'],
          ['Instagram', 'https://instagram.com/lucyellu'],
        ].forEach(([name, url]) => {
          const u = new URL(url);
          const card = document.createElement('div');
          card.className = 'inline-preview-card';
          const head = document.createElement('div');
          head.className = 'preview-head';
          head.innerHTML = '<div class="preview-meta"><span class="preview-title">' + name + '</span><span class="preview-host">' + u.hostname + '</span></div>' +
            '<a class="preview-btn is-primary" href="' + url + '" target="_blank" rel="noopener">New tab &#8599;</a>';
          card.append(head, buildSocialProfileCard(u, name));
          profilesGrid.appendChild(card);
        });
      }
    }
    profilesWall.classList.toggle('is-open', open);
    profilesWall.setAttribute('aria-hidden', String(!open));
    showAllBtn.setAttribute('aria-expanded', String(open));
    showAllBtn.innerHTML = open ? 'Hide all' : 'Show all';
  });
})();
