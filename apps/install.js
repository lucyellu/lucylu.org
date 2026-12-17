// "Get" for the App Garden: helps a visitor put this app on their Home Screen.
//
// Every installable app under apps/<name>/ loads this file. It does nothing unless the page was opened
// with ?install (the App Garden's "Get" button links to <app>/?install), and nothing when the app is
// already running from the Home Screen.
//
// Where the browser allows it (Chrome, Edge, Samsung Internet and other Chromium browsers) the sheet's
// button opens the browser's own "Install app?" dialog, so the visitor only has to say yes. Safari on
// iPhone and iPad has no such dialog for a page to open, so there the sheet shows the two taps instead
// (Share, then Add to Home Screen). The name and icon come from the app's own manifest.webmanifest and
// apple-touch-icon, so the Home Screen icon looks the same on every phone.
(function () {
  'use strict';

  var params = new URLSearchParams(location.search);
  if (!params.has('install')) return;
  params.delete('install');
  var rest = params.toString();
  try { history.replaceState(history.state, '', location.pathname + (rest ? '?' + rest : '') + location.hash); } catch (e) { /* ignore */ }

  var standalone = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  if (standalone) return;

  var ua = navigator.userAgent || '';
  var isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var isAndroid = /Android/i.test(ua);
  var inAppBrowser = /FBAN|FBAV|FB_IAB|Instagram|LinkedInApp|Snapchat|TikTok|musical_ly|Line\/|MicroMessenger|Discord|GSA\/|\bTwitter/i.test(ua);
  var isFirefox = /Firefox|FxiOS/i.test(ua);
  var isChromium = !isIOS && !isFirefox && /Chrome|Chromium|CriOS|Edg\/|SamsungBrowser|OPR\//.test(ua);
  var isMacSafari = !isIOS && /Macintosh/.test(ua) && /Safari/.test(ua) && !/Chrome|Chromium|Edg\/|OPR\//.test(ua);
  var isMobile = isIOS || isAndroid || /Mobi/i.test(ua);
  var place = isMobile ? 'Home Screen' : (isMacSafari ? 'Dock' : 'computer');

  var deferredPrompt = null;
  var installed = false;
  var waitedForPrompt = false;
  var root = null;

  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferredPrompt = e;
    render();
  });
  window.addEventListener('appinstalled', function () {
    installed = true;
    deferredPrompt = null;
    render();
  });

  function appName() {
    var m = document.querySelector('meta[name="apple-mobile-web-app-title"]');
    var name = (m && m.content) || document.title || 'this app';
    return name.trim();
  }

  function appIcon() {
    var l = document.querySelector('link[rel="apple-touch-icon"]') || document.querySelector('link[rel~="icon"]');
    return l ? l.href : '';
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  var SHARE_ICON = '<svg class="glyph" viewBox="0 0 24 24" aria-label="Share"><path d="M12 15V3.5M7.5 8L12 3.5 16.5 8" /><path d="M8 11H6a1.5 1.5 0 0 0-1.5 1.5v7A1.5 1.5 0 0 0 6 21h12a1.5 1.5 0 0 0 1.5-1.5v-7A1.5 1.5 0 0 0 18 11h-2" /></svg>';
  var ADD_ICON = '<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="4" /><path d="M12 8.5v7M8.5 12h7" /></svg>';
  var DOTS_V = '<b class="key">&#8942;</b>';

  function steps(list) {
    return '<ol class="steps">' + list.map(function (s, i) {
      return '<li><span class="n">' + (i + 1) + '</span><span>' + s + '</span></li>';
    }).join('') + '</ol>';
  }

  // What the sheet says and offers on this browser.
  function body() {
    if (installed) {
      return { html: '<p class="done">Added. ' + esc(appName()) + ' is on your ' + place + ' now.</p>', primary: null };
    }
    if (inAppBrowser) {
      return {
        html: '<p>This browser, inside another app, can\'t add apps to your Home Screen. Open this page in ' +
          (isIOS ? 'Safari' : 'Chrome') + ' first:</p>' +
          steps([
            'Tap the <b>&#8943;</b> or share menu of this app\'s browser',
            'Choose <b>Open in ' + (isIOS ? 'Safari' : 'browser') + '</b>, or copy the link below and paste it there'
          ]),
        primary: { label: 'Copy link', action: copyLink }
      };
    }
    if (isIOS) {
      return {
        html: steps([
          'Tap ' + SHARE_ICON + ' <b>Share</b>' + (/CriOS|FxiOS|EdgiOS/.test(ua) ? ' in the address bar' : ' (in Safari it may be under <b>&#8943;</b>)'),
          'Scroll down and tap ' + ADD_ICON + ' <b>Add to Home Screen</b>',
          'Leave <b>Open as Web App</b> on, and tap <b>Add</b>'
        ]) + (isMobile ? '<div class="arrow" aria-hidden="true"></div>' : ''),
        primary: null
      };
    }
    if (deferredPrompt) {
      return {
        html: '<p>It opens in its own window with its own icon, without the browser around it.</p>',
        primary: { label: isMobile ? 'Add to Home Screen' : 'Install', action: promptInstall }
      };
    }
    if (isMacSafari) {
      return {
        html: steps(['In the menu bar, choose <b>File</b> &rsaquo; <b>Add to Dock&hellip;</b>', 'Click <b>Add</b>']),
        primary: null
      };
    }
    if (isFirefox && !isAndroid) {
      return {
        html: '<p>Firefox on a computer can\'t install web apps. Open this page in Chrome, Edge or Safari to add it, or just bookmark it.</p>',
        primary: { label: 'Copy link', action: copyLink }
      };
    }
    if (isChromium && !waitedForPrompt) {
      return { html: '<p class="muted">One moment&hellip;</p>', primary: null };
    }
    // Android Firefox, or a Chromium browser that didn't offer its dialog (already installed, or not eligible).
    return {
      html: steps(isMobile
        ? ['Open the browser menu ' + DOTS_V, 'Tap <b>Add to Home screen</b> (or <b>Install app</b>)', 'Tap <b>Add</b> or <b>Install</b>']
        : ['Open the browser menu ' + DOTS_V, 'Choose <b>Cast, save and share</b> &rsaquo; <b>Install page as app</b> (or <b>Apps</b> &rsaquo; <b>Install this site as an app</b>)'])
        + '<p class="muted small">If ' + esc(appName()) + ' is already installed, the menu shows <b>Open in app</b> instead.</p>',
      primary: null
    };
  }

  function promptInstall() {
    if (!deferredPrompt) return;
    var p = deferredPrompt;
    deferredPrompt = null;
    p.prompt();
    p.userChoice.then(function (choice) {
      if (choice && choice.outcome === 'accepted') installed = true;
      render();
    }, function () { render(); });
  }

  function copyLink(btn) {
    var url = location.origin + location.pathname;
    var done = function () { btn.textContent = 'Copied'; };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(done, function () { window.prompt('Copy this link:', url); });
    } else {
      window.prompt('Copy this link:', url);
    }
  }

  var CSS = '' +
    ':host{all:initial}' +
    '.scrim{position:fixed;inset:0;z-index:2147483646;background:rgba(10,12,20,.38);opacity:0;transition:opacity .25s ease;-webkit-tap-highlight-color:transparent}' +
    '.scrim.open{opacity:1}' +
    '.sheet{position:fixed;z-index:2147483647;left:50%;bottom:0;width:min(440px,100%);box-sizing:border-box;transform:translate(-50%,105%);transition:transform .32s cubic-bezier(.2,.8,.2,1);' +
      'background:#fbfaf7;color:#1b1c22;border-radius:22px 22px 0 0;padding:22px 22px calc(18px + env(safe-area-inset-bottom));' +
      'font:15px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif;box-shadow:0 -10px 40px rgba(0,0,0,.18)}' +
    '@media (min-width:600px){.sheet{border-radius:22px}}' +
    '.sheet.open{transform:translate(-50%,0)}' +
    '.head{display:flex;align-items:center;gap:14px;margin-bottom:14px}' +
    '.icon{width:62px;height:62px;border-radius:14px;flex:none;object-fit:cover;box-shadow:0 1px 3px rgba(0,0,0,.18),inset 0 0 0 .5px rgba(0,0,0,.1);background:#ddd}' +
    '.title{font-weight:650;font-size:17px;letter-spacing:-.01em}' +
    '.sub{color:#6b6d78;font-size:13px;margin-top:2px}' +
    'p{margin:0 0 12px}' +
    '.muted{color:#6b6d78}.small{font-size:13px;margin-top:10px}' +
    '.done{font-weight:600}' +
    '.steps{list-style:none;margin:0;padding:0;display:grid;gap:10px}' +
    '.steps li{display:flex;gap:12px;align-items:flex-start}' +
    '.n{flex:none;width:24px;height:24px;border-radius:50%;background:#ecebe6;display:grid;place-items:center;font-size:13px;font-weight:650}' +
    '.glyph{width:20px;height:20px;vertical-align:-4px;fill:none;stroke:#0a6cf0;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}' +
    '.key{font-size:18px;line-height:1;vertical-align:-1px}' +
    '.row{display:flex;gap:10px;margin-top:18px}' +
    'button{flex:1;appearance:none;border:0;border-radius:13px;padding:13px 14px;font:inherit;font-weight:650;cursor:pointer}' +
    '.primary{background:#0a6cf0;color:#fff}' +
    '.ghost{background:#ecebe6;color:#1b1c22}' +
    '.arrow{width:0;height:0;margin:14px auto 0;border:9px solid transparent;border-top-color:#9a9ca6;opacity:.7;animation:bob 1.4s ease-in-out infinite}' +
    '@keyframes bob{50%{transform:translateY(5px)}}' +
    '@media (prefers-reduced-motion:reduce){.sheet,.scrim{transition:none}.arrow{animation:none}}' +
    '@media (prefers-color-scheme:dark){.sheet{background:#1e1f25;color:#f1f0ec}.sub,.muted{color:#a2a4ae}.n,.ghost{background:#2d2e36;color:#f1f0ec}.glyph{stroke:#4c9bff}}';

  function render() {
    if (!root) return;
    var b = body();
    var icon = appIcon();
    var sheet = root.querySelector('.sheet');
    sheet.innerHTML =
      '<div class="head">' +
        (icon ? '<img class="icon" src="' + esc(icon) + '" alt="">' : '') +
        '<div><div class="title">' + esc(appName()) + '</div>' +
        '<div class="sub">' + esc(installed ? location.host : 'Add to your ' + place + ' · ' + location.host) + '</div></div>' +
      '</div>' +
      b.html +
      '<div class="row">' +
        (b.primary ? '<button type="button" class="primary">' + esc(b.primary.label) + '</button>' : '') +
        '<button type="button" class="ghost">' + (installed ? 'Done' : (b.primary ? 'Not now' : 'Got it')) + '</button>' +
      '</div>';
    if (b.primary) {
      var p = sheet.querySelector('.primary');
      p.addEventListener('click', function () { b.primary.action(p); });
    }
    sheet.querySelector('.ghost').addEventListener('click', close);
    fit();
  }

  // Keep the sheet on the part of the page that is actually on screen. On a page wider than the phone
  // (a canvas or clock face that spills over the edge), the browser's fixed-position box is wider and
  // taller than the screen, and a plain bottom:0 sheet would sit partly off it.
  function fit() {
    var vv = window.visualViewport;
    if (!root || !vv) return;
    var sheet = root.querySelector('.sheet');
    sheet.style.left = (vv.offsetLeft + vv.width / 2) + 'px';
    sheet.style.width = Math.min(440, vv.width) + 'px';
    sheet.style.bottom = 'auto';
    sheet.style.top = (vv.offsetTop + vv.height - sheet.offsetHeight - (vv.width >= 600 ? 24 : 0)) + 'px';
  }
  if (window.visualViewport) {
    visualViewport.addEventListener('resize', fit);
    visualViewport.addEventListener('scroll', fit);
  }

  function close() {
    if (!root) return;
    var host = root.host;
    root.querySelector('.sheet').classList.remove('open');
    root.querySelector('.scrim').classList.remove('open');
    root = null;
    setTimeout(function () { host.remove(); }, 350);
  }

  function open() {
    var host = document.createElement('div');
    host.setAttribute('data-app-install', '');
    root = host.attachShadow({ mode: 'open' });
    root.innerHTML = '<style>' + CSS + '</style><div class="scrim"></div>' +
      '<div class="sheet" role="dialog" aria-modal="true" aria-label="Add to ' + place + '"></div>';
    root.querySelector('.scrim').addEventListener('click', close);
    document.documentElement.appendChild(host);   // not body: a transformed or zoomed body would carry the sheet off-screen
    render();
    fit();
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        if (!root) return;
        root.querySelector('.sheet').classList.add('open');
        root.querySelector('.scrim').classList.add('open');
      });
    });
    // Chromium browsers fire beforeinstallprompt a moment after load; give it a few seconds before
    // falling back to menu directions.
    if (isChromium) {
      setTimeout(function () { waitedForPrompt = true; render(); }, 3000);
    }
  }

  function start() { setTimeout(open, 450); }
  if (document.readyState === 'complete') start();
  else window.addEventListener('load', start);
})();
