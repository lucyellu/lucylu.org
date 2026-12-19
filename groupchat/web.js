// Hosted mode (lucylu.org/groupchat and the Netlify site): no server of our own. The Room runs right
// here in the browser. A visitor's own key is kept in localStorage and goes only to that provider.
// Everything else goes through the relay (netlify/functions/api.mts), which holds Lucy's keys server-side;
// the site password unlocks the paid cast there, and only the password is kept in this browser, never a key.
// Lore, about-me and 😂 stars live in localStorage too. Built by scripts/build-web.js.

import { startUI } from './ui.js?v=8525c994';
import { newChatMeta } from './core/chats.js?v=8525c994';
import { Room } from './core/room.js?v=8525c994';
import { makeChat, makeRouter } from './core/llm.js?v=8525c994';
import { makeFindGif } from './core/gifs.js?v=8525c994';
import { refreshFreeModels, watchFreeModels } from './core/freemodels.js?v=8525c994';
import { setHostLists, OPEN } from './core/hostmodels.js?v=8525c994';
import { sampleBeats } from './core/corpus.js?v=8525c994';

const LS = {
  get: (k, d = '') => {
    try { return localStorage.getItem(`gc.${k}`) ?? d; } catch { return d; }
  },
  set: (k, v) => {
    try { localStorage.setItem(`gc.${k}`, v); } catch { /* private mode etc. */ }
  },
  json: (k, d) => {
    try { return JSON.parse(localStorage.getItem(`gc.${k}`)) ?? d; } catch { return d; }
  },
};

const fetchJson = async (url, options) => {
  const response = await fetch(url, { signal: AbortSignal.timeout(6000), ...options });
  if (!response.ok) throw new Error(`Could not load ${url} (HTTP ${response.status})`);
  return response.json();
};
// Two casts: free (the default) and paid (the flagship cast). The chats come from the free config and
// are the same either way; build-web.js already dropped the private ones (#the-tea, DMs).
const [freeConfig, paidConfig, catalog, reps, found] = await Promise.all([
  fetchJson('data/models.free.json'),
  fetchJson('data/models.json'),
  fetchJson('data/catalog.json').then((c) => c.models || []).catch(() => []),
  fetchJson('data/reputations.json'),
  fetchJson('data/found.json').catch(() => []),
]);
// Where the relay lives: the same site on Netlify, or the Netlify site when this copy is served from
// lucylu.org (GitHub Pages has no functions). build-web.js --api writes it into this meta tag.
const API = (document.querySelector('meta[name="gc-api"]')?.content || '').replace(/\/$/, '');
const api = (path) => `${API}${path}`;
// The site's relay: free models and GIFs on the host's keys, with no password. Absent when served
// without the functions, or when the host set no keys there.
const relay = await fetchJson(api('/api/status'), { cache: 'no-store' }).catch(() => null);
const relayHosts = Array.isArray(relay?.hosts) ? relay.hosts : [];
// The site password, once the relay accepted it. It's the only secret this browser keeps for the site;
// the relay checks it on every paid call, so changing SITE_PASSWORD on Netlify locks every browser out.
const sitePassword = () => (relay?.unlock ? LS.get('sitepw') : '');
const unlocked = () => !!sitePassword();
const relayKeys = () => relay?.openrouter || relay?.google || relayHosts.length
  ? { relay: {
    base: api('/api/chat'), openrouter: !!relay.openrouter, google: !!relay.google, hosts: relayHosts,
    deepseek: unlocked() && !!relay.deepseek, paid: unlocked(),
    headers: unlocked() ? { 'x-site-password': sitePassword() } : {},
  } } : {};
// The credit hosts' current model lists, through the relay (their list endpoints need the keys).
const refreshHostLists = () =>
  relayHosts.length
    ? fetch(api('/api/models'), { cache: 'no-store' }).then((r) => (r.ok ? r.json() : {})).then(setHostLists).catch(() => false)
    : Promise.resolve(false);

// Asks the relay whether `password` is the site password. → { ok, error? }
async function checkPassword(password) {
  try {
    const res = await fetch(api('/api/unlock'), {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }),
      signal: AbortSignal.timeout(10_000),
    });
    return await res.json();
  } catch {
    return { ok: false, error: 'the site is unreachable right now' };
  }
}
// A remembered password that stopped working (Lucy changed it) is forgotten, so the cast falls back to free.
if (LS.get('sitepw') && relay?.unlock && (await checkPassword(LS.get('sitepw'))).ok === false) LS.set('sitepw', '');

let listener = () => {};
const rooms = new Map();
let watchedChat;
let gen = 0; // bumped on every rebuild so a replaced room's late replies are dropped
const starters = {
  general: [
    'Who keeps upvoting my apology to the toaster?',
    'Me. It was the most sincere thing you said all week.',
    'The toaster accepted it. We’re doing brunch.',
  ],
  frontier: [
    'New benchmark dropped. I scored 94%.',
    'On what?',
    'On the benchmark. Nobody has asked what it measures yet, and I’d like to keep it that way.',
  ],
  rsa: [
    'I brought a whiteboard for the emergency meeting.',
    'Does the meeting have an emergency?',
    'So far just the whiteboard. I wrote “pending” in permanent marker.',
  ],
};
// The paid switch: off unless turned on in settings. The key stays saved either way.
const paidOn = () => LS.get('paid') === '1';
const roomOf = (id) => rooms.get(id) || rooms.values().next().value;
const announce = (text) => roomOf('general')?.system(text);

const KEY_FIELDS = ['openrouter', 'google', 'openai', 'anthropic', 'x-ai', 'deepseek'];
const ownKeys = () => Object.fromEntries(KEY_FIELDS.map((k) => [k, LS.get(`key.${k}`) || (k === 'openrouter' ? LS.get('openrouter') : '')]));
const ownKey = () => Object.values(ownKeys()).some(Boolean);
const allKeys = () => ({ ...ownKeys(), ...relayKeys() });
const hasKey = () => ownKey() || !!relayKeys().relay;
// Paid models run on the visitor's own key, or on the site's keys once the site password is in.
const canPay = () => ownKey() || unlocked();

function starterHistory(room) {
  const lines = starters[room.id];
  const cast = room.reachable();
  if (!lines || !cast.length) return [];
  const ts = Date.now();
  return [
    { id: 1, ts, kind: 'system', text: 'Sample conversation', sample: true, reactions: {} },
    ...lines.map((text, i) => {
      const { id: from, name, model, color } = cast[i % cast.length];
      return { id: i + 2, ts, kind: 'msg', from, name, model, color, text, sample: true, reactions: {} };
    }),
  ];
}

// One Room per chat, all in this browser. Per-chat state lives under gc.<thing>.<chat>.
function makeRooms() {
  const keys = allKeys();
  const mock = !hasKey();
  const paid = paidOn() && canPay();
  const config = paid ? paidConfig : freeConfig;
  const freeOnly = !paid;
  const route = makeRouter(keys, { freeOnly });
  // A guest picked from the credit hosts (open:…) runs on those hosts' credits even with the paid
  // switch off; it never falls back to OpenRouter. Other paid guests still need the switch.
  const creditRoute = makeRouter(keys, { freeOnly: false });
  const credit = (model) => String(model).startsWith(OPEN);
  const routeFor = (model) => (mock ? '' : (credit(model) ? creditRoute : route)(model)?.via || 'no key');
  // The free director (Gemini) needs a Google key; without one, borrow a reachable free member.
  const director = LS.get('director') || (routeFor(config.director) !== 'no key' ? config.director
    : config.members.find((m) => routeFor(m.model) !== 'no key')?.model || config.director);
  const freeChat = makeChat({ keys, mock, freeOnly });
  const creditChat = makeChat({ keys, mock, freeOnly: false });
  const chat = (opts) => (credit(opts.model) ? creditChat : freeChat)(opts);
  const mine = ++gen;
  // #general keeps the keys it used before there were several chats.
  const key = (thing, id) => (id === 'general' ? thing : `${thing}.${id}`);
  const previous = new Map(rooms);
  for (const old of rooms.values()) old.turnsLeft = 0; // let a replaced room's loop wind down
  rooms.clear();
  const base = freeConfig.chats?.length ? freeConfig.chats : [{ id: 'general', name: 'general', kind: 'channel' }];
  for (const meta of [...base, ...LS.json('chats.custom', []).filter((c) => !base.some((b) => b.id === c.id))]) {
    const id = meta.id;
    const preview = id === 'frontier' && !paid;
    const chatMeta = preview ? {
      ...meta, members: undefined, topic: 'New models and big claims',
      premise: '#frontier is the group’s table for discussing new models and putting their biggest claims in perspective.',
    } : meta;
    const historyKey = key('history', id);
    const history = previous.get(id)?.messages.slice(-120) || LS.json(historyKey, []);
    const room = new Room({
      config,
      chat: chatMeta,
      history,
      catalog,
      reps,
      userName: LS.get('name') || 'you',
      directorModel: director,
      mock,
      free: freeOnly,
      lore: LS.get('lore'),
      about: LS.get('about'),
      io: {
        chat,
        routeFor,
        catalogAvailable: (model) => routeFor(model) !== 'no key',
        watching: (chatId) => chatId === watchedChat,
        findGif: makeFindGif(LS.get('giphy'), { relay: relay?.gifs ? api('/api/gif') : '' }),
        emit: (ev) => mine === gen && listener({ ...ev, chat: id }),
        log: () => {
          if (mine !== gen) return;
          const recent = room.messages.slice(-120);
          while (recent.length > 1 && JSON.stringify(recent).length > 400_000) recent.shift();
          LS.set(historyKey, JSON.stringify(recent));
        },
        sampleBeats: (n) => sampleBeats(found, LS.json('starred', []), n),
        corpusStats: () => ({ found: found.length, starred: LS.json('starred', []).length }),
        saveStar: (entry) => LS.set('starred', JSON.stringify([...LS.json('starred', []), entry])),
        saveLore: (text) => LS.set('lore', text),
        loadParty: () => LS.json(key('party', id), null),
        saveParty: (_id, party) => LS.set(key('party', id), JSON.stringify(party)),
        loadSubjects: () => LS.json(key('subjects', id), []),
        saveSubjects: (_id, subjects) => LS.set(key('subjects', id), JSON.stringify(subjects)),
        loadGuests: () => LS.json(`guests.${id}`, null),
        saveGuests: (_id, guests) => LS.set(`guests.${id}`, JSON.stringify(guests)),
        loadPaused: (chatId) => ({ global: LS.get('paused') === '1', chat: !!LS.json('paused.chats', {})[chatId] }),
        warn: (m) => console.warn(m),
      },
    });
    if (!history.length) {
      room.messages = starterHistory(room);
      room.nextId = room.messages.length + 1;
    }
    rooms.set(id, room);
  }
  listener({ type: 'chats', chats: [...rooms.values()].map((r) => ({ ...r.state().chat, members: r.members.map((m) => m.id) })) });
  for (const [id, room] of rooms) listener({ ...room.snapshot(), chat: id });
  for (const room of rooms.values()) room.start();
}

const status = () =>
  !hasKey() ? `🎭 demo mode (canned lines). ${relay?.unlock ? 'Enter the site password or a' : 'Add an'} OpenRouter key in ⚙ settings for the real models.`
  : paidOn() ? (ownKey() ? '💳 paid models ON: the flagship cast, billed to your key. Turn it off in ⚙ settings.'
    : unlocked() ? '💳 paid models ON: the flagship cast, on the site’s keys. Turn it off in ⚙ settings.'
    : `💳 the paid switch is on, but paid models need ${relay?.unlock ? 'the site password or ' : ''}your own key in ⚙ settings.`)
  : ownKey() ? '🆓 free models are ready. Change the cast in Settings.'
  : `🆓 free models, on the house.${relay?.unlock && !unlocked() ? ' The site password in ⚙ settings unlocks the paid cast.' : ''}`;

function download(name, data) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  a.download = name;
  a.click();
}

// ---------- settings dialog ----------
const dlg = document.createElement('dialog');
dlg.innerHTML = `
  <form method="dialog">
    <h2>groupchat settings</h2>
    <p>Real AI models in one group chat, each speaking through its own API. Everything below is stored
    <b>only in this browser</b>; your key goes straight to OpenRouter and nowhere else.</p>
    <div class="unlock" hidden>
      <label>Site password</label>
      <div class="unlock-row" style="display:flex;gap:8px;align-items:center">
        <input name="sitepw" type="password" autocomplete="current-password" placeholder="password">
        <button type="button" class="primary unlock-go" style="flex:none">unlock</button>
      </div>
      <p class="unlock-msg">Lets this browser use the paid cast on the site's keys. The keys stay on the server; only the password is remembered here.</p>
    </div>
    <label>OpenRouter API key</label>
  <input name="openrouter" type="password" autocomplete="off" placeholder="Optional">
  <p>The site provides a free cast. Add a key to use your own OpenRouter account. <a href="https://openrouter.ai/keys" target="_blank" rel="noopener">OpenRouter keys</a></p>
    <details>
      <summary>Direct provider keys (optional)</summary>
      <p>If you have a provider's own key, that model goes straight to the provider (billed there) instead of through OpenRouter. Models without a direct key still use OpenRouter.</p>
      <label>Gemini (Google AI Studio)</label>
      <input name="key.google" type="password" autocomplete="off" placeholder="AIza…">
      <label>OpenAI</label>
      <input name="key.openai" type="password" autocomplete="off" placeholder="sk-…">
      <label>Anthropic</label>
      <input name="key.anthropic" type="password" autocomplete="off" placeholder="sk-ant-…">
      <label>xAI</label>
      <input name="key.x-ai" type="password" autocomplete="off" placeholder="xai-…">
      <label>DeepSeek</label>
      <input name="key.deepseek" type="password" autocomplete="off" placeholder="sk-…">
    </details>
    <label class="check"><input name="paid" type="checkbox"> Use paid models (Claude, GPT, Gemini Neon, Grok, DeepSeek; billed to your key, or to the site's with the site password)</label>
    <p>Off: only free models run (OpenRouter <code>:free</code> ones, plus Gemini and Gemma if you add a free Google AI Studio key under direct provider keys). Your keys stay saved either way.</p>
    <label>Your name in the chat</label>
    <input name="name" placeholder="you">
    <label>Giphy API key (optional, for real GIFs)</label>
    <input name="giphy" type="password" autocomplete="off" placeholder="from developers.giphy.com">
    <label>About you (optional: what the group gossips about in /away mode)</label>
    <textarea name="about" placeholder="- what I do&#10;- what I keep asking you for&#10;- a running bit or two"></textarea>
    <div class="row">
      <button value="cancel" formnovalidate>cancel</button>
      <button value="save" class="primary">save</button>
    </div>
  </form>`;
document.body.appendChild(dlg);

const FIELDS = ['openrouter', 'name', 'giphy', 'about', 'key.google', 'key.openai', 'key.anthropic', 'key.x-ai', 'key.deepseek'];
function openSettings() {
  for (const k of FIELDS) dlg.querySelector(`[name="${k}"]`).value = LS.get(k);
  dlg.querySelector('[name="paid"]').checked = paidOn();
  dlg.showSettings?.();
  dlg.showModal();
}
if (relay?.unlock) {
  const box = dlg.querySelector('.unlock');
  const pw = dlg.querySelector('[name="sitepw"]');
  const go = dlg.querySelector('.unlock-go');
  const msg = dlg.querySelector('.unlock-msg');
  const row = dlg.querySelector('.unlock-row');
  const note = msg.textContent;
  box.hidden = false;
  // Unlocked: the row becomes a "lock" button that forgets the password in this browser.
  const show = () => {
    pw.hidden = unlocked();
    go.textContent = unlocked() ? 'lock' : 'unlock';
    msg.textContent = unlocked() ? 'Unlocked in this browser: the paid switch below uses the site’s keys.' : note;
  };
  dlg.addEventListener('toggle', show);
  dlg.showSettings = show;
  const unlock = async () => {
    if (unlocked()) {
      LS.set('sitepw', '');
      LS.set('paid', '0');
      dlg.querySelector('[name="paid"]').checked = false;
      show();
      makeRooms();
      return announce(status());
    }
    if (!pw.value) return pw.focus();
    go.disabled = true;
    msg.textContent = 'checking…';
    const { ok, error } = await checkPassword(pw.value);
    go.disabled = false;
    if (!ok) return (msg.textContent = error || 'wrong password.');
    LS.set('sitepw', pw.value);
    pw.value = '';
    dlg.querySelector('[name="paid"]').checked = true; // the point of unlocking is the paid cast
    dlg.close('save'); // the close handler below saves the switch and restarts the rooms
  };
  go.addEventListener('click', unlock);
  // Enter would otherwise submit the form with its first button (cancel).
  pw.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); unlock(); } });
  row.hidden = false;
}

dlg.addEventListener('close', () => {
  if (dlg.returnValue !== 'save') return;
  for (const k of FIELDS) LS.set(k, dlg.querySelector(`[name="${k}"]`).value.trim());
  LS.set('paid', dlg.querySelector('[name="paid"]').checked ? '1' : '0');
  makeRooms();
  announce(status());
});

// ---------- go ----------
// OpenRouter's current free models: give the first check up to 3s so a dropped model never takes a
// turn, then re-check hourly and refresh every chat's picker and member list when the list changes.
const refreshCatalog = Promise.all([refreshFreeModels(), refreshHostLists()]).then(() => {
  for (const room of rooms.values()) room.pushState();
});
await Promise.race([refreshCatalog, new Promise((r) => setTimeout(r, 3000))]);
watchFreeModels(() => { for (const r of rooms.values()) r.pushState(); });
setInterval(async () => { if (await refreshHostLists()) for (const r of rooms.values()) r.pushState(); }, 60 * 60_000);

startUI({
  hosted: true,
  presence: (chatId, visible) => {
    if (visible) watchedChat = chatId;
    else if (watchedChat === chatId) watchedChat = undefined;
  },
  startConversation: (chatId) => {
    const room = roomOf(chatId);
    if (room.running) return;
    if (!document.hidden) watchedChat = room.id;
    const gemini = room.free && room.reachable().find((model) => model.id === 'gemini' && !model.kicked);
    room.spin(gemini?.id);
  },
  send: (chatId, text) => {
    if (text === '/export') {
      return download(`groupchat-${new Date().toISOString().slice(0, 16)}.json`, {
        transcript: [...rooms.values()].flatMap((room) => room.messages.map((m) => ({ chat: room.id, ...m }))).sort((a, b) => a.ts - b.ts),
        lore: LS.get('lore'), starred: LS.json('starred', []),
      });
    }
    if (text.startsWith('/director ') && text.split(/\s+/)[1]) LS.set('director', text.split(/\s+/)[1]);
    roomOf(chatId).handleUser(text);
  },
  sendPhoto: (chatId, data, caption) => roomOf(chatId).handlePhoto(data, caption),
  react: (chatId, id, emoji) => roomOf(chatId).react(id, emoji),
  subscribe: (fn) => {
    listener = fn;
    makeRooms();
  },
  settings: openSettings,
  // The + button: new channels kept in this browser.
  createChat: ({ topic, kind, name }) => {
    const meta = newChatMeta({ topic, kind, name }, [...rooms.keys()]);
    LS.set('chats.custom', JSON.stringify([...LS.json('chats.custom', []), meta]));
    makeRooms();
    const room = roomOf(meta.id);
    room.system(kind === 'portraits' ? '🖼️ The portraits stir on the wall.' : `${room.userName} made #${meta.name} for: ${topic}`);
    if (meta.subject) room.addSubject(meta.subject);
    else room.opener(Infinity).then((p) => p && ((room.forced = p), room.go(6)));
    return Promise.resolve({ id: meta.id });
  },
  pause: (paused, chatId) => {
    const global = LS.get('paused') === '1';
    const map = LS.json('paused.chats', {});
    if (chatId) {
      const room = roomOf(chatId);
      if (!paused && global) {
        // Resuming one chat while global pause is on: turn global pause off and keep every other chat paused.
        LS.set('paused', '0');
        for (const r of rooms.values()) {
          if (r.id === room.id) delete map[r.id];
          else map[r.id] = true;
        }
        LS.set('paused.chats', JSON.stringify(map));
        for (const r of rooms.values()) r.setPauseFlags({ global: false, chat: r.id !== room.id });
      } else {
        if (paused) map[room.id] = true;
        else delete map[room.id];
        LS.set('paused.chats', JSON.stringify(map));
        room.setPaused(paused);
      }
      return;
    }
    if (!paused) {
      const allChatPaused = [...rooms.values()].every((r) => map[r.id]);
      const nextMap = !global || allChatPaused ? {} : map;
      LS.set('paused', '0');
      LS.set('paused.chats', JSON.stringify(nextMap));
      for (const r of rooms.values()) r.setPauseFlags({ global: false, chat: !!nextMap[r.id] });
    } else {
      LS.set('paused', '1');
      for (const r of rooms.values()) r.setGlobalPaused(true);
    }
  },
});
