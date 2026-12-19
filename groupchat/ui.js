// Shared chat UI with skins. Works with any transport:
//   { send(chat, text), react(chat, id, emoji), subscribe(onEvent), presence?(chat, visible), settings?() }
// Several chats (channels, DMs) live side by side; events carry a `chat` id (default "general").
// Themes re-render the same messages differently: discord · slack · imessage · msn · courtroom · comic · manga.

const $ = (s) => document.querySelector(s);
const log = $('#log');
const USER_COLOR = '#f47fff';
const PALETTE = [
  ['⬆️', 'upvote: good / smart'],
  ['😂', 'funny: saves it to the corpus'],
  ['❗', 'whoa: the room will pick it up'],
  ['❓', 'explain / dig into this'],
];
const THEMES = ['discord', 'slack', 'imessage', 'msn', 'courtroom', 'comic', 'manga'];
// Skins drawn as comic panels (speech bubbles, captions): one renderer, two looks.
const PANELS_THEMES = ['comic', 'manga'];
const panels = () => PANELS_THEMES.includes(theme);
const HOUR = 3600_000;

let theme = load('theme') || 'discord';
let transport;
// chat id → { meta, state, msgs, typing: Set, unread, unreadFrom }
const chats = new Map();
let order = [];
let current = load('chat') || 'general';
let showMembers = load('members') !== '0';
let catalogOpen = load('catalog-open') === '1';
let catalogGroup = 'all';
let catalogQuery = '';

function load(k) {
  try { return localStorage.getItem(`gc.${k}`); } catch { return null; }
}
function store(k, v) {
  try { localStorage.setItem(`gc.${k}`, v); } catch { /* ignore */ }
}
// ---------- adjustable panels ----------
// Drag the edge of the chat list or member list to resize it (remembered per skin);
// double-click the edge or press its arrow to collapse it. The 📌 subjects row folds up too.
const PANELS = {
  sidebar: { sel: '.sidebar', side: 'left', min: 160, max: 520 },
  members: { sel: '#memberlist', side: 'right', min: 90, max: 480 },
};
let sidebarCollapsed = load('collapse.sidebar') === '1';
let subjectsOpen = load('subjects') !== '0';
const isCollapsed = (name) => (name === 'sidebar' ? sidebarCollapsed : !showMembers);

function applyPanels() {
  for (const [name, p] of Object.entries(PANELS)) {
    const w = load(`w.${theme}.${name}`);
    document.querySelector(p.sel).style.width = w ? `${w}px` : '';
  }
  document.body.classList.toggle('collapse-sidebar', sidebarCollapsed);
  document.body.classList.toggle('subjects-collapsed', !subjectsOpen);
}

function toggleCollapse(name) {
  if (name === 'sidebar') {
    sidebarCollapsed = !sidebarCollapsed;
    store('collapse.sidebar', sidebarCollapsed ? '1' : '0');
    applyPanels();
  } else {
    showMembers = !showMembers;
    store('members', showMembers ? '1' : '0');
    renderState();
  }
}

// ---------- phone layout ----------
// Under NARROW (matches the @media block at the end of style.css) the chat list and the
// member list become slide-over drawers: ☰ opens the chats, the members icon the members,
// and the scrim, Escape or picking something closes them. Desktop panel state is untouched.
const NARROW = '(max-width: 820px)';
const narrow = matchMedia(NARROW);
let drawer = null; // 'nav' | 'members' | null
const membersVisible = () => (narrow.matches ? drawer === 'members' : showMembers) && C().meta.kind !== 'dm';

function setDrawer(d) {
  drawer = narrow.matches ? d : null;
  document.body.classList.toggle('nav-open', drawer === 'nav');
  document.body.classList.toggle('members-open', drawer === 'members');
  document.body.classList.toggle('hide-members', !membersVisible());
  $('#scrim').hidden = !drawer;
  $('#nav-toggle').setAttribute('aria-expanded', String(drawer === 'nav'));
}

function initDrawers() {
  $('#nav-toggle').addEventListener('click', () => setDrawer(drawer === 'nav' ? null : 'nav'));
  $('#scrim').addEventListener('click', () => setDrawer(null));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && drawer && !document.querySelector('dialog[open]')) setDrawer(null);
  });
  // The skin picker moves into the chat drawer on a phone, giving the header back to the chat's name.
  const placeSkin = () => (narrow.matches ? $('#settings').before($('#theme')) : $('#chat-select').after($('#theme')));
  placeSkin();
  narrow.addEventListener('change', () => {
    placeSkin();
    setDrawer(null);
  });
  // The settings and /help buttons live in the chat drawer; get it out of their way.
  for (const el of [$('#settings'), $('.help')]) el?.addEventListener('click', () => setDrawer(null));
  setDrawer(null);
}

function initPanels() {
  for (const [name, p] of Object.entries(PANELS)) {
    const el = document.querySelector(p.sel);
    const h = document.createElement('div');
    h.className = `resizer ${p.side}`;
    h.title = 'drag to resize · double-click to collapse';
    h.innerHTML = `<button class="collapse" title="collapse / expand">${p.side === 'left' ? '‹' : '›'}</button>`;
    if (p.side === 'left') el.after(h);
    else el.before(h);
    h.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('.collapse') || isCollapsed(name)) return;
      e.preventDefault();
      h.setPointerCapture(e.pointerId);
      const x0 = e.clientX;
      const w0 = el.getBoundingClientRect().width;
      document.body.classList.add('resizing');
      const move = (ev) => {
        const dx = p.side === 'left' ? ev.clientX - x0 : x0 - ev.clientX;
        el.style.width = `${Math.min(p.max, Math.max(p.min, w0 + dx))}px`;
      };
      const up = () => {
        h.removeEventListener('pointermove', move);
        h.removeEventListener('pointerup', up);
        document.body.classList.remove('resizing');
        store(`w.${theme}.${name}`, Math.round(el.getBoundingClientRect().width));
      };
      h.addEventListener('pointermove', move);
      h.addEventListener('pointerup', up);
    });
    h.addEventListener('dblclick', (e) => {
      if (!e.target.closest('.collapse') && !isCollapsed(name)) toggleCollapse(name);
    });
    // A collapsed edge reopens on a single click anywhere on it.
    h.addEventListener('click', (e) => {
      if (!e.target.closest('.collapse') && isCollapsed(name)) toggleCollapse(name);
    });
    h.querySelector('.collapse').addEventListener('click', () => toggleCollapse(name));
  }
  document.querySelector('.subj-label').addEventListener('click', () => {
    subjectsOpen = !subjectsOpen;
    store('subjects', subjectsOpen ? '1' : '0');
    applyPanels();
  });
  applyPanels();
}

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function chatOf(id) {
  if (!chats.has(id)) {
    chats.set(id, { meta: { id, name: id, kind: 'channel' }, state: { members: [], userName: 'you' }, msgs: [], typing: new Set(), unread: 0, unreadFrom: null });
    if (!order.includes(id)) order.push(id);
  }
  return chats.get(id);
}
const C = () => chatOf(chats.has(current) ? current : order[0] || 'general');
const S = () => C().state;
const msgs = () => C().msgs;

const member = (id, c = C()) => c.state.members.find((m) => m.id === id);
const colorOf = (from, c) => (from === 'user' ? USER_COLOR : member(from, c)?.color || '#aaa');
const initial = (name) => (name || '?').trim()[0].toUpperCase();

// ---------- custom profile pictures ----------
// Kept in this browser (gc.avatars): "m:<member id>" ("m:user" is you) and "c:<character>" for a
// theme-party costume, so a character's picture follows the costume to whoever wears it.
let avatars = (() => {
  try { return JSON.parse(load('avatars') || '{}') || {}; } catch { return {}; }
})();
function saveAvatars() {
  try {
    localStorage.setItem('gc.avatars', JSON.stringify(avatars));
    return true;
  } catch {
    alert('This browser is out of room for pictures. Remove a few uploaded ones, or use image links instead.');
    return false;
  }
}
const charKey = (ch) => `c:${String(ch || '').trim().toLowerCase()}`;
const imgFace = (src) => ({ cls: ' has-img', html: `<img src="${esc(src)}" alt="" referrerpolicy="no-referrer">` });
const costumePic = (costume) => (costume?.character ? avatars[charKey(costume.character)] : null);

// Avatar contents: a custom picture, else the member's image if config gives one, else their initial.
function face(from, name, show = true, c) {
  const m = from === 'user' ? null : member(from, c);
  if (!show) return { cls: '', html: '' };
  const src = avatars[`m:${from}`] || m?.avatar;
  return src ? imgFace(src) : { cls: '', html: esc(initial(name)) };
}
// A costume's face: its picture if one was set or fetched, else its emoji.
const costumeFace = (costume, name) =>
  costumePic(costume) ? imgFace(costumePic(costume)) : { cls: '', html: esc(costume.emoji || initial(name)) };
// A message's avatar: the costume at a theme party, else the member's own face.
function msgFace(m, show = true) {
  if (!m.costume) return face(m.from, m.name, show);
  return show ? costumeFace(m.costume, m.name) : { cls: '', html: '' };
}
// You, as you currently appear (your costume at a party).
const hostFace = (st) => (st.party?.host ? costumeFace(st.party.host, st.userName) : face('user', st.userName || 'you'));
// "+ add model" picker sections: OpenRouter's free models, open models on the hosts with credits
// (Baseten, Nebius, Hugging Face), then the paid catalog (OpenRouter, or a direct key).
const PICK_GROUPS = [['free', 'Free'], ['credits', 'On your credits (Meta, Baseten, Nebius, Hugging Face)'], ['paid', 'Paid']];
const shortModel = (model) => String(model || '').replace(/^open:/, '').split('/').pop().replace(/:free$/, '');
// Tiny "really Claude · sonnet-5.5" next to a costumed name, so you always know who it was.
const realTag = (m) =>
  !(m.costume && m.real) ? ''
  : m.model ? `<span class="realname" title="${esc(m.real)} (${esc(m.model)})">${esc(m.real)} · ${esc(shortModel(m.model))}</span>`
  : `<span class="realname" title="${esc(m.real)} (host)">${esc(m.real)}</span>`;
// A member as they currently appear: their character at a theme party.
const shownName = (m) => m?.costume?.character || m?.name || '';
const dot = (m, cls = 'dot') => {
  const f = m.costume ? costumeFace(m.costume, m.name) : face(m.id, m.name, true);
  return `<span class="${cls}${f.cls}" style="background:${m.color}">${f.html}</span>`;
};

// ---------- time ----------
const time = (ts) => new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const sameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();
function dayWord(ts) {
  const now = Date.now();
  if (sameDay(ts, now)) return 'Today';
  if (sameDay(ts, now - 24 * HOUR)) return 'Yesterday';
  return null;
}
const longDate = (ts) => new Date(ts).toLocaleDateString([], { year: 'numeric', month: 'long', day: 'numeric' });
const dcStamp = (ts) => (dayWord(ts) ? `${dayWord(ts)} at ${time(ts)}` : `${new Date(ts).toLocaleDateString()} ${time(ts)}`);
const imStamp = (ts) => `<b>${dayWord(ts) || new Date(ts).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })}</b> ${time(ts)}`;
const slackDay = (ts) => {
  const d = new Date(ts);
  const n = d.getDate();
  const th = n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th';
  return dayWord(ts) || `${d.toLocaleDateString([], { weekday: 'long', month: 'long' })} ${n}${th}`;
};
function listTime(ts) {
  if (sameDay(ts, Date.now())) return time(ts);
  if (sameDay(ts, Date.now() - 24 * HOUR)) return 'Yesterday';
  return new Date(ts).toLocaleDateString([], { month: 'numeric', day: 'numeric', year: '2-digit' });
}

const slug = (s) => (s || 'you').toLowerCase().replace(/[^a-z0-9]+/g, '-');
// The main channel keeps its joke name; other chats use their own.
const channelName = (c = C()) => (c.meta.id === 'general' ? `definitely-not-discussing-${slug(c.state.userName)}` : c.meta.name);
const imTitle = (c = C()) =>
  c.meta.kind === 'dm' ? c.meta.name : c.meta.id === 'general' ? `definitely not discussing ${c.state.userName || 'you'}` : c.meta.name;

function format(text) {
  return esc(text)
    .replace(/(https?:\/\/[^\s<)]+)/g, '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/(^|\s)\*([^*\n]+)\*/g, '$1<i>$2</i>')
    .replace(/(^|\s)(@[\w.-]+)/g, '$1<span class="mention">$2</span>');
}

// MSN turned typed emoticons into little pictures; so do we, in that skin.
const MSN_EMOTICONS = {
  ':)': '🙂', ':-)': '🙂', ':D': '😃', ':-D': '😃', ';)': '😉', ';-)': '😉', ':(': '🙁', ':-(': '🙁', ':P': '😛', ':p': '😛',
  ':O': '😮', ':o': '😮', ':$': '😳', ':@': '😠', ':&#39;(': '😢', '(H)': '😎', '(h)': '😎', '(L)': '❤️', '(l)': '❤️', '(U)': '💔',
  '(Y)': '👍', '(y)': '👍', '(N)': '👎', '(n)': '👎', '&lt;3': '❤️', '(K)': '💋', '(F)': '🌹', '(*)': '⭐', '(8)': '🎵', '(C)': '☕', '(B)': '🍺',
};
const reEsc = (k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const MSN_RE = new RegExp(`(^|\\s)(${Object.keys(MSN_EMOTICONS).map(reEsc).join('|')})(?=\\s|$|[.,!?])`, 'g');
const msnify = (html) => html.replace(MSN_RE, (_, pre, k) => `${pre}<span class="msn-emo" title="${k}">${MSN_EMOTICONS[k]}</span>`);
// Everyone on MSN had A Font. Each member gets one, picked from their id.
const MSN_FONTS = ['"Comic Sans MS", cursive', 'Tahoma, sans-serif', '"Trebuchet MS", sans-serif', 'Verdana, sans-serif', 'Georgia, serif', 'Arial, sans-serif', '"Lucida Console", monospace'];
const msnFont = (id) => (id === 'user' ? MSN_FONTS[1] : MSN_FONTS[[...String(id)].reduce((a, ch) => a + ch.charCodeAt(0), 0) % MSN_FONTS.length]);
const msnMail = (m) => `${m.id}@${['hotmail.com', 'msn.com', 'hotmail.co.uk', 'live.com'][m.id.length % 4]}`;

// ---------- icons ----------
const ICON = {
  hash: '<svg viewBox="0 0 24 24" class="ico"><path d="M9 3 7 21M17 3l-2 18M4 8.5h17M3 15.5h17"/></svg>',
  lockHash: '<svg viewBox="0 0 24 24" class="ico"><path d="M8 3 6.5 17M14.5 3 13 17M3.5 7.5h12M3 13h11"/><rect x="15" y="14" width="7" height="6" rx="1"/><path d="M16.5 14v-1.5a2 2 0 0 1 4 0V14"/></svg>',
  at: '<svg viewBox="0 0 24 24" class="ico"><circle cx="12" cy="12" r="4"/><path d="M16 12v1.5a2.5 2.5 0 0 0 5 0V12a9 9 0 1 0-3.5 7.1"/></svg>',
  buddy: '<svg viewBox="0 0 24 24" class="ico buddy"><circle cx="12" cy="7" r="4"/><path d="M4 21c0-5 3.6-8 8-8s8 3 8 8z"/></svg>',
  crown: '<svg viewBox="0 0 24 24" class="crown"><path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z"/></svg>',
};

// ---------- per-theme wording ----------
function systemText(text) {
  if (theme === 'imessage') return text.replace(/the group/g, 'the conversation');
  if (theme === 'slack') return text.replace(/the group/g, C().meta.kind === 'dm' ? 'the conversation' : `#${channelName()}`);
  if (theme === 'msn') {
    const rules = [
      [/^(.+) removed (.+) from the group\.$/, (_, a, b) => `${b} has been removed from the conversation by ${a}.`],
      [/^(.+) left the group\.$/, (_, a) => `${a} has left the conversation.`],
      [/^(.+?) (re)?joined the group\.$/, (_, a) => `${a} has joined the conversation.`],
      [/^(.+) went offline\.$/, (_, a) => `${a} appears to be offline.`],
      [/^(.+) added (.+?) (back|to the group)\.$/, (_, a, b) => `${b} has been added to the conversation.`],
    ];
    for (const [re, fn] of rules) if (re.test(text)) return text.replace(re, fn);
    return text.replace(/the group/g, 'the conversation');
  }
  if (theme === 'manga') {
    const rules = [
      [/^(.+) removed (.+) from the group\.$/, (_, a, b) => `${a} has erased ${b}. Exactly as planned.`],
      [/^(.+) left the group\.$/, (_, a) => `${a} walked away without a word.`],
      [/^(.+) rejoined the group\.$/, (_, a) => `…${a} came back. Of course they did.`],
      [/^(.+) joined the group\.$/, (_, a) => `${a} has entered the room.`],
      [/^(.+) went offline\.$/, (_, a) => `${a} vanished. Nobody saw where.`],
      [/^(.+) added (.+?) (back|to the group)\.$/, (_, a, b) => `${b} has been drawn in.`],
      [/^(.+) changed the topic to “(.+)”$/, (_, a, t) => `Chapter: “${t}”`],
      [/^(.+) is now known as (.+)$/, (_, a, b) => `${a}'s true name: ${b}.`],
    ];
    for (const [re, fn] of rules) if (re.test(text)) return text.replace(re, fn);
    return text;
  }
  if (theme === 'comic') {
    const rules = [
      [/^(.+) removed (.+) from the group\.$/, (_, a, b) => `KA-POW! ${a} sends ${b} flying out of the panel!`],
      [/^(.+) left the group\.$/, (_, a) => `And with that, ${a} was gone…`],
      [/^(.+) rejoined the group\.$/, (_, a) => `But wait! ${a} is BACK!`],
      [/^(.+) joined the group\.$/, (_, a) => `Suddenly, ${a} bursts in!`],
      [/^(.+) went offline\.$/, (_, a) => `Meanwhile, ${a} slips away into the night…`],
      [/^(.+) added (.+?) (back|to the group)\.$/, (_, a, b) => `${b} joins the team!`],
      [/^(.+) changed the topic to “(.+)”$/, (_, a, t) => `Our story continues: “${t}”`],
      [/^(.+) is now known as (.+)$/, (_, a, b) => `${a}'s secret identity is revealed: ${b}!`],
    ];
    for (const [re, fn] of rules) if (re.test(text)) return text.replace(re, fn);
    return text;
  }
  if (theme !== 'courtroom') return text;
  const rules = [
    [/^(.+) removed (.+) from the group\.$/, (_, a, b) => `${b} was removed from the courtroom at the request of ${a}.`],
    [/^(.+) left the group\.$/, (_, a) => `Whereupon, ${a} exited the courtroom.`],
    [/^(.+) rejoined the group\.$/, (_, a) => `${a} re-entered the courtroom, uninvited.`],
    [/^(.+) joined the group\.$/, (_, a) => `${a} re-entered the courtroom. All rise.`],
    [/^(.+) went offline\.$/, (_, a) => `${a} stepped out. The proceedings continued off the record.`],
    [/^(.+) added (.+) back\.$/, (_, a, b) => `${b} was readmitted by order of the court.`],
    [/^(.+) added (.+) to the group\.$/, (_, a, b) => `${b} was sworn in.`],
    [/^(.+) changed the topic to “(.+)”$/, (_, a, t) => `The matter before the court was amended to “${t}.”`],
    [/^(.+) is now known as (.+)$/, (_, a, b) => `Let the record reflect that ${a} shall henceforth be known as ${b}.`],
    [/^(.+) tried to remove (.+)\. .+$/, (_, a, b) => `${a} moved to remove ${b}. Overruled.`],
  ];
  for (const [re, fn] of rules) if (re.test(text)) return text.replace(re, fn);
  return text;
}

const COURT_REACTION = { '😂': 'Laughter.', '⬆️': 'So noted.', '❗': 'Commotion in the gallery.', '❓': 'Clarification requested.' };

function reactionsHTML(m) {
  const entries = Object.entries(m.reactions || {}).filter(([, who]) => who.length);
  if (!entries.length) return '';
  if (theme === 'courtroom') {
    return entries
      .map(([e, who]) => `<div class="ct-paren">(${e === '😂' && who.length > 1 ? 'Sustained laughter.' : COURT_REACTION[e] || `${e} from the gallery.`})</div>`)
      .join('');
  }
  return `<div class="reactions">${entries
    .map(([e, who]) => {
      const mine = who.includes(S().userName) ? ' mine' : '';
      return `<button class="pill${mine}" data-emoji="${esc(e)}" title="${esc(who.join(', '))}">${esc(e)}${who.length > 1 ? ` <span>${who.length}</span>` : theme === 'discord' || theme === 'slack' ? ' <span>1</span>' : ''}</button>`;
    })
    .join('')}</div>`;
}

const toolbar = () =>
  `<div class="toolbar">${PALETTE.map(([e, t]) => `<button data-emoji="${e}" title="${t}">${e}</button>`).join('')}</div>`;

function contentHTML(m) {
  if (m.kind === 'photo') {
    const label = m.feed ? `<div class="moment-tag">📷 Moments · ${esc(m.caption || '')}</div>` : '';
    const img = `<img src="${esc(m.src)}" alt="${esc(m.caption || 'photo')}" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'nogif',textContent:'[photo this browser can’t show]'}))">`;
    if (theme === 'courtroom') return `<span class="ct-exhibit">(Exhibit ${m.id}, a photograph, was entered into the record.)</span><div class="gif photo">${img}</div>`;
    return `${label}<div class="gif photo">${img}</div>${m.text ? `<div class="text">${format(m.text)}</div>` : ''}`;
  }
  if (m.kind === 'gif') {
    const img = m.url
      ? `<img src="${esc(m.url)}" alt="${esc(m.query)}" title="${esc(m.query)}">`
      : `<span class="nogif">[gif: ${esc(m.query)}]</span>`;
    return theme === 'courtroom'
      ? `<span class="ct-exhibit">(Exhibit ${m.id}, an animated image described as “${esc(m.query)},” was entered into the record.)</span>${m.url ? img : ''}`
      : `<div class="gif">${img}</div>`;
  }
  if (theme === 'msn') return `<div class="text">${msnify(format(m.text))}</div>${unfurlSlots(m.text)}`;
  return `<div class="text">${format(m.text)}</div>${unfurlSlots(m.text)}`;
}

// ---------- link previews ----------
// Each link in a message (up to 2) gets an empty slot; a MutationObserver on the log fills it in
// from transport.unfurl (the local server) or, in the hosted build, what the browser can do alone.
const URL_RE = /https?:\/\/[^\s<)]+/g;
const cards = new Map(); // url → Promise<card>

function unfurlSlots(text = '') {
  const urls = [...new Set(String(text).match(URL_RE) || [])].map((u) => u.replace(/[.,!?;:'"]+$/, '')).slice(0, 2);
  return urls.map((u) => `<div class="unfurl" data-url="${esc(u)}"></div>`).join('');
}

function ytId(u) {
  try {
    const url = new URL(u);
    const host = url.hostname.replace(/^(www|m|music)\./, '');
    if (host === 'youtu.be') return url.pathname.slice(1, 12) || null;
    if (host === 'youtube.com') return url.pathname === '/watch' ? url.searchParams.get('v') : url.pathname.match(/^\/(shorts|embed|live)\/([\w-]{11})/)?.[2] || null;
  } catch {}
  return null;
}

async function browserUnfurl(u) {
  const id = ytId(u);
  if (id) return { type: 'video', id, title: '', site: 'YouTube' };
  const hn = u.match(/^https:\/\/news\.ycombinator\.com\/item\?id=(\d+)/)?.[1];
  if (hn) {
    const j = await (await fetch(`https://hacker-news.firebaseio.com/v0/item/${hn}.json`)).json();
    return { type: 'hn', title: j?.title || '', points: j?.score, comments: j?.descendants, by: j?.by, link: j?.url || '', site: j?.url ? new URL(j.url).hostname.replace(/^www\./, '') : 'news.ycombinator.com' };
  }
  return { type: 'none' };
}

// Links that are the media itself: shown inline, no server needed.
function mediaCard(u) {
  let url;
  try {
    url = new URL(u);
  } catch {
    return null;
  }
  const p = url.pathname.toLowerCase();
  if (/\.(jpe?g|png|gif|webp|avif)$/.test(p)) return { type: 'image', site: url.hostname.replace(/^www\./, '') };
  if (/\.(mp4|webm|mov|m4v|ogv)$/.test(p)) return { type: 'media', site: url.hostname.replace(/^www\./, '') };
  const vimeo = url.hostname.replace(/^(www|player)\./, '') === 'vimeo.com' && p.match(/(?:^|\/video)\/(\d+)/)?.[1];
  if (vimeo) return { type: 'vimeo', id: vimeo, site: 'Vimeo' };
  return null;
}

const openLink = (href) => `<a class="card-open" href="${href}" target="_blank" rel="noopener noreferrer" title="open in a new tab">↗ open in new tab</a>`;

function getCard(u) {
  const media = mediaCard(u);
  if (media) return Promise.resolve(media);
  if (!cards.has(u)) cards.set(u, (transport?.unfurl ? transport.unfurl(u) : browserUnfurl(u)).catch(() => ({ type: 'none' })));
  return cards.get(u);
}

function cardHTML(c, u) {
  const href = esc(u);
  if (theme === 'courtroom') {
    const what = c.type === 'video' ? 'a video recording' : c.type === 'hn' ? 'a Hacker News thread' : 'a document';
    return `<span class="ct-exhibit">(${what}${c.title ? `, “${esc(c.title)},”` : ''} from ${esc(c.site || 'the internet')}, was entered into the record.)</span>`;
  }
  if (c.type === 'video') {
    return `<div class="card video"><div class="card-site">${esc(c.site || 'YouTube')}</div>${c.title ? `<a class="card-title" href="${href}" target="_blank" rel="noopener noreferrer">${esc(c.title)}</a>` : ''}
      <button class="yt" data-yt="${esc(c.id)}" title="play here"><img src="https://i.ytimg.com/vi/${esc(c.id)}/hqdefault.jpg" alt="" loading="lazy" referrerpolicy="no-referrer"><span class="yt-play">▶</span></button>${openLink(href)}</div>`;
  }
  if (c.type === 'vimeo') {
    return `<div class="card video"><div class="card-site">Vimeo</div>
      <button class="yt" data-vimeo="${esc(c.id)}" title="play here"><span class="yt-play vimeo-play">▶</span></button>${openLink(href)}</div>`;
  }
  if (c.type === 'image') {
    return `<div class="card media"><a href="${href}" target="_blank" rel="noopener noreferrer"><img class="card-full" src="${href}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.closest('.card').remove()"></a>${openLink(href)}</div>`;
  }
  if (c.type === 'media') {
    return `<div class="card media"><video class="card-full" src="${href}" controls preload="metadata" playsinline></video>${openLink(href)}</div>`;
  }
  if (c.type === 'hn') {
    const meta = [c.points != null && `▲ ${c.points} points`, c.comments != null && `${c.comments} comments`, c.by && `by ${esc(c.by)}`].filter(Boolean).join(' · ');
    return `<div class="card hn"><div class="card-site"><span class="hn-y">Y</span> Hacker News${c.link ? ` · ${esc(c.site)}` : ''}</div>
      <a class="card-title" href="${href}" target="_blank" rel="noopener noreferrer">${esc(c.title || 'Hacker News')}</a>
      ${meta ? `<div class="card-desc">${meta}${c.link ? ` · <a href="${esc(c.link)}" target="_blank" rel="noopener noreferrer">article</a>` : ''}</div>` : ''}
      ${c.description ? `<div class="card-desc">${esc(c.description)}</div>` : ''}</div>`;
  }
  return `<div class="card page${c.image ? ' has-img' : ''}"><div class="card-body"><div class="card-site">${esc(c.site || '')}</div>
      <a class="card-title" href="${href}" target="_blank" rel="noopener noreferrer">${esc(c.title || u)}</a>
      ${c.description ? `<div class="card-desc">${esc(c.description)}</div>` : ''}</div>
      ${c.image ? `<img class="card-img" src="${esc(c.image)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}</div>`;
}

function hydrateUnfurls(root) {
  for (const slot of root.querySelectorAll?.('.unfurl:not([data-state])') || []) {
    slot.dataset.state = 'loading';
    const u = slot.dataset.url;
    getCard(u).then((c) => {
      if (!c || c.type === 'none' || (!c.title && c.type !== 'video')) return slot.remove();
      const nearBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 160;
      slot.innerHTML = cardHTML(c, u);
      slot.dataset.state = 'done';
      if (nearBottom) log.scrollTop = log.scrollHeight;
    });
  }
}

// ---------- rendering one message ----------
// prev/next: neighbours, for grouping runs, tails and timestamps.
function renderOne(m, prev, next) {
  const el = document.createElement('div');
  el.dataset.id = m.id;

  if (m.kind === 'system') {
    el.className = { courtroom: 'ct-paren', imessage: 'im-system', slack: 'sl-system', msn: 'msn-system', comic: 'cm-caption', manga: 'cm-caption' }[theme] || 'system';
    if (theme === 'slack') el.innerHTML = `<span class="sl-sys-icon">↪</span><span class="sl-sys-text">${esc(systemText(m.text))}</span><span class="time">${esc(time(m.ts))}</span>`;
    else if (theme === 'msn') el.innerHTML = `<span class="msn-sys-icon">ⓘ</span> ${esc(systemText(m.text))}`;
    else if (theme === 'courtroom') el.textContent = `(${systemText(m.text).replace(/\.?$/, '.')})`;
    else if (theme === 'discord') el.innerHTML = `<span class="sys-arrow">→</span><span class="sys-text">${esc(systemText(m.text))}</span><span class="time">${esc(dcStamp(m.ts))}</span>`;
    else el.textContent = systemText(m.text);
    return el;
  }

  const gap = (a, b) => !a || !b || a.kind === 'system' || b.kind === 'system' || a.from !== b.from || a.name !== b.name || b.ts - a.ts > 7 * 60_000;
  const first = gap(prev, m);
  const last = gap(m, next);
  const color = colorOf(m.from);

  if (theme === 'imessage') {
    const me = m.from === 'user';
    const group = C().state.members.length > 1;
    el.className = `msg im-row ${me ? 'me' : 'them'}${first ? ' first' : ''}${last ? ' last' : ''}`;
    const f = msgFace(m, last);
    el.innerHTML = `
      ${!me && first && group ? `<div class="im-name">${esc(m.name)}${realTag(m)}</div>` : ''}
      <div class="im-line">
        ${!me ? `<div class="im-avatar${f.cls}" style="${last ? `background:${color}` : ''}">${f.html}</div>` : ''}
        <div class="im-bubble ${m.kind === 'gif' ? 'is-gif' : ''}">${contentHTML(m)}${reactionsHTML(m)}</div>
        ${toolbar()}
      </div>`;
    return el;
  }

  if (theme === 'slack') {
    el.className = `msg sl${first ? ' first' : ''}`;
    const f = msgFace(m);
    el.innerHTML = `
      ${toolbar()}
      ${first ? `<div class="sl-avatar${f.cls}" style="background:${color}">${f.html}</div>` : `<div class="hover-time">${esc(time(m.ts).replace(/\s?[AP]M$/i, ''))}</div>`}
      <div class="body">
        ${first ? `<div class="meta"><span class="sl-name">${esc(m.name)}</span>${m.from === 'user' ? '' : '<span class="sl-app">APP</span>'}${realTag(m)}<span class="time">${esc(time(m.ts))}</span></div>` : ''}
        ${contentHTML(m)}
        ${reactionsHTML(m)}
      </div>`;
    return el;
  }

  if (theme === 'msn') {
    el.className = `msg msn${first ? ' first' : ''}`;
    const ink = `color-mix(in srgb, ${color} 55%, #000)`;
    el.innerHTML = `
      ${toolbar()}
      ${first ? `<div class="msn-says">${esc(m.from === 'user' && !m.costume ? S().userName : m.name)}${realTag(m)} says:</div>` : ''}
      <div class="msn-body" style="color:${ink};font-family:${msnFont(m.from)}">${contentHTML(m)}${reactionsHTML(m)}</div>`;
    return el;
  }

  if (panels()) {
    const me = m.from === 'user';
    const t = m.kind === 'text' || !m.kind ? String(m.text || '').trim() : '';
    // SHOUTING gets a jagged burst; a line that is all *italics* is a thought cloud.
    const shout = /[A-Z]{3}/.test(t) && t === t.toUpperCase() || /!!+\s*$/.test(t);
    const thought = /^\*[^*]+\*$/.test(t);
    el.className = `msg cm ${me ? 'me' : 'them'}${first ? ' first' : ''}${shout ? ' shout' : ''}${thought ? ' thought' : ''}`;
    const f = msgFace(m, first);
    el.innerHTML = `
      ${toolbar()}
      <div class="cm-face${f.cls}${first ? '' : ' blank'}" style="${first ? `background:${color}` : ''}">${f.html}</div>
      <div class="cm-col">
        ${first ? `<div class="cm-name" style="--who:${color}">${esc(m.name)}${realTag(m)}</div>` : ''}
        <div class="cm-bubble${m.kind === 'gif' || m.kind === 'photo' ? ' is-pic' : ''}">${contentHTML(m)}</div>
        ${reactionsHTML(m)}
      </div>`;
    return el;
  }

  if (theme === 'courtroom') {
    el.className = 'msg ct-line';
    el.innerHTML = `<span class="ct-speaker">${esc(m.from === 'user' ? 'THE COURT' : m.costume && m.real ? `${m.name.toUpperCase()} (${m.real.toUpperCase()})` : m.name.toUpperCase())}:</span> ${contentHTML(m)}${toolbar()}${reactionsHTML(m)}`;
    return el;
  }

  // discord
  el.className = `msg dc${first ? ' first' : ''}`;
  const f = msgFace(m);
  el.innerHTML = `
    ${toolbar()}
    ${first ? `<div class="avatar${f.cls}" style="background:${color}">${f.html}</div>` : `<div class="hover-time">${esc(time(m.ts))}</div>`}
    <div class="body">
      ${first ? `<div class="meta"><span class="name" style="color:${color}">${esc(m.name)}</span>${m.from === 'user' ? '<span class="tag">ADMIN</span>' : ''}${realTag(m)}<span class="time">${esc(dcStamp(m.ts))}</span></div>` : ''}
      ${contentHTML(m)}
      ${reactionsHTML(m)}
    </div>`;
  return el;
}

// Separators that go before a message: date lines (Discord), centered stamps (iMessage).
function separator(m, prev) {
  if (theme === 'discord' && (!prev || !sameDay(prev.ts, m.ts))) {
    const el = document.createElement('div');
    el.className = 'dc-date';
    el.innerHTML = `<span>${esc(longDate(m.ts))}</span>`;
    return el;
  }
  if (theme === 'slack' && (!prev || !sameDay(prev.ts, m.ts))) {
    const el = document.createElement('div');
    el.className = 'sl-date';
    el.innerHTML = `<span>${esc(slackDay(m.ts))} <svg viewBox="0 0 24 24"><path d="M7 10l5 5 5-5"/></svg></span>`;
    return el;
  }
  if (panels() && prev && (!sameDay(prev.ts, m.ts) || m.ts - prev.ts > HOUR)) {
    const el = document.createElement('div');
    el.className = 'cm-caption cm-later';
    el.textContent = !sameDay(prev.ts, m.ts)
      ? `${dayWord(m.ts) === 'Today' ? 'The next morning' : dayWord(m.ts) || longDate(m.ts)}…`
      : (theme === 'manga' ? ['Later.', 'Meanwhile.', 'That night.', 'Hours pass.'] : ['Later…', 'Meanwhile…', 'Some time later…', 'Hours pass…'])[m.id % 4];
    return el;
  }
  if (theme === 'imessage' && (!prev || m.ts - prev.ts > HOUR || !sameDay(prev.ts, m.ts))) {
    const el = document.createElement('div');
    el.className = 'im-stamp';
    el.innerHTML = imStamp(m.ts);
    return el;
  }
  return null;
}

function intro() {
  const c = C();
  const el = document.createElement('div');
  if (theme === 'courtroom') {
    const names = c.state.members.map((m) => m.name.toUpperCase()).join(', ');
    el.className = 'ct-header';
    el.innerHTML = `
      <div>IN THE MATTER OF</div>
      <div class="ct-case">${esc(channelName(c).replace(/-/g, ' ').toUpperCase())}</div>
      <div>TRANSCRIPT OF PROCEEDINGS${c.meta.secret ? ' (SEALED)' : ''}</div>
      <div class="ct-small">${new Date().toLocaleDateString([], { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}</div>
      <div class="ct-small">PRESENT: ${c.meta.secret ? '' : `THE COURT (${esc((c.state.userName || '').toUpperCase())}); `}${esc(names)}</div>
      <div class="ct-rule"></div>`;
    return el;
  }
  if (theme === 'imessage') {
    el.className = 'im-intro';
    el.innerHTML = `${c.meta.secret ? `🔒 ${esc(c.state.members.map((m) => m.name).join(', '))} don't know you can see this.` : ''}`;
    return el;
  }
  if (theme === 'msn') {
    el.className = 'msn-intro';
    el.innerHTML = `<span class="msn-sys-icon">ⓘ</span> Never give out your password or credit card number in an instant message conversation.${
      c.meta.secret ? `<br><span class="msn-sys-icon">ⓘ</span> ${esc(c.state.members.map((m) => m.name).join(', '))} can't see that you're here.` : ''}`;
    return el;
  }
  if (panels()) {
    el.className = 'cm-splash';
    const title = c.meta.kind === 'dm' ? c.meta.name : channelName(c).replace(/-/g, ' ');
    el.innerHTML = `<div class="cm-issue">${theme === 'manga' ? 'Chapter' : 'No.'} ${Math.ceil((Date.now() - new Date(new Date().getFullYear(), 0, 1)) / (24 * HOUR))} · ${esc(new Date().toLocaleDateString([], { month: 'short', year: 'numeric' }))}</div>
      <h1>${esc(title)}</h1>
      <div class="cm-splash-faces">${c.state.members.filter((m) => !m.kicked).map((m) => dot(m, 'cm-splash-face')).join('')}</div>
      <div class="cm-tagline">${theme === 'manga' ? (c.meta.secret ? 'They don’t know you can see this.' : `They are not discussing ${esc(c.state.userName || 'you')}. Probably.`) : c.meta.secret ? 'A secret they think you’ll never read!' : c.state.party ? `A ${esc(c.state.party.world)} crossover event!` : `In which several AIs are definitely not discussing ${esc(c.state.userName || 'you')}!`}</div>`;
    return el;
  }
  if (theme === 'slack') {
    el.className = 'sl-intro';
    const who = c.state.members.map((m) => `<span class="mention">@${esc(m.name)}</span>`).join(', ');
    el.innerHTML = c.meta.kind === 'dm'
      ? `<div class="sl-intro-faces">${c.state.members.map((m) => dot(m, 'sl-intro-face')).join('')}</div>
        <h1>${esc(c.meta.name)}</h1>
        <p>This conversation is just between ${who}${c.meta.secret ? '. They have no idea you can read it.' : ' and you.'}</p>`
      : `<h1>${c.meta.secret ? '🔒' : '#'} ${esc(channelName(c))}</h1>
        <p><span class="mention">@${esc(c.state.userName || 'you')}</span> created this channel today. This is the very beginning of the <b>#${esc(channelName(c))}</b> channel.${
          c.meta.secret ? " It's private, and nobody in it knows you can see it." : ''}</p>`;
    return el;
  }
  el.className = 'dc-intro';
  if (c.meta.kind === 'dm') {
    el.innerHTML = `<div class="dc-intro-faces">${c.state.members.map((m) => dot(m, 'dc-intro-face')).join('')}</div>
      <h1>${esc(c.meta.name)}</h1>
      <p>This is the beginning of the direct message history between <b>${esc(c.state.members.map((m) => m.name).join('</b> and <b>'))}</b>.${c.meta.secret ? ' They have no idea you can read it.' : ''}</p>`;
  } else {
    el.innerHTML = `<div class="dc-intro-icon">${c.meta.secret ? ICON.lockHash : ICON.hash}</div>
      <h1>Welcome to #${esc(channelName(c))}!</h1>
      <p>This is the start of the #${esc(channelName(c))} channel.${c.meta.secret ? ` It's private. Nobody in it knows you can see it.` : ''}</p>`;
  }
  return el;
}

function divider(c) {
  const el = document.createElement('div');
  el.className = 'unread';
  const n = c.msgs.filter((m) => m.id >= c.unreadFrom && m.from && m.from !== 'user').length;
  el.innerHTML = `<span>${n} new since you last looked</span>`;
  return el;
}

function renderAll() {
  const c = C();
  const atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 120;
  log.innerHTML = '';
  log.appendChild(intro());
  const list = c.msgs;
  list.forEach((m, i) => {
    const sep = separator(m, list[i - 1]);
    if (sep) log.appendChild(sep);
    if (m.id === c.unreadFrom) log.appendChild(divider(c));
    log.appendChild(renderOne(m, list[i - 1], list[i + 1]));
  });
  if (theme === 'imessage') {
    const lastMine = [...list].reverse().find((m) => m.kind !== 'system');
    if (lastMine?.from === 'user') log.insertAdjacentHTML('beforeend', '<div class="im-delivered">Delivered</div>');
  }
  if (atBottom) log.scrollTop = log.scrollHeight;
}

function append(m) {
  const list = msgs();
  const nearBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 120;
  const prev = list[list.length - 2];
  // The previous bubble may lose its tail / the run may continue: re-render it too.
  if (prev && theme === 'imessage') rerenderMsg(prev.id);
  log.querySelector('.im-delivered')?.remove();
  const sep = separator(m, prev);
  if (sep) log.appendChild(sep);
  log.appendChild(renderOne(m, prev, null));
  if (theme === 'imessage' && m.from === 'user') log.insertAdjacentHTML('beforeend', '<div class="im-delivered">Delivered</div>');
  if (nearBottom) log.scrollTop = log.scrollHeight;
}

function rerenderMsg(id) {
  const list = msgs();
  const i = list.findIndex((m) => m.id === id);
  const old = log.querySelector(`[data-id="${id}"]`);
  if (i < 0 || !old) return;
  old.replaceWith(renderOne(list[i], list[i - 1], list[i + 1]));
}

// ---------- chrome: chat list, header, members ----------
function preview(c) {
  const m = [...c.msgs].reverse().find((x) => x.kind !== 'system');
  if (!m) return { text: c.meta.secret ? 'they think you can’t see this' : 'No messages yet', ts: null };
  const who = m.from === 'user' ? 'You' : m.name;
  return { text: `${c.state.members.length > 1 || m.from === 'user' ? `${who}: ` : ''}${m.kind === 'gif' ? 'GIF' : m.kind === 'photo' ? '📷 Photo' : m.text}`, ts: m.ts };
}

function stackFaces(c) {
  return `<span class="stack n${Math.min(4, c.state.members.length)}">${c.state.members.slice(0, 4).map((m) => dot(m, 'sf')).join('')}</span>`;
}

function renderChatList() {
  const all = order.map((id) => chatOf(id));
  const channels = all.filter((c) => c.meta.kind !== 'dm');
  const dms = all.filter((c) => c.meta.kind === 'dm');
  const isCur = (c) => c.meta.id === C().meta.id;
  const pauseBtn = (c, label) => {
    if (!transport?.pause) return '';
    const p = !!c.state.paused;
    const action = p ? `Resume ${label}` : `Pause ${label}`;
    const tip = p
      ? (c.state.globalPaused ? `Resume only ${label} (other chats stay paused)` : `Resume ${label}`)
      : `Pause ${label}`;
    return p
      ? `<button type="button" class="ch-pause paused" data-pause-chat="${esc(c.meta.id)}" aria-label="${esc(action)}" title="${esc(tip)}"><span class="ico-state" aria-hidden="true">⏸</span><span class="ico-hover" aria-hidden="true">▶</span></button>`
      : `<button type="button" class="ch-pause" data-pause-chat="${esc(c.meta.id)}" aria-label="${esc(action)}" title="${esc(tip)}"><span aria-hidden="true">⏸</span></button>`;
  };
  let html;
  if (theme === 'imessage') {
    html = all
      .map((c) => {
        const p = preview(c);
        const label = imTitle(c);
        return `<div class="im-conv${isCur(c) ? ' active' : ''}${c.unread ? ' has-unread' : ''}${c.state.paused ? ' is-paused' : ''}" data-chat="${esc(c.meta.id)}">
          <i class="im-blue"></i>${stackFaces(c)}
          <div class="im-conv-body"><div class="im-conv-top"><b>${esc(label)}</b><span>${p.ts ? esc(listTime(p.ts)) : ''}</span></div>
          <div class="im-conv-preview">${esc(p.text)}</div></div>${pauseBtn(c, label)}</div>`;
      })
      .join('') + (transport?.createChat ? '<div class="im-conv add-chat" data-new>✎ New conversation</div>' : '');
  } else {
    const row = (c) => {
      const glyph = theme === 'msn' ? ICON.buddy : c.meta.kind === 'dm' ? stackFaces(c) : c.meta.secret ? ICON.lockHash : ICON.hash;
      const name = c.meta.kind === 'dm' ? c.meta.name : channelName(c);
      const label = c.meta.kind === 'dm' ? name : `#${name}`;
      return `<div class="channel${isCur(c) ? ' active' : ''}${c.unread ? ' has-unread' : ''}${c.meta.kind === 'dm' ? ' dm' : ''}${c.state.paused ? ' is-paused' : ''}" data-chat="${esc(c.meta.id)}">
        ${glyph}<span class="ch-name">${esc(name)}</span>${pauseBtn(c, label)}${c.unread ? `<span class="count">${c.unread > 99 ? '99+' : c.unread}</span>` : ''}</div>`;
    };
    const [chLabel, dmLabel] = {
      slack: ['Channels', 'Direct messages'],
      msn: [`Group conversations (${channels.length})`, `Online (${dms.length})`],
    }[theme] || ['Text Channels', 'Direct Messages'];
    const chev = '<svg viewBox="0 0 24 24" class="chev"><path d="M7 10l5 5 5-5"/></svg>';
    const add = transport?.createChat ? `<div class="channel add-chat" data-new><span class="add-plus">+</span><span class="ch-name">${theme === 'slack' ? 'Add channels' : 'new chat'}</span></div>` : '';
    html = `<div class="section">${chev}${chLabel}</div>${channels.map(row).join('')}${add}` +
      (dms.length ? `<div class="section">${chev}${dmLabel}</div>${dms.map(row).join('')}` : '');
  }
  $('#chatlist').innerHTML = html;
  $('#chat-select').innerHTML = all.map((c) => {
    const mark = c.state.paused ? ' ⏸' : '';
    return `<option value="${esc(c.meta.id)}"${isCur(c) ? ' selected' : ''}>${esc(c.meta.kind === 'dm' ? c.meta.name : `#${channelName(c)}`)}${mark}${c.unread ? ` (${c.unread})` : ''}</option>`;
  }).join('');
  const total = all.reduce((a, c) => a + (isCur(c) ? 0 : c.unread), 0);
  $('#nav-toggle').classList.toggle('has-unread', total > 0);
  document.title = `${total ? `(${total}) ` : ''}${theme === 'imessage' ? imTitle() : `#${channelName()}`}`;
}

function renderMembers() {
  const c = C();
  const st = c.state;
  const typingNow = c.typing;
  const unavailable = (m) => m.kicked || (transport?.hosted && m.via === 'no key');
  const activeSearch = $('#memberlist .model-search');
  const selection = activeSearch && activeSearch === document.activeElement
    ? [activeSearch.selectionStart, activeSearch.selectionEnd] : null;
  const row = (m) => `<li data-id="${esc(m.id)}" class="${unavailable(m) ? 'offline' : ''}" title="click to @mention">
      <span class="ml-face" data-pic="${esc(m.id)}" title="change ${esc(shownName(m))}'s picture">${dot(m)}<i class="status ${unavailable(m) ? 'off' : typingNow.has(m.id) ? 'typing' : 'on'}"></i></span>
      <div><span class="ml-name" style="color:${m.kicked ? '' : m.color}">${esc(shownName(m))}${m.tipsy ? ' 🍷' : ''}${m.paid ? ' <span class="ml-paid" title="paid model: each message costs money">💳</span>' : ''}</span>
      <span class="model">${typingNow.has(m.id) ? 'typing…' : `${m.costume ? `${esc(m.name)} · ` : ''}${esc(shortModel(m.model))}${m.via ? ` · ${esc(m.via)}` : ''}`}</span></div>${m.kicked ? '' : `<button class="ml-kick" data-kick="${esc(m.id)}" title="remove ${esc(m.name)} from this chat">×</button>`}</li>`;
  const online = st.members.filter((m) => !unavailable(m));
  const offline = st.members.filter(unavailable);
  const galleryModels = (st.catalog || []).filter((x) =>
    (catalogGroup === 'all' || (x.group || 'paid') === catalogGroup)
    && (!catalogQuery.trim() || `${x.name} ${x.model} ${x.note || ''}`.toLowerCase().includes(catalogQuery.trim().toLowerCase())));
  const hc = st.party?.host;
  const hf = hostFace(st);
  const human = c.meta.secret ? '' : `<li class="human"><span class="ml-face" data-pic="user" title="change your picture"><span class="dot${hf.cls}" style="background:${USER_COLOR}">${hf.html}</span><i class="status ${st.away ? 'off' : 'on'}"></i></span>
      <div><span class="ml-name" style="color:${USER_COLOR}">${esc(hc?.character || st.userName)}${ICON.crown}</span><span class="model">${hc ? `${esc(st.userName)} · ` : ''}human · admin</span></div></li>`;
  $('#memberlist').innerHTML =
    `<div class="ml-section">Online — ${online.length + (human && !st.away ? 1 : 0)}</div><ul>${!st.away ? human : ''}${online.map(row).join('')}</ul>` +
    (offline.length || st.away ? `<div class="ml-section">Offline — ${offline.length + (st.away ? 1 : 0)}</div><ul>${st.away ? human : ''}${offline.map(row).join('')}</ul>` : '') +
    // Any catalog model can join this chat (config/catalog.json); paid ones cost money even in free mode.
    (st.party ? '<button type="button" class="ml-fetch" title="look up a picture for every costume that has none (Wikipedia)">🖼️ find costume pictures</button>' : '') +
    (!st.party && labLogos.length
      ? `<button type="button" class="ml-fetch ml-logos" title="toggle official model &amp; lab logos as profile pictures">${allModelsHaveLogos() ? '🎨 use colored initials' : '🏷️ use lab logos'}</button>`
      : '') +
    (st.catalog?.length
      ? `<section class="ml-add ${catalogOpen ? 'is-open' : ''}" aria-label="Add a model">
          <button type="button" class="ml-add-toggle" aria-expanded="${catalogOpen}" aria-controls="model-gallery">＋ Add a model <span>${st.catalog.length} in catalog</span></button>
          ${catalogOpen ? `<div class="model-gallery" id="model-gallery">
            <input class="model-search" type="search" placeholder="Find a model…" aria-label="Find a model" value="${esc(catalogQuery)}">
            <div class="model-filters" role="group" aria-label="Filter models">
              <button type="button" data-model-group="all" class="${catalogGroup === 'all' ? 'active' : ''}">All</button>
              ${PICK_GROUPS.map(([g, label]) => {
                const count = st.catalog.filter((x) => (x.group || 'paid') === g).length;
                return count ? `<button type="button" data-model-group="${g}" class="${catalogGroup === g ? 'active' : ''}">${g === 'credits' ? 'Credits' : label} <span>${count}</span></button>` : '';
              }).join('')}
            </div>
            <div class="model-cards" role="list">
              ${galleryModels.map((x) => {
                const group = x.group || 'paid';
                const f = face(x.id, x.name, true);
                return `<button type="button" class="model-card ${group}" role="listitem" data-add-model="${esc(x.id)}" data-search="${esc(`${x.name} ${x.model} ${x.note || ''}`.toLowerCase())}" title="${esc(x.note || x.name)}"${x.available === false ? ' disabled' : ''}>
                  <span class="model-card-face${f.cls}" style="--model-color:${esc(x.color || '#7c83ff')}">${f.html}</span>
                  <span class="model-card-name">${esc(x.name)}</span>
                  <span class="model-card-slug">${esc(shortModel(x.model))}</span>
                  <span class="model-card-price">${esc(x.available === false ? 'Unavailable with current settings' : x.price && !['free', 'credits'].includes(x.price) ? x.price : group === 'free' ? 'Free' : group === 'credits' ? 'On your credits' : 'Paid')}</span>
                </button>`;
              }).join('')}
            </div>
            <p class="model-empty" ${galleryModels.length ? 'hidden' : ''}>No models match. Try another name or group.</p>
          </div>` : ''}
        </section>`
      : '');
  if (selection) {
    const nextSearch = $('#memberlist .model-search');
    nextSearch?.focus({ preventScroll: true });
    nextSearch?.setSelectionRange(...selection);
  }
}

function renderState() {
  const c = C();
  const st = c.state;
  document.body.dataset.theme = theme;
  document.body.classList.toggle('hide-members', !membersVisible());
  document.body.classList.toggle('is-dm', c.meta.kind === 'dm');
  $('#theme').value = theme;
  $('#chat-glyph').innerHTML = c.meta.kind === 'dm' ? ICON.at : c.meta.secret ? ICON.lockHash : ICON.hash;
  const live = st.members.filter((m) => !m.kicked);
  $('#start-conversation').disabled = !live.some((m) => m.via !== 'no key');
  $('#add-model').disabled = !st.catalog?.length;
  $('#channel-name').textContent =
    theme === 'imessage' ? imTitle(c)
      : theme === 'msn' ? `To: ${live.map((m) => `${m.name} <${msnMail(m)}>`).join('; ') || 'nobody'}`
        : c.meta.kind === 'dm' ? c.meta.name : channelName(c);
  // The MSN conversation window's title bar.
  $('main').dataset.title = `${live.map((m) => m.name).join(', ') || imTitle(c)} - Conversation`;
  $('#input').placeholder =
    theme === 'imessage' ? 'iMessage' : theme === 'courtroom' ? 'Address the court…' : theme === 'msn' ? ''
      : c.meta.kind === 'dm' ? `Message ${c.meta.name}` : `Message #${channelName(c)}`;
  $('#poke').textContent = theme === 'msn' ? 'Nudge!' : 'poke 👉';
  $('#im-avatars').innerHTML = stackFaces(c);
  $('#topic').textContent = st.topic || '';
  $('#up-name').textContent = st.userName || 'you';
  $('#up-status').textContent = st.away ? 'Invisible' : 'Online';
  const uf = hostFace(st);
  $('#up-avatar').innerHTML = `${uf.html}<i class="status ${st.away ? 'off' : 'on'}"></i>`;
  $('#up-avatar').classList.toggle('has-pic', !!uf.cls);
  $('#up-avatar').title = 'change your picture';
  document.body.classList.toggle('panels', panels());
  if (panels()) comicFonts();
  $('#up-avatar').style.background = USER_COLOR;
  $('#badges').innerHTML =
    (st.away ? '<span class="badge">you are "offline" 👀</span>' : '') +
    (st.serious ? '<span class="badge">serious mode</span>' : '') +
    (st.mock ? '<span class="badge mock">demo mode</span>' : '') +
    (st.party ? `<span class="badge party" title="theme party: /party to see the cast, /party off to end it">🎭 ${esc(st.party.world)}</span>` : '') +
    (st.free ? (st.members.some((m) => m.paid && !m.kicked)
      ? '<span class="badge free paid" title="free mode, but this chat has paid guests (💳): their messages cost money">free mode · 💳 paid guests</span>'
      : '<span class="badge free" title="free mode: only free models, no paid calls">free mode</span>') : '') +
    (st.globalPaused
      ? `<span class="badge paused" title="all chats paused: they only answer when you talk${st.chatPaused ? ' (this chat is also paused individually)' : ''}">⏸ all paused</span>`
      : st.paused
        ? '<span class="badge paused" title="this chat is paused: they only answer when you talk">⏸ paused</span>'
        : '') +
    (st.day?.on && !st.paused
      ? `<span class="badge day" title="day mode: the room talks on its own all day. ${st.day.count}/${st.day.cap} messages today. /day off to stop">☀️ ${esc(st.day.heat)}${
          st.day.nextAt && st.day.nextAt > Date.now() ? ` · next ~${time(st.day.nextAt)}` : ''
        }</span>`
      : '');
  const pc = $('#pause-controls');
  const pb = $('#pause');
  const pa = $('#pause-all');
  pc.hidden = !transport?.pause;
  if (transport?.pause) {
    const label = c.meta.kind === 'dm' ? c.meta.name : `#${channelName(c)}`;
    const all = order.map((id) => chatOf(id));
    const allPaused = !!st.globalPaused || (all.length > 0 && all.every((x) => x.state.paused));
    const p = !!st.paused;
    // The words sit in .lbl so a phone can show the icon alone (aria-label keeps the meaning).
    pb.innerHTML = p ? '▶<span class="lbl"> resume</span>' : '⏸<span class="lbl"> pause</span>';
    pb.classList.toggle('paused', p);
    pb.setAttribute('aria-label', p ? `resume ${label}` : `pause ${label}`);
    pb.title = p
      ? (st.globalPaused
        ? `Resume only ${label} (other chats stay paused)`
        : `${label} is paused: they only answer when you talk. Click to let them talk here again`)
      : `Pause ${label}: nobody talks here unless you do`;
    pa.innerHTML = allPaused ? '▶<span class="lbl"> resume</span> all' : '⏸ all';
    pa.classList.toggle('paused', allPaused);
    pa.setAttribute('aria-label', allPaused ? 'resume all chats' : 'pause all chats');
    pa.title = allPaused
      ? (st.globalPaused
        ? 'All chats are paused. Click to resume (individually paused chats stay paused)'
        : 'All chats are paused. Click to resume every chat')
      : 'Pause all chats: nobody talks anywhere unless you do';
  }
  renderSubjects();
  renderChatList();
  renderMembers();
}

// The subjects row: chips you click to bring a subject up again, × to drop it.
function renderSubjects() {
  const subs = S().subjects || [];
  $('#subject-chips').innerHTML = subs
    .map((x) => `<span class="subj-chip" data-sid="${x.id}" title="${x.lastAt ? `last talked about at ${esc(time(x.lastAt))}` : 'not talked about yet'} · click to bring it up again">${esc(x.text)}<button class="subj-rm" data-rm="${x.id}" title="remove">×</button></span>`)
    .join('');
  $('#subjects').classList.toggle('has-subjects', subs.length > 0);
  $('.subj-label').dataset.count = subs.length ? ` (${subs.length})` : '';
}

function renderTyping() {
  const c = C();
  const names = [...c.typing].map((id) => shownName(member(id))).filter(Boolean);
  renderMembers();
  if (theme === 'msn') {
    const lastIn = [...c.msgs].reverse().find((m) => m.from && m.from !== 'user');
    $('#typing').innerHTML = names.length
      ? `<span class="msn-pencil">✎</span> ${names.map(esc).join(', ')} ${names.length > 1 ? 'are' : 'is'} typing a message.`
      : lastIn ? `Last message received at ${esc(time(lastIn.ts))} on ${esc(new Date(lastIn.ts).toLocaleDateString())}.` : '';
    return;
  }
  if (!names.length) return ($('#typing').innerHTML = '');
  if (theme === 'courtroom') {
    $('#typing').innerHTML = `<span class="ct-paren">(${names.map((n) => esc(n.toUpperCase())).join(' and ')} conferring.)</span>`;
  } else if (theme === 'imessage') {
    $('#typing').innerHTML = `<span class="im-typing"><i></i><i></i><i></i></span> <span class="im-typing-name">${names.map(esc).join(', ')}</span>`;
  } else {
    $('#typing').innerHTML =
      `<span class="dc-dots"><i></i><i></i><i></i></span>` +
      (names.length === 1
        ? `<b>${esc(names[0])}</b> is typing…`
        : names.length < 4
          ? `<b>${names.map(esc).join('</b>, <b>')}</b> are typing…`
          : 'Several people are typing…');
  }
}

// ---------- seen / unread ----------
const visible = () => !document.hidden;
const seenKey = (id) => `lastSeen.${id}`;
function markSeen(c = C()) {
  const lastTs = c.msgs.at(-1)?.ts;
  if (lastTs) store(seenKey(c.meta.id), String(lastTs));
  c.unread = 0;
}
// Where "new since you last looked" goes, and how many unread a chat has.
function computeUnread(c) {
  const seen = Number(load(seenKey(c.meta.id)) || 0);
  const fresh = seen ? c.msgs.filter((m) => m.ts > seen && m.from && m.from !== 'user') : [];
  c.unreadFrom = fresh[0]?.id ?? null;
  c.unread = fresh.length;
}

function presence() {
  transport?.presence?.(C().meta.id, visible());
}

function openChat(id) {
  if (id === C().meta.id) return;
  transport?.presence?.(C().meta.id, false);
  markSeen();
  current = id;
  store('chat', id);
  const c = C();
  computeUnread(c);
  renderState();
  renderAll();
  renderTyping();
  const mark = log.querySelector('.unread');
  if (mark) mark.scrollIntoView({ block: 'start' });
  else log.scrollTop = log.scrollHeight;
  markSeen(c);
  renderChatList();
  presence();
  // On a phone, focusing would pop the keyboard over the chat you just opened.
  if (!narrow.matches) $('#input').focus();
}

function setTheme(t) {
  if (!THEMES.includes(t)) return false;
  theme = t;
  store('theme', t);
  applyPanels();
  renderState();
  renderAll();
  renderTyping();
  log.scrollTop = log.scrollHeight;
  return true;
}

// ---------- events ----------
function onEvent(ev) {
  if (ev.type === 'chats') {
    order = ev.chats.map((x) => x.id);
    for (const meta of ev.chats) chatOf(meta.id).meta = meta;
    if (!chats.has(current) || !order.includes(current)) current = order[0];
    renderChatList();
    return;
  }
  const id = ev.chat || ev.state?.chat?.id || 'general';
  const c = chatOf(id);
  const isCur = id === C().meta.id;

  if (ev.type === 'init') {
    c.state = ev.state;
    if (ev.state.chat) c.meta = { ...c.meta, ...ev.state.chat };
    c.msgs = [...ev.messages];
    computeUnread(c);
    if (isCur) {
      renderState();
      renderAll();
      const mark = log.querySelector('.unread');
      if (mark) mark.scrollIntoView({ block: 'start' });
      else log.scrollTop = log.scrollHeight;
      if (visible()) markSeen(c);
    }
    renderChatList();
    if (pendingOpen === id) {
      pendingOpen = null;
      openChat(id);
    }
  } else if (ev.type === 'state') {
    const prevName = c.state.userName;
    const prevPaused = `${c.state.paused}:${c.state.chatPaused}:${c.state.globalPaused}`;
    c.state = ev.state;
    if (isCur) {
      renderState();
      if (theme === 'courtroom' || prevName !== c.state.userName) renderAll();
    } else if (prevPaused !== `${c.state.paused}:${c.state.chatPaused}:${c.state.globalPaused}`) {
      // Refresh both the sidebar and the header's "all paused" state when another chat's pause changes.
      renderState();
    }
  } else if (ev.type === 'message') {
    c.msgs.push(ev.message);
    if (isCur) {
      append(ev.message);
      if (theme === 'msn') renderTyping();
      if (visible()) markSeen(c);
      else if (ev.message.from && ev.message.from !== 'user') c.unread++;
    } else if (ev.message.from && ev.message.from !== 'user') {
      c.unread++;
    }
    renderChatList();
  } else if (ev.type === 'reaction') {
    const m = c.msgs.find((x) => x.id === ev.id);
    if (m) {
      m.reactions = ev.reactions;
      if (isCur) rerenderMsg(ev.id);
    }
  } else if (ev.type === 'typing') {
    ev.on ? c.typing.add(ev.id) : c.typing.delete(ev.id);
    if (isCur) renderTyping();
  }
}

// The + button: a new chat about a topic, or a portrait gallery. Opens it once the server makes it.
let pendingOpen = null;
function newChat() {
  if (!transport?.createChat) return;
  const d = $('#newchat');
  d.querySelector('[name="topic"]').value = '';
  d.returnValue = ''; // Escape must not repeat the last Create
  d.showModal();
  d.querySelector('[name="topic"]').focus();
}
function initNewChat() {
  const d = $('#newchat');
  const topic = d.querySelector('[name="topic"]');
  const sync = () => {
    const portraits = d.querySelector('[name="kind"]:checked').value === 'portraits';
    topic.disabled = portraits;
    topic.required = !portraits;
  };
  d.addEventListener('change', sync);
  topic.addEventListener('focus', () => (d.querySelector('[value="topic"]').checked = true, sync()));
  d.addEventListener('close', async () => {
    if (d.returnValue !== 'create') return;
    const kind = d.querySelector('[name="kind"]:checked').value;
    const text = topic.value.trim();
    if (kind === 'topic' && !text) return;
    const res = await transport.createChat({ kind, topic: text }).catch(() => null);
    if (!res?.id) return;
    if (chats.has(res.id) && order.includes(res.id)) openChat(res.id);
    else pendingOpen = res.id;
  });
  sync();
}

// ---------- profile picture editor ----------
// Click a face in the member list (or your own, bottom left). Upload a picture, paste a link, or look
// one up on Wikipedia, which knows most well-known characters. A costumed member's picture belongs to
// the character; anyone else's to the member.
let picFor = null; // { key, label, query }
let labLogos = []; // loaded from avatars/logos/index.json
function matchLogo(m) {
  if (!m || !labLogos.length) return null;
  const id = String(m.id || '').toLowerCase();
  const name = String(m.name || '').toLowerCase();
  const model = String(m.model || '').toLowerCase();
  return (
    labLogos.find((l) => (l.match || []).some((k) => k === id || k === name)) ||
    labLogos.find((l) => (l.match || []).some((k) => model.includes(k))) ||
    null
  );
}
function allKnownModels() {
  const map = new Map();
  for (const c of chats.values()) {
    for (const m of c.state.members || []) map.set(m.id, m);
    for (const x of c.state.catalog || []) if (!map.has(x.id)) map.set(x.id, x);
  }
  return [...map.values()];
}
function allModelsHaveLogos() {
  const live = (S().members || []).filter((m) => !m.kicked && matchLogo(m));
  return live.length > 0 && live.every((m) => String(avatars[`m:${m.id}`] || '').startsWith('avatars/logos/'));
}
function applyAllLabLogos(on = true) {
  for (const m of allKnownModels()) {
    const k = `m:${m.id}`;
    if (on) {
      const logo = matchLogo(m);
      if (logo) avatars[k] = logo.src;
    } else if (String(avatars[k] || '').startsWith('avatars/logos/')) {
      delete avatars[k];
    }
  }
  if (!saveAvatars()) return;
  renderState();
  renderAll();
  if (picFor) (showPicPreview(), renderLabLogos());
}
function renderLabLogos() {
  const box = $('#av-logos');
  if (!box) return;
  const head = box.previousElementSibling;
  if (!labLogos.length) {
    box.innerHTML = '';
    if (head) head.hidden = true;
    return;
  }
  if (head) head.hidden = false;
  const cur = picFor ? avatars[picFor.key] : '';
  const m = picFor && !picFor.costume && picFor.key.startsWith('m:') ? member(picFor.key.slice(2)) : null;
  const rec = m ? matchLogo(m)?.id : null;
  const ordered = rec ? [labLogos.find((l) => l.id === rec), ...labLogos.filter((l) => l.id !== rec)].filter(Boolean) : labLogos;
  box.innerHTML = ordered
    .map((l) => `<button type="button" class="av-logo${cur === l.src ? ' selected' : ''}${l.id === rec ? ' rec' : ''}" data-src="${esc(l.src)}" title="${esc(l.name)} (${esc(l.lab)})${l.id === rec ? ' — recommended' : ''}"><img src="${esc(l.src)}" alt="${esc(l.name)}" loading="lazy"><span>${esc(l.name)}</span></button>`)
    .join('');
}
function loadLabLogos() {
  fetch('avatars/logos/index.json')
    .then((r) => (r.ok ? r.json() : []))
    .then((list) => {
      if (!Array.isArray(list) || !list.length) return;
      labLogos = list;
      renderLabLogos();
      renderMembers();
    })
    .catch(() => {});
}
function comicFonts() {
  if (document.getElementById('comic-fonts')) return;
  document.head.insertAdjacentHTML('beforeend',
    '<link id="comic-fonts" rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Bangers&family=Comic+Neue:wght@400;700&family=Shippori+Mincho+B1:wght@700;800&display=swap">');
}
async function wikiPics(q, n = 8) {
  const u = 'https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*&generator=search&prop=pageimages&piprop=thumbnail&pithumbsize=320&pilicense=any' +
    `&gsrlimit=${n}&gsrsearch=${encodeURIComponent(q)}`;
  const j = await (await fetch(u)).json();
  return Object.values(j.query?.pages || {})
    .sort((a, b) => a.index - b.index)
    .filter((p) => p.thumbnail?.source && !/\.svg/i.test(p.thumbnail.source))
    .map((p) => ({ title: p.title, src: p.thumbnail.source }));
}
function picTarget(id) {
  const st = S();
  const costume = id === 'user' ? st.party?.host : member(id)?.costume;
  const world = st.party?.world || '';
  if (costume?.character) return { key: charKey(costume.character), label: `${costume.character}${world ? ` (${world})` : ''}`, query: `${costume.character} ${world}`.trim(), costume: true };
  if (id === 'user') return { key: 'm:user', label: `you (${st.userName})`, query: st.userName };
  const m = member(id);
  return { key: `m:${id}`, label: m?.name || id, query: m?.name || id };
}
function setPic(key, src) {
  if (src) avatars[key] = src;
  else delete avatars[key];
  if (!saveAvatars()) return;
  renderState();
  renderAll();
  if (picFor?.key === key) (showPicPreview(), renderLabLogos());
}
function showPicPreview() {
  const src = avatars[picFor.key];
  $('#av-preview').innerHTML = src ? `<img src="${esc(src)}" alt="" referrerpolicy="no-referrer">` : '<span>no picture</span>';
  $('#av-clear').disabled = !src;
}
function openPicEditor(id) {
  picFor = picTarget(id);
  const d = $('#avatar-dlg');
  $('#av-who').textContent = picFor.costume
    ? `For the character ${picFor.label}: it follows the costume to whoever wears it.`
    : `For ${picFor.label}.`;
  $('#av-q').value = picFor.query;
  $('#av-url').value = '';
  $('#av-results').innerHTML = '';
  showPicPreview();
  renderLabLogos();
  d.showModal();
}
async function findPics() {
  const q = $('#av-q').value.trim();
  if (!q) return;
  const box = $('#av-results');
  box.innerHTML = '<span class="av-note">looking…</span>';
  try {
    const hits = await wikiPics(q);
    box.innerHTML = hits.length
      ? hits.map((h) => `<button type="button" class="av-hit" data-src="${esc(h.src)}" title="${esc(h.title)}"><img src="${esc(h.src)}" alt="" loading="lazy" referrerpolicy="no-referrer"><span>${esc(h.title)}</span></button>`).join('')
      : '<span class="av-note">No pictures found. Try the show or film name too, e.g. “Rachel Green Friends”.</span>';
  } catch {
    box.innerHTML = '<span class="av-note">Couldn’t reach Wikipedia.</span>';
  }
}
// Every costume (yours too) that has no picture yet gets Wikipedia's top match.
async function fetchCastPics(btn) {
  const st = S();
  if (!st.party) return;
  const worn = [st.party.host, ...st.members.filter((m) => !m.kicked).map((m) => m.costume)].filter((c) => c?.character && !costumePic(c));
  if (!worn.length) return alert('Every costume already has a picture. Click a face to change one.');
  if (btn) (btn.disabled = true, btn.textContent = `🖼️ looking up ${worn.length}…`);
  let found = 0;
  for (const c of worn) {
    const hit = (await wikiPics(`${c.character} ${st.party.world}`, 3).catch(() => []))[0];
    if (hit) (avatars[charKey(c.character)] = hit.src, found++);
  }
  saveAvatars();
  renderState();
  renderAll();
  if (found < worn.length) alert(`Found ${found} of ${worn.length}. Click a face to search for the rest by hand.`);
}
function initPicEditor() {
  const d = $('#avatar-dlg');
  const file = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*', hidden: true });
  document.body.append(file);
  file.addEventListener('change', async () => {
    const f = file.files[0];
    file.value = '';
    if (!f || !picFor) return;
    try {
      setPic(picFor.key, await shrink(f, 256));
    } catch {
      alert(`Couldn't open ${f.name}. Try a JPEG or PNG.`);
    }
  });
  $('#av-upload').addEventListener('click', () => file.click());
  $('#av-clear').addEventListener('click', () => setPic(picFor.key, null));
  $('#av-find').addEventListener('click', findPics);
  $('#av-q').addEventListener('keydown', (e) => e.key === 'Enter' && (e.preventDefault(), findPics()));
  $('#av-url').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const u = e.target.value.trim();
    if (/^https:\/\/\S+$/i.test(u)) setPic(picFor.key, u), (e.target.value = '');
  });
  $('#av-url').addEventListener('change', (e) => {
    const u = e.target.value.trim();
    if (/^https:\/\/\S+$/i.test(u)) setPic(picFor.key, u), (e.target.value = '');
  });
  $('#av-results').addEventListener('click', (e) => {
    const hit = e.target.closest('[data-src]');
    if (hit) setPic(picFor.key, hit.dataset.src);
  });
  $('#av-logos').addEventListener('click', (e) => {
    const hit = e.target.closest('[data-src]');
    if (hit && picFor) setPic(picFor.key, hit.dataset.src);
  });
  $('#av-apply-logos').addEventListener('click', () => applyAllLabLogos(true));
  loadLabLogos();
  d.addEventListener('close', () => (picFor = null));
  $('#up-avatar').addEventListener('click', () => openPicEditor('user'));
}

// The spinner: flick through the members, slowing down, land on one, then tell the room.
let spinning = false;
async function spinWheel() {
  const c = C();
  const pool = c.state.members.filter((m) => !m.kicked && m.via !== 'no key');
  if (spinning || !pool.length) return;
  spinning = true;
  const wheel = $('#wheel');
  const slot = $('#wheel-slot');
  const pick = pool[Math.floor(Math.random() * pool.length)];
  const steps = 14 + Math.floor(Math.random() * 6);
  let i = Math.floor(Math.random() * pool.length);
  wheel.hidden = false;
  wheel.classList.remove('landed');
  for (let s = 0; s < steps; s++) {
    // The last frame always lands on the pick.
    const m = s === steps - 1 ? pick : pool[i++ % pool.length];
    slot.innerHTML = `${dot(m, 'wheel-face')}<b style="color:${m.color}">${esc(shownName(m))}</b>`;
    await new Promise((r) => setTimeout(r, 50 + (s / steps) ** 3 * 380));
  }
  wheel.classList.add('landed');
  await new Promise((r) => setTimeout(r, 900));
  wheel.hidden = true;
  spinning = false;
  transport.send(c.meta.id, `/spin ${pick.id}`);
}

export function startUI(t) {
  transport = t;
  $('#hosted-chat-actions').hidden = !t.hosted;
  $('#start-conversation').addEventListener('click', () => transport.startConversation?.(C().meta.id));
  $('#add-model').addEventListener('click', () => {
    catalogOpen = true;
    catalogQuery = '';
    catalogGroup = S().catalog.some((model) => model.group === 'free' && model.available !== false) ? 'free' : 'all';
    showMembers = true;
    setDrawer('members');
    renderMembers();
    const picker = $('#memberlist .ml-add');
    picker?.scrollIntoView({ block: 'start' });
    picker?.querySelector(narrow.matches ? '.ml-add-toggle' : '.model-search')?.focus({ preventScroll: true });
  });
  initPanels();
  initDrawers();
  // Link previews: fill any new slot that lands in the log, however it got rendered.
  new MutationObserver(() => hydrateUnfurls(log)).observe(log, { childList: true, subtree: true });
  // YouTube: the thumbnail becomes a privacy-enhanced player only when clicked.
  log.addEventListener('click', (e) => {
    const b = e.target.closest('.yt[data-yt], .yt[data-vimeo]');
    if (!b) return;
    const f = document.createElement('iframe');
    f.className = 'yt-frame';
    f.src = b.dataset.yt
      ? `https://www.youtube-nocookie.com/embed/${encodeURIComponent(b.dataset.yt)}?autoplay=1`
      : `https://player.vimeo.com/video/${encodeURIComponent(b.dataset.vimeo)}?autoplay=1&dnt=1`;
    f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
    f.allowFullscreen = true;
    f.referrerPolicy = 'strict-origin-when-cross-origin';
    b.replaceWith(f);
  });
  $('#composer').addEventListener('submit', (e) => {
    e.preventDefault();
    const text = $('#input').value.trim();
    if (!text) return;
    $('#input').value = '';
    const th = text.match(/^\/theme\s+(\w+)/i);
    if (th) return setTheme(th[1].toLowerCase());
    transport.send(C().meta.id, text);
  });
  initPhotoSending();
  $('#go').addEventListener('click', () => transport.send(C().meta.id, '/go 8'));
  $('#pause').addEventListener('click', () => transport.pause?.(!S().paused, C().meta.id));
  $('#pause-all').addEventListener('click', () => {
    const all = order.map((id) => chatOf(id));
    const allPaused = !!S().globalPaused || (all.length > 0 && all.every((x) => x.state.paused));
    transport.pause?.(!allPaused);
  });
  document.querySelector('.rail-icon.add')?.addEventListener('click', newChat);
  initNewChat();
  initPicEditor();
  $('#spin').addEventListener('click', spinWheel);
  $('#subject-input').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const text = e.target.value.trim();
    if (!text) return;
    e.target.value = '';
    // A /command typed here (e.g. /party The Office) runs as a command, not as a subject called "/party…".
    transport.send(C().meta.id, text.startsWith('/') ? text : `/subject ${text}`);
  });
  $('#subject-chips').addEventListener('click', (e) => {
    const rm = e.target.closest('[data-rm]');
    if (rm) return transport.send(C().meta.id, `/subject rm ${rm.dataset.rm}`);
    const chip = e.target.closest('[data-sid]');
    if (chip) transport.send(C().meta.id, `/subject now ${chip.dataset.sid}`);
  });
  const pct = $('#poke-pct');
  pct.value = load('pokePct') ?? 50;
  pct.addEventListener('change', () => store('pokePct', pct.value));
  $('#poke').addEventListener('click', () => {
    if (theme === 'msn') {
      // A nudge shakes the conversation window, as it did in 2005.
      const win = $('main');
      win.classList.remove('nudged');
      void win.offsetWidth;
      win.classList.add('nudged');
      log.insertAdjacentHTML('beforeend', '<div class="msn-system"><span class="msn-sys-icon">ⓘ</span> You have just sent a nudge.</div>');
      log.scrollTop = log.scrollHeight;
    }
    transport.send(C().meta.id, `/poke ${pct.value || 50}`);
  });
  $('#theme').addEventListener('change', (e) => setTheme(e.target.value));
  $('#chat-select').addEventListener('change', (e) => openChat(e.target.value));
  $('#chatlist').addEventListener('click', (e) => {
    const pb = e.target.closest('[data-pause-chat]');
    if (pb) {
      e.stopPropagation();
      const c = chatOf(pb.dataset.pauseChat);
      transport.pause?.(!c.state.paused, c.meta.id);
      return;
    }
    if (e.target.closest('[data-new]')) {
      setDrawer(null);
      return newChat();
    }
    const row = e.target.closest('[data-chat]');
    if (!row) return;
    setDrawer(null);
    openChat(row.dataset.chat);
  });
  $('#toggle-members').addEventListener('click', () => {
    if (narrow.matches) return setDrawer(drawer === 'members' ? null : 'members');
    showMembers = !showMembers;
    store('members', showMembers ? '1' : '0');
    renderState();
  });
  $('#memberlist').addEventListener('input', (e) => {
    if (!e.target.matches('.model-search')) return;
    catalogQuery = e.target.value;
    const q = catalogQuery.trim().toLowerCase();
    const cards = [...$('#memberlist').querySelectorAll('.model-card')];
    let shown = 0;
    for (const card of cards) {
      const match = !q || card.dataset.search.includes(q);
      card.hidden = !match;
      if (match) shown++;
    }
    const empty = $('#memberlist .model-empty');
    if (empty) empty.hidden = shown > 0;
  });
  $('#memberlist').addEventListener('click', (e) => {
    const addModel = e.target.closest('[data-add-model]');
    if (addModel) return transport.send(C().meta.id, `/add ${addModel.dataset.addModel}`);
    const addToggle = e.target.closest('.ml-add-toggle');
    if (addToggle) {
      catalogOpen = !catalogOpen;
      store('catalog-open', catalogOpen ? '1' : '0');
      renderMembers();
      return;
    }
    const modelGroup = e.target.closest('[data-model-group]');
    if (modelGroup) {
      catalogGroup = modelGroup.dataset.modelGroup;
      renderMembers();
      return;
    }
    const kick = e.target.closest('[data-kick]');
    if (kick) return transport.send(C().meta.id, `/kick ${kick.dataset.kick}`);
    const pic = e.target.closest('[data-pic]');
    if (pic) return openPicEditor(pic.dataset.pic);
    const toggleLogos = e.target.closest('.ml-logos');
    if (toggleLogos) return applyAllLabLogos(!allModelsHaveLogos());
    const fetchAll = e.target.closest('.ml-fetch');
    if (fetchAll) return fetchCastPics(fetchAll);
    if (e.target.closest('.ml-add')) return;
    const li = e.target.closest('li[data-id]');
    if (!li) return;
    setDrawer(null);
    $('#input').value += `@${member(li.dataset.id).name} `;
    $('#input').focus();
  });
  $('.help')?.addEventListener('click', () => transport.send(C().meta.id, '/help'));
  log.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-emoji]');
    if (!btn) return;
    const id = Number(btn.closest('[data-id]').dataset.id);
    transport.react(C().meta.id, id, btn.dataset.emoji);
  });
  if (transport.settings) {
    for (const gear of [$('#settings'), $('#header-settings')]) {
      if (!gear) continue;
      gear.hidden = false;
      gear.addEventListener('click', () => transport.settings());
    }
  }
  // Seen-tracking and presence: the room livens up the chat you're watching.
  document.addEventListener('visibilitychange', () => {
    if (visible()) {
      computeUnread(C());
      renderAll();
      markSeen();
      renderChatList();
    } else markSeen();
    presence();
  });
  window.addEventListener('pagehide', () => markSeen());
  setInterval(() => visible() && presence(), 30_000);
  document.body.dataset.theme = theme;
  transport.subscribe(onEvent);
  setTimeout(presence, 500);
}

// ---------- sending photos ----------
// The + button, pasting, or dropping an image on the chat. The picture is shrunk to at most 1280px
// JPEG in the browser first, so it's quick to send and small enough for the models to look at. Text
// already typed in the box goes along as the caption.
function shrink(file, max = 1280) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k);
      c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      resolve(c.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => reject(new Error('unreadable'));
    img.src = URL.createObjectURL(file);
  });
}

function initPhotoSending() {
  if (!transport.sendPhoto) return;
  const pick = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*', multiple: true, hidden: true });
  document.body.append(pick);
  const sendFiles = async (files) => {
    const imgs = [...files].filter((f) => f.type.startsWith('image/')).slice(0, 4);
    if (!imgs.length) return;
    const caption = $('#input').value.trim();
    $('#input').value = '';
    for (const [i, f] of imgs.entries()) {
      try {
        transport.sendPhoto(C().meta.id, await shrink(f), i === 0 ? caption : '');
      } catch {
        alert(`Couldn't open ${f.name}. iPhone HEIC photos don't open in Chrome; try a JPEG or a screenshot.`);
      }
    }
  };
  const plus = document.querySelector('.composer-plus');
  if (plus) {
    plus.title = 'send a photo';
    plus.style.cursor = 'pointer';
    plus.addEventListener('click', () => pick.click());
  }
  pick.addEventListener('change', () => {
    sendFiles(pick.files);
    pick.value = '';
  });
  $('#input').addEventListener('paste', (e) => {
    const files = [...(e.clipboardData?.files || [])];
    if (files.some((f) => f.type.startsWith('image/'))) {
      e.preventDefault();
      sendFiles(files);
    }
  });
  const zone = log.closest('main') || log;
  zone.addEventListener('dragover', (e) => {
    if ([...(e.dataTransfer?.items || [])].some((it) => it.kind === 'file')) e.preventDefault();
  });
  zone.addEventListener('drop', (e) => {
    if (!e.dataTransfer?.files?.length) return;
    e.preventDefault();
    sendFiles(e.dataTransfer.files);
  });
}
