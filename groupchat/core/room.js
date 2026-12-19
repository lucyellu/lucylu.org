// The room: members + messages, the conversation loop, and parsing model output into
// chat messages / system lines / gifs. Platform-agnostic: everything that touches the
// outside world (LLM calls, GIFs, storage, broadcasting) comes in through `io`, so the
// same Room runs in the Node server (lib/node-io.js) and in the browser (web/web.js).
//
// io = { chat, findGif, emit(ev), log(msg), sampleBeats(n), corpusStats(),
//        saveStar(entry), saveLore(text), warn(msg) }

import { speakerSystem, speakerUser, directorSystem, loreSystem, castingSystem } from './prompts.js?v=8525c994';
import { lineOf, starEntry, annotate } from './corpus.js?v=8525c994';
import { freeCatalog, freeGone } from './freemodels.js?v=8525c994';
import { hostCatalog, openGone } from './hostmodels.js?v=8525c994';
import {
  lullMs, burstTurns, beatMs, blendHeat, coolHeat, dayBaseline, parseHours, isAwake, nextWake,
  dayKey, clock, ago, level, HEAT_LABEL,
} from './pacing.js?v=8525c994';

const CONTEXT_MESSAGES = 40; // how much history each model sees
const DEFAULT_AUTO_TURNS = 6; // model turns after each human message
const LIVE_MS = 5 * 60_000; // the human counts as "here" for this long after their last message
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// "Dwight Schrute 🥬" → { character: 'Dwight Schrute', emoji: '🥬' }
function parseRole(text) {
  const t = String(text || '').trim();
  const m = t.match(/^(.*?)\s*((?:\p{Extended_Pictographic}|\u200d|\ufe0f)+)$/u);
  const character = (m ? m[1] : t).replace(/^["“']|["”']$/g, '').trim().slice(0, 40);
  return { character, emoji: m ? [...m[2]].slice(0, 3).join('') : '' };
}

// The human's reaction palette. Models can react with any single emoji.
export const REACTIONS = {
  '⬆️': 'upvote: good / smart / worth keeping',
  '😂': 'that was funny',
  '❗': 'whoa, attention: react to this',
  '❓': 'explain this / dig into it',
};

export class Room {
  // history: messages restored from today's log. day: { on, hours: "8-24", maxMessages }.
  // chat: which conversation this room is: { id, name, kind: 'channel'|'dm', members?: [ids],
  //   secret?: the models think the human can't see it, premise?: what this chat is for,
  //   pace?: multiplier on the quiet between bursts, openers?: ['news','user','thread','tea','frontier','moments','code','curious','watercooler','synergy'],
  //   lore?: false to keep this chat out of the group lore }
  constructor({ config, reps = {}, userName = 'Lucy', directorModel, mock = false, free = false, lore = '', about = '', io, history = [], day = {}, chat = {}, catalog = [] }) {
    this.io = io;
    this.chat = { id: 'general', name: 'general', kind: 'channel', pace: 1, lore: true, ...chat };
    this.id = this.chat.id;
    this.mock = mock;
    this.free = free;
    this.reps = reps;
    this.directorModel = directorModel || config.director;
    this.directorDefault = this.directorModel;
    this.directorDirect = config.directorDirectModel; // free direct-model fallbacks for the director
    this.members = config.members
      .filter((m) => !this.chat.members || this.chat.members.includes(m.id))
      .map((m) => ({ ...m, kicked: false, temperature: 0.9 }));
    // Guests: models added to this chat from the catalog (or /invite), saved per chat. A paid guest
    // uses paid routes even on the free server (m.paid), so only guests cost money there.
    this.catalog = catalog;
    const saved = io.loadGuests?.(this.id);
    this.guests = saved || (this.chat.guests || []).map((id) => this.fromCatalog(id)).filter(Boolean);
    for (const g of this.guests) if (!this.members.some((m) => m.id === g.id)) this.members.push({ ...g, kicked: false, temperature: 0.9 });
    this.userName = userName;
    this.lore = lore;
    this.about = about;
    this.messages = history;
    this.topic = this.chat.topic || '';
    // Theme party: { world, costumes: { memberId: {character, emoji, why, by} }, pending: { memberId: {character, emoji, by} } }
    // Subjects the human wants discussed: [{ id, text, added, lastAt, times }]
    this.subjects = io.loadSubjects?.(this.id) || [];
    this.party = io.loadParty?.(this.id) || (this.chat.party ? { world: this.chat.party, costumes: {}, pending: {} } : null);
    this.serious = false;
    this.away = false;
    // Paused: nobody talks unprompted (no day-mode bursts or openers). They still answer when the human speaks.
    // Supports both a global pause switch and per-chat pause when global pause is off.
    const savedPause = io.loadPaused?.(this.id);
    if (savedPause && typeof savedPause === 'object') {
      this.globalPaused = !!savedPause.global;
      this.chatPaused = !!savedPause.chat;
    } else {
      this.globalPaused = !!savedPause;
      this.chatPaused = false;
    }
    this.turnsLeft = 0;
    this.queue = []; // picks waiting their turn (e.g. from /poke), after any forced pick
    this.running = false;
    this.nextId = Math.max(0, ...history.map((m) => m.id || 0)) + 1;
    this.lastHumanAt = history.filter((m) => m.from === 'user').at(-1)?.ts || 0;
    const baseline = dayBaseline();
    this.day = {
      on: !!day.on, hours: parseHours(day.hours), maxMessages: day.maxMessages || 250,
      heat: baseline, baseline, date: dayKey(), timer: null, nextAt: null,
    };
  }

  // Call once the transport is ready. Starts day mode if it's on.
  start() {
    this.refreshCalendar().catch(() => {}); // calendar + water cooler, so the first speakers know
    if (this.party && !Object.keys(this.party.costumes || {}).length) this.castParty();
    if (!this.day.on) return;
    const last = this.messages.at(-1);
    const stale = !last || Date.now() - last.ts > 20 * 60_000;
    // Opening the app should show some life, not a 2-hour lull. Chats start a little apart.
    this.schedule(stale ? (30 + Math.random() * 90) * 1000 * this.chat.pace : undefined);
  }

  get paused() {
    return this.globalPaused || this.chatPaused;
  }

  // Per-chat ⏸/▶ switch.
  setPaused(on) {
    this.setPauseFlags({ chat: !!on });
  }

  // Global ⏸/▶ switch: pauses every chat without losing each chat's own pause state.
  setGlobalPaused(on) {
    this.setPauseFlags({ global: !!on });
  }

  // Atomically update global and/or per-chat pause flags without intermediate bursts.
  setPauseFlags({ global = this.globalPaused, chat = this.chatPaused } = {}) {
    global = !!global;
    chat = !!chat;
    if (global === this.globalPaused && chat === this.chatPaused) return;
    const was = this.paused;
    this.globalPaused = global;
    this.chatPaused = chat;
    this.syncPause(was);
  }

  // Pausing stops whatever's in flight and cancels the next burst; resuming schedules a burst soon.
  // Talking to the room while paused still gets a short answer.
  syncPause(wasPaused) {
    const nowPaused = this.paused;
    if (nowPaused && !wasPaused) {
      this.turnsLeft = 0;
      this.queue = [];
      this.forced = null;
      this.wake?.();
      clearTimeout(this.day.timer);
      this.day.nextAt = null;
      this.pushState();
    } else if (!nowPaused && wasPaused) {
      if (this.day.on) this.schedule((10 + Math.random() * 40) * 1000 * this.chat.pace);
      else this.pushState();
    } else {
      this.pushState();
    }
  }

  // Someone just opened this chat. If the next burst is far off, bring it forward.
  nudge() {
    if (this.paused || !this.day.on || this.running || !this.day.nextAt) return;
    if (this.day.nextAt - Date.now() > 4 * 60_000) this.schedule((15 + Math.random() * 45) * 1000);
  }

  watching() {
    return !!this.io.watching?.(this.id);
  }
  // The human is here (typing) or watching this chat: use the fast free models, shorter gaps.
  hurry() {
    return this.live() || this.watching();
  }
  // A member's or the director's free model list, fastest first while hurrying.
  fastFirst(list) {
    if (!Array.isArray(list) || !this.hurry()) return list;
    return [...list].reverse();
  }

  broadcast(ev) {
    this.io.emit(ev);
  }
  snapshot() {
    return { type: 'init', state: this.state(), messages: this.messages };
  }
  state() {
    return {
      userName: this.userName,
      topic: this.topic,
      serious: this.serious,
      away: this.away,
      paused: this.paused,
      chatPaused: this.chatPaused,
      globalPaused: this.globalPaused,
      director: this.directorModel,
      mock: this.mock,
      free: this.free,
      chat: { id: this.chat.id, name: this.chat.name, kind: this.chat.kind, secret: !!this.chat.secret },
      party: this.party ? { world: this.party.world, host: this.party.costumes?.user || null } : null,
      subjects: this.subjects.map(({ id, text, lastAt, times }) => ({ id, text, lastAt, times })),
      day: {
        on: this.day.on, heat: HEAT_LABEL[level(this.day.heat)], nextAt: this.day.nextAt,
        count: this.dayCount(), cap: this.day.maxMessages,
      },
      // Catalog models (plus OpenRouter's current free ones) not in this chat yet, for the "+ add model" picker.
      catalog: this.allCatalog().filter((c) => !this.members.some((m) => (m.id === c.id || m.model === c.model) && !m.kicked))
        .map(({ id, name, model, price, note, group }) => ({
          id, name, model, price, note, group: group || (model.endsWith(':free') ? 'free' : 'paid'),
          available: this.io.catalogAvailable?.(model),
        })),
      // A model its host dropped is hidden (and has no route, so it never speaks).
      members: this.members.filter((m) => !freeGone(m.model) && !openGone(m.model)).map(({ id, name, color, kicked, model, temperature, avatar, paid }) => ({
        id, name, color, kicked, model, avatar, paid: !!paid, guest: this.guests.some((g) => g.id === id),
        tipsy: temperature > 1, via: this.io.routeFor?.(model, paid) || '',
        costume: this.party?.costumes?.[id] || null,
      })),
    };
  }
  pushState() {
    this.broadcast({ type: 'state', state: this.state() });
  }

  // ---------- messages ----------
  post(msg) {
    const full = { id: this.nextId++, ts: Date.now(), reactions: {}, ...msg };
    this.messages.push(full);
    this.io.log(full);
    this.broadcast({ type: 'message', message: full });
    return full;
  }
  system(text) {
    return this.post({ kind: 'system', text });
  }
  // Members we can actually reach with the keys we have.
  reachable() {
    return this.members.filter((m) => !this.io.routeFor || this.io.routeFor(m.model, m.paid) !== 'no key');
  }

  // ---------- guests (models added from the catalog) ----------
  // config/catalog.json, plus every model OpenRouter serves free (freemodels.js), plus every open model
  // on the hosts with credits (hostmodels.js). Earlier lists win a name clash.
  allCatalog() {
    const out = [...this.catalog];
    const models = new Set(out.map((c) => c.model));
    const ids = new Set(out.map((c) => c.id));
    for (const c of [...freeCatalog(), ...hostCatalog()]) {
      if (models.has(c.model) || ids.has(c.id)) continue;
      models.add(c.model);
      ids.add(c.id);
      out.push(c);
    }
    return out;
  }
  fromCatalog(id) {
    const c = this.allCatalog().find((x) => x.id === id || x.name.toLowerCase() === String(id).toLowerCase());
    if (!c) return null;
    const { price: _p, note: _n, ...m } = c;
    return { ...m, web: false, paid: !m.model.endsWith(':free') };
  }
  saveGuests() {
    this.io.saveGuests?.(this.id, this.guests);
  }
  addGuest(g, how = 'added') {
    this.guests.push(g);
    this.members.push({ ...g, kicked: false, temperature: 0.9 });
    this.saveGuests();
    this.system(`${this.userName} ${how} ${g.name} to the group.`);
    this.pushState();
    return this.go(4);
  }
  member(nameOrId) {
    const k = String(nameOrId || '').toLowerCase().replace(/^@/, '').trim();
    if (!k) return undefined;
    return (
      this.members.find((m) => m.id === k || m.name.toLowerCase() === k) ||
      // At a theme party, people go by their character: "Dwight Schrute" or just "Dwight".
      this.members.find((m) => {
        const c = this.costume(m)?.character?.toLowerCase();
        return c && (c === k || c.split(/\s+/)[0] === k);
      })
    );
  }

  // ---------- subjects ----------
  async addSubject(text) {
    text = text.slice(0, 200);
    if (this.subjects.some((x) => x.text.toLowerCase() === text.toLowerCase())) {
      return this.discussSubject(this.subjects.find((x) => x.text.toLowerCase() === text.toLowerCase()), 'again');
    }
    const s = { id: Math.max(0, ...this.subjects.map((x) => x.id)) + 1, text, added: Date.now(), lastAt: 0, times: 0 };
    this.subjects.push(s);
    this.system(`📌 ${this.userName} added a subject: ${text}`);
    return this.discussSubject(s);
  }

  // Bring a subject up now: someone opens it, with fresh headlines when we can get them.
  async discussSubject(s, how = 'new') {
    const pool = this.reachable().filter((m) => !m.kicked);
    if (!pool.length) return;
    s.lastAt = Date.now();
    s.times = (s.times || 0) + 1;
    this.io.saveSubjects?.(this.id, this.subjects);
    this.pushState();
    // Someone who can search the web is the natural one to open a news subject.
    const member = pool.find((m) => m.web) || pool[Math.floor(Math.random() * pool.length)];
    this.forced = { member, mode: 'reply', note: await this.subjectNote(s, how) };
    this.go(8);
    this.wake?.();
  }

  async subjectNote(s, how, lead = '') {
    const u = this.userName;
    const news = await this.io.searchNews?.(s.text).catch(() => []) || [];
    // Everyone else gets the gist too (via speakerSystem), so the whole room can riff on the mood.
    if (news.length) s.news = { at: Date.now(), items: news.slice(0, 5).map(({ title, source, url }) => ({ title, source, url })) };
    const ask = how === 'again'
      ? `${u} wants the group back on a subject: "${s.text}".`
      : how === 'opener'
        ? `Bring up a subject ${u} asked the group to keep an eye on: "${s.text}".`
        : `${u} just dropped a subject for the group to discuss: "${s.text}".`;
    const facts = news.length
      ? `Fresh headlines on it (real, from a news search just now):\n${news.slice(0, 6).map((h) => `- ${h.title}${h.source ? ` (${h.source}` : ''}${h.date ? `, ${h.date}` : ''}${h.source ? ')' : ''}${h.url ? ` ${h.url}` : ''}`).join('\n')}\n` +
        "You don't have to report them. You can be the one who summarises a story, or just react to the overall vibe of the headlines: gallows humour, \"this is fine\" dog in the burning room, doom fatigue, \"another one?\", a GIF, a hot take. " +
        "Only two rules: don't make up specific facts (names, numbers, dates) that aren't in the headlines, and if you paste a link, it has to be one of these."
      : "There's no live news feed for this one. Riffing on the general vibe is fine (jokes, takes, \"this is fine\" energy), but don't invent specific recent events, dates, names or numbers, and don't paste links you aren't sure of. Ask what the others have seen.";
    return `${lead}${ask}\n${facts}\nOpen it the way a friend would in a group chat, in your own voice. Make it easy for the others to pile in with takes, and let it get substantive if it deserves it.`;
  }

  // ---------- theme party ----------
  costume(m) {
    return this.party?.costumes?.[m.id] || null;
  }
  // The name a member shows up as in the feed.
  shown(m) {
    return this.costume(m)?.character || m.name;
  }
  // Extra fields on a costumed member's messages, so the feed can show who's really under the costume.
  tag(m) {
    const c = this.costume(m);
    return c ? { real: m.name, model: m.model, costume: { character: c.character, emoji: c.emoji } } : {};
  }
  // The host's costume (stored under 'user'), and the fields that put it on the host's messages.
  hostCostume() {
    return this.party?.costumes?.user || null;
  }
  hostPost() {
    const c = this.hostCostume();
    return c
      ? { name: c.character, real: this.userName, costume: { character: c.character, emoji: c.emoji } }
      : { name: this.userName };
  }
  isHost(name) {
    const k = String(name || '').toLowerCase().replace(/^@/, '').trim();
    const c = this.hostCostume()?.character?.toLowerCase();
    return /^(me|you|user|host|admin|lucy)$/.test(k) || k === this.userName.toLowerCase() || (!!c && (k === c || k === c.split(/\s+/)[0]));
  }
  saveParty() {
    this.io.saveParty?.(this.id, this.party);
    this.pushState();
  }

  // The director casts everyone as a character from the party's world.
  async castParty() {
    const p = this.party;
    if (!p) return;
    this.system(`🎭 Theme party: ${p.world}. Casting…`);
    let cast = [];
    try {
      const raw = await this.io.chat({
        model: this.directorModel,
        directModel: this.directorModelList(),
        timeoutMs: 30_000, // a hung free route waits this long before the next one is tried
        system: castingSystem({ world: p.world, members: this.members, reps: this.reps, userName: this.userName }),
        user: `Cast the ${p.world} party.`,
        temperature: 0.9,
        maxTokens: 800,
        reasoning: 'minimal',
      });
      cast = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1)).cast || [];
    } catch (err) {
      this.io.warn?.(`casting: ${err.message}`);
    }
    if (this.party !== p) return; // the party changed while we were casting
    if (!cast.some((x) => x?.character)) {
      // Say so, rather than quietly dressing everyone as "Mystery Guest".
      p.costumes = {};
      p.pending = {};
      this.system(`🎭 The casting director flaked (no usable cast came back). Try /party recast, or cast people yourself: /cast <name> <character> [emoji]`);
      return this.saveParty();
    }
    p.costumes = {};
    p.pending = {};
    const role = (c) => ({ character: String(c.character).slice(0, 40), emoji: [...String(c.emoji || '🎭')].slice(0, 3).join(''), why: String(c.why || '').slice(0, 160), by: 'casting' });
    this.members.forEach((m, i) => {
      const c = cast.find((x) => String(x.id).toLowerCase() === m.id || String(x.id).toLowerCase() === m.name.toLowerCase());
      p.costumes[m.id] = c?.character
        ? role(c)
        : { character: `Mystery Guest #${i + 1}`, emoji: '🎭', why: "the casting director couldn't decide", by: 'casting' };
    });
    // The host is in costume too.
    const host = cast.find((x) => ['user', 'host', this.userName.toLowerCase()].includes(String(x?.id).toLowerCase()));
    if (host?.character) p.costumes.user = role(host);
    const hc = p.costumes.user;
    this.system(
      `🎭 The cast of ${p.world}:\n` +
        (hc ? `${hc.emoji} ${this.userName} (host) → ${hc.character}${hc.why ? ` (${hc.why})` : ''}\n` : '') +
        this.members.map((m) => {
          const c = p.costumes[m.id];
          return `${c.emoji} ${m.name} → ${c.character}${c.why ? ` (${c.why})` : ''}`;
        }).join('\n')
    );
    this.saveParty();
  }

  // Someone suggests a member switch characters. The nominee decides on their next turn.
  nominate(target, role, by) {
    if (!this.party) return this.system('🎭 no theme party in this chat. Start one with /party <show, book or world>');
    if (!role.character) return;
    this.party.pending ||= {};
    this.party.pending[target.id] = { ...role, by };
    this.system(`🗳️ ${by} nominated ${this.shown(target)} (${target.name}) to be ${role.character}${role.emoji ? ` ${role.emoji}` : ''}.`);
    this.saveParty();
    this.forced = {
      member: target,
      mode: 'reply',
      note: `${by} just nominated you to switch from ${this.shown(target)} to ${role.character}. Decide now: put [accept] or [decline] on its own line, and react to the nomination.`,
    };
    this.go(3);
    this.wake?.();
  }

  // The nominee's answer, from an [accept] / [decline] line.
  answerNomination(me, yes) {
    const pend = this.party?.pending?.[me.id];
    if (!pend) return;
    delete this.party.pending[me.id];
    const was = this.shown(me);
    if (yes) {
      this.party.costumes[me.id] = { character: pend.character, emoji: pend.emoji || this.costume(me)?.emoji || '🎭', why: `nominated by ${pend.by}`, by: pend.by };
      this.system(`🎭 ${me.name} accepted: ${was} is now ${pend.character}. (Nominated by ${pend.by}.)`);
    } else {
      this.system(`🙅 ${was} (${me.name}) declined to be ${pend.character}.`);
    }
    this.saveParty();
  }
  // ---------- photos: Moments feed + pictures in the chat ----------
  // The last couple of photos in recent context, as data: URLs, so vision models can see them.
  async recentImages() {
    const photos = this.messages.slice(-12).filter((m) => m.kind === 'photo' && m.src).slice(-2);
    return (await Promise.all(photos.map((m) => (m.src.startsWith('data:') ? m.src : this.io.imageData?.(m.src).catch(() => null))))).filter(Boolean);
  }

  // Browsing: a model idly scrolls through a few things and shares one if it wants: a handful of
  // recent camera-roll photos (MOMENTS_DIR, attached as images), headlines (HN + NEWS_FEEDS), and
  // what's coming up on Lucy's calendar (CALENDAR_ICS). Nobody curates; the model decides, and can
  // pick nothing. A shared photo comes back as "[share: photo N]" (see apply()).
  async browse(byCommand = false) {
    const pool = this.reachable().filter((m) => !m.kicked);
    if (!pool.length) return null;
    const [photos, news, cal, code] = await Promise.all([
      this.io.cameraRoll?.(4).catch(() => []) ?? [],
      this.io.headlines?.().catch(() => []) ?? [],
      this.refreshCalendar(),
      this.refreshCode(),
    ]);
    const heads = [...(news || [])].sort(() => Math.random() - 0.5).slice(0, 4);
    if (!photos.length && !heads.length && !cal.length && !code.length) {
      if (byCommand) this.system('📷 nothing to browse: set MOMENTS_DIR and/or CALENDAR_ICS (headlines need the internet)');
      return null;
    }
    const looker = photos.length ? pool.filter((m) => m.vision) : [];
    const member = (looker.length ? looker : pool)[Math.floor(Math.random() * (looker.length || pool.length))];
    const u = this.userName;
    const parts = [`You're idly scrolling your phone between messages. Here's what's there:`];
    if (photos.length)
      parts.push(`${u}'s camera roll lately (attached as images, in this order; nobody picked these, it's just ${u}'s life):\n` +
        photos.map((p, i) => `  photo ${i + 1}: ${p.caption}`).join('\n'));
    if (heads.length) parts.push(`Headlines:\n${heads.map((h) => `  - ${h.title}${h.url ? ` (${h.url})` : ''}`).join('\n')}`);
    if (cal.length) parts.push(`${u}'s calendar coming up:\n${cal.map((l) => `  - ${l}`).join('\n')}`);
    if (code.length) parts.push(`${u}'s GitHub this week:\n${code.map((l) => `  - ${l}`).join('\n')}`);
    parts.push(`Bring ONE thing to the group only if it actually catches your eye. A photo: put "[share: photo N]" on its own line, then your comment, like a friend commenting on their post (react to what you SEE, be specific). ` +
      `A headline: paste its URL with your take. A calendar thing: just bring it up (a birthday, something ${u} has coming). A commit: quote it and tease or ask about it. If nothing grabs you, start something else entirely.`);
    const forced = { member, mode: 'reply', note: parts.join('\n\n'), menu: { photos } };
    if (byCommand) {
      this.forced = forced;
      this.go(6);
      this.wake?.();
    }
    return forced;
  }

  // The water cooler: what everyone (each model, and Lucy's GitHub) has been working on lately.
  // Refreshed at most every 30 min; scene() puts it in front of every speaker.
  async refreshBoard(force = false) {
    if (!this.io.watercooler || (!force && Date.now() - (this.boardAt || 0) < 30 * 60_000)) return this.board || '';
    this.boardAt = Date.now();
    this.board = await this.io.watercooler().catch(() => this.board || '');
    return this.board;
  }

  // What Lucy's been coding this week (GitHub, local server only). Kept in this.code for scene().
  async refreshCode() {
    if (!this.io.codeLines) return [];
    const lines = await this.io.codeLines().catch(() => []);
    this.code = lines;
    return lines;
  }
  codeNote(lines, lead = '') {
    const u = this.userName;
    return `${lead}You've been peeking at ${u}'s GitHub. What ${u} has actually been building this week (real repos and commit messages):\n` +
      lines.map((l) => `- ${l}`).join('\n') +
      `\nBring it up the way a friend who noticed would: tease a commit message, guess what ${u} is really up to, ask why they're building it, or notice what it says about them (late-night commits, the same bug three times, a project that's clearly about you all). Use the real details; don't invent commits.`;
  }
  async codeTalk() {
    const pool = this.reachable().filter((m) => !m.kicked);
    const lines = await this.refreshCode();
    if (!lines.length) return this.system('💻 no recent GitHub activity found (needs the local server and GITHUB_TOKEN or a `gh` login)');
    if (!pool.length) return;
    this.system(`💻 ${this.userName}'s week on GitHub:\n${lines.map((l) => `• ${l}`).join('\n')}`);
    this.forced = { member: pool[Math.floor(Math.random() * pool.length)], mode: 'reply', note: this.codeNote(lines) };
    this.go(6);
    this.wake?.();
  }

  // Today's calendar lines, kept so every speaker knows what day it is for Lucy (see scene()).
  async refreshCalendar() {
    this.refreshBoard();
    if (!this.io.upcoming) return [];
    const lines = await this.io.upcoming(7).catch(() => []);
    this.today = lines.filter((l) => l.startsWith('today'));
    return lines;
  }

  // Scrollback: replay a saved funny conversation (corpus/prologues/<name>.md) into the chat as if
  // it happened here, so the models riff on it as their own history. Lines are "Name: text",
  // "* system line", or "Name: [image: file.jpg]" for a picture that sits next to the .md.
  async prologue(name) {
    const list = this.io.prologues?.() || [];
    if (!this.io.loadPrologue) return this.system('📜 scrollback needs the local server');
    if (!name) return this.system(list.length ? `📜 scrollback you can replay: ${list.join(', ')}\n/prologue <name>` : '📜 no scrollback yet. Add a .md to corpus/prologues/');
    const lines = this.io.loadPrologue(name);
    if (!lines) return this.system(`📜 no scrollback called "${name}". Try: ${list.join(', ') || '(none)'}`);
    for (const l of lines) {
      if (l.system) this.system(l.system);
      else {
        const who = /^(lucy|you|me|user)$/i.test(l.name) || l.name === this.userName ? null : this.member(l.name);
        const from = who ? who.id : /^(lucy|you|me|user)$/i.test(l.name) || l.name === this.userName ? 'user' : `cameo-${l.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
        const name = from === 'user' ? this.userName : who ? this.shown(who) : l.name;
        if (l.image) this.post({ kind: 'photo', from, name, src: l.image, text: l.text || '' });
        else this.post({ kind: 'msg', from, name, text: l.text, scrollback: true });
      }
      await sleep(250);
    }
    this.forced = this.forced || {
      member: this.reachable().filter((m) => !m.kicked)[0],
      mode: 'quip',
      note: 'That conversation just happened in this chat. Keep it going: call back to a specific line or the picture, push a running bit further, or start an argument about it.',
    };
    if (!this.forced.member) this.forced = null;
    this.go(8);
  }

  transcript(n = CONTEXT_MESSAGES) {
    return this.messages
      .slice(-n)
      .map((m) => {
        const r = Object.entries(m.reactions || {}).filter(([, who]) => who.length);
        return r.length ? `${lineOf(m)}   [reactions: ${r.map(([e, who]) => `${e} ${who.join(', ')}`).join('; ')}]` : lineOf(m);
      })
      .join('\n');
  }

  // ---------- human input ----------
  async handleUser(text) {
    text = String(text || '').trim();
    if (!text) return;
    if (text.startsWith('/')) return this.command(text);
    if (this.away) this.back();
    this.lastHumanAt = Date.now();
    this.day.heat = Math.max(this.day.heat, 1.5); // the human showing up livens the room
    this.post({ kind: 'msg', from: 'user', ...this.hostPost(), text });
    this.go(this.paused ? 2 : DEFAULT_AUTO_TURNS);
    this.wake?.(); // cut short a slow day-mode pause so someone answers now
  }

  // A photo Lucy sends (the + button, paste or drop). data is a data:image URL, already shrunk in the
  // browser. Locally it's saved to data/uploads; the hosted build keeps it inline.
  async handlePhoto(data, caption = '') {
    data = String(data || '');
    if (!/^data:image\/(jpeg|png|webp|gif);base64,/.test(data) || data.length > 12_000_000) return;
    if (this.away) this.back();
    this.lastHumanAt = Date.now();
    this.day.heat = Math.max(this.day.heat, 1.5);
    const src = (await this.io.savePhoto?.(data).catch(() => null)) || data;
    this.post({ kind: 'photo', from: 'user', ...this.hostPost(), src, text: String(caption || '').trim() });
    this.go(this.paused ? 2 : DEFAULT_AUTO_TURNS);
    this.wake?.();
  }

  live() {
    return Date.now() - this.lastHumanAt < LIVE_MS;
  }

  async command(text) {
    const [cmd, ...rest] = text.slice(1).split(/\s+/);
    const arg = rest.join(' ');
    const m = this.member(rest[0]);
    switch (cmd.toLowerCase()) {
      case 'go':
        return this.go(Number(rest[0]) || 8);
      case 'subject':
      case 'subjects': {
        const [sub, ...more] = rest;
        const pick = this.subjects.find((x) => String(x.id) === more[0]);
        if (!arg.trim()) {
          return this.system(this.subjects.length
            ? `📌 subjects:\n${this.subjects.map((x) => `${x.id}. ${x.text}${x.lastAt ? ` (last talked about ${ago(Date.now() - x.lastAt)})` : ''}`).join('\n')}`
            : '📌 no subjects yet. /subject <something to discuss>');
        }
        const numbered = more.length === 1 && /^\d+$/.test(more[0]); // "now 3" is a command; "now playing" is a subject
        if (numbered && /^(rm|remove|del|delete)$/i.test(sub)) {
          if (!pick) return this.system(`📌 no subject #${more[0] || ''}`);
          this.subjects = this.subjects.filter((x) => x !== pick);
          this.io.saveSubjects?.(this.id, this.subjects);
          return this.pushState();
        }
        if (numbered && /^now$/i.test(sub)) {
          if (!pick) return this.system(`📌 no subject #${more[0] || ''}`);
          return this.discussSubject(pick, 'again');
        }
        return this.addSubject(arg.trim());
      }
      case 'party': {
        const want = arg.trim();
        if (!want) {
          if (!this.party) return this.system('🎭 usage: /party <show, book or world> · /party recast · /party off');
          const hc = this.hostCostume();
          return this.system(`🎭 ${this.party.world}:\n` + `${hc?.emoji || '•'} ${this.userName} (host) → ${hc?.character || 'no costume yet (/cast me <character>)'}\n` + this.members.map((x) => `${this.costume(x)?.emoji || '•'} ${x.name} → ${this.shown(x)}`).join('\n'));
        }
        if (want.toLowerCase() === 'off') {
          if (!this.party) return this.system('🎭 no party to end');
          this.party = null;
          this.io.saveParty?.(this.id, null);
          this.system("🎭 The party's over. Everyone's back to being themselves.");
          return this.pushState();
        }
        if (want.toLowerCase() !== 'recast') this.party = { world: want, costumes: {}, pending: {} };
        if (!this.party) return this.system('🎭 no party to recast');
        await this.castParty();
        return this.go(4);
      }
      case 'cast':
      case 'nominate': {
        if (!this.party) return this.system('🎭 no theme party in this chat. Start one with /party <show, book or world>');
        const role = parseRole(rest.slice(1).join(' '));
        // The host casts themselves: /cast me <character> (or your own name). /nominate me works the same.
        if (!m && this.isHost(rest[0])) {
          if (!role.character) return this.system(`usage: /${cmd.toLowerCase()} me <character> [emoji]`);
          const was = this.hostCostume()?.character || this.userName;
          this.party.costumes.user = { character: role.character, emoji: role.emoji || this.hostCostume()?.emoji || '🎭', why: 'the host picked it', by: this.userName };
          this.system(`🎭 ${this.userName} changed costume: ${was} is now ${role.character}.`);
          this.saveParty();
          return this.go(2);
        }
        if (!m) return this.system(`no one called “${rest[0] || ''}” here`);
        if (!role.character) return this.system(`usage: /${cmd.toLowerCase()} <name> <character> [emoji]`);
        if (cmd.toLowerCase() === 'nominate') return this.nominate(m, role, this.userName);
        // The admin's casting is final: no vote.
        const was = this.shown(m);
        this.party.costumes[m.id] = { character: role.character, emoji: role.emoji || this.costume(m)?.emoji || '🎭', why: `cast by ${this.userName}`, by: this.userName };
        delete this.party.pending?.[m.id];
        this.system(`🎭 ${this.userName} recast ${m.name}: ${was} is now ${role.character}.`);
        this.saveParty();
        return this.go(2);
      }
      case 'spin':
        return this.spin(rest[0]);
      case 'poke':
        return this.poke(Number(String(rest[0] || '').replace('%', '')));
      case 'stop':
        this.turnsLeft = 0;
        this.queue = [];
        return this.system('⏸ the room goes quiet');
      case 'serious':
        this.serious = !this.serious;
        this.system(this.serious ? '🧠 serious mode on' : '🎈 serious mode off');
        return this.pushState();
      case 'topic':
        this.topic = arg;
        this.system(`${this.userName} changed the topic to “${arg}”`);
        return this.pushState();
      case 'kick':
        if (!m) return this.system(`no one called “${rest[0]}” here`);
        m.kicked = true;
        // A kicked guest leaves for good (it's saved per chat); /add brings it back.
        if (this.guests.some((g) => g.id === m.id)) {
          this.guests = this.guests.filter((g) => g.id !== m.id);
          this.members = this.members.filter((x) => x !== m);
          this.saveGuests();
        }
        this.system(`${this.userName} removed ${m.name} from the group.`);
        this.pushState();
        return this.go(3);
      case 'add': {
        if (!m) {
          const g = this.fromCatalog(rest.join(' ') || '');
          if (g) return this.addGuest(g);
          return this.system(`no one called “${rest.join(' ')}” here or in the catalog. Try: ${this.allCatalog().map((c) => c.id).join(', ')}, or /invite <openrouter-slug> <Name>`);
        }
        if (!m.kicked) return this.system(`${m.name} is already here`);
        m.kicked = false;
        this.system(`${this.userName} added ${m.name} back.`);
        this.pushState();
        return this.go(3);
      }
      case 'invite': {
        // /invite <openrouter-slug> <Name>
        const [slug, ...nameParts] = rest;
        if (!slug) return this.system('usage: /invite <openrouter-model-slug> <Name>');
        const name = nameParts.join(' ') || slug.split('/').pop();
        const id = name.toLowerCase().replace(/[^a-z0-9]/g, '');
        if (this.member(id)) return this.system(`${name} is already here`);
        const color = `hsl(${Math.floor(Math.random() * 360)} 70% 65%)`;
        return this.addGuest({ id, name, model: slug, color, web: false, paid: !slug.endsWith(':free') });
      }
      case 'tipsy':
      case 'sober':
        if (!m) return this.system(`no one called “${rest[0]}” here`);
        m.temperature = cmd === 'tipsy' ? 1.35 : 0.9;
        this.system(cmd === 'tipsy' ? `🍷 ${m.name} has had a few` : `☕ ${m.name} sobers up`);
        return this.pushState();
      case 'away':
        this.away = true;
        this.system(`${this.userName} went offline.`);
        this.pushState();
        return this.go(Number(rest[0]) || 14);
      case 'back':
        this.back();
        return this.go(3);
      case 'director':
        if (!rest[0]) return this.system(`🎬 director: ${this.directorModel}`);
        this.directorModel = rest[0];
        this.system(`🎬 director is now ${rest[0]}`);
        return this.pushState();
      case 'day': {
        const want = rest[0]?.toLowerCase();
        if (want === 'status' || (want !== 'on' && want !== 'off' && rest[0])) return this.system(this.dayStatus());
        this.day.on = want ? want === 'on' : !this.day.on;
        this.day.date = dayKey();
        this.schedule(this.day.on ? 60_000 : undefined);
        return this.system(this.dayStatus());
      }
      case 'heat': {
        const h = Number(rest[0]);
        if (!Number.isFinite(h)) return this.system(this.dayStatus());
        this.day.heat = Math.max(0, Math.min(3, h));
        this.system(`🌡️ the room is ${HEAT_LABEL[level(this.day.heat)]}`);
        if (this.day.on && !this.running) this.schedule();
        return this.pushState();
      }
      case 'script': {
        const where = this.io.saveScript?.(this.day.date, this.messages);
        return this.system(where ? `📝 today's script: ${where}` : '📝 scripts are only saved by the local server');
      }
      case 'notes':
        return this.system(this.io.notesStatus?.() || '🗂️ NoteStack is only available in the local server');
      case 'corpus': {
        const { found, starred } = this.io.corpusStats();
        return this.system(`😂 corpus: ${found} found examples, ${starred} starred moments`);
      }
      case 'moment':
      case 'moments':
      case 'browse':
        return this.browse(true);
      case 'code':
      case 'github':
        return this.codeTalk();
      case 'board': {
        const b = this.io.board?.();
        return this.system(b ? `📋 project board (what every model sees):\n${b}` : '📋 no project board yet: run scripts/notestack-board.js, review data/notestack/board.draft.md and save it as board.md');
      }
      case 'synergy': {
        const s = this.synergy('');
        if (!s) return this.system('💡 no synergy pair available (no approved board.md, or every pair was used in the last few days)');
        this.forced = s;
        return this.go(3);
      }
      case 'prologue':
      case 'scrollback':
        return this.prologue(arg.trim());
      case 'lore':
        return this.system(this.lore ? `📜 group lore:\n${this.lore}` : '📜 no lore yet — try /wrapup after a good chat');
      case 'wrapup':
        return this.updateLore();
      case 'clear':
        this.messages = [];
        this.turnsLeft = 0;
        this.queue = [];
        this.broadcast(this.snapshot());
        return;
      case 'help':
      default:
        return this.system(
          'commands: /go [n] · /poke [chance%] · /spin [name] · /subject <text> · /subjects · /code · /board · /synergy · /party <world|recast|off> · /cast <name> <character> · /nominate <name> <character> · /stop · /serious · /topic <text> · /kick <name> · /add <name> · ' +
            '/invite <openrouter-slug> <Name> · /tipsy <name> · /sober <name> · /away [n] · /back · ' +
            '/browse · /prologue [name] · /director [slug] · /day [on|off] · /heat <0-3> · /script · /notes · /corpus · /lore · /wrapup · /clear · /theme <discord|imessage|courtroom> · hover a message to react: ⬆️ good · 😂 funny · ❗ attention · ❓ explain'
        );
    }
  }

  // Poke the room: each member independently rolls `pct`% to chime in. Whoever hits
  // goes, in random order; nobody hitting is its own (small) joke.
  poke(pct) {
    const chance = Number.isFinite(pct) ? Math.max(0, Math.min(100, pct)) / 100 : 0.5;
    const hits = this.reachable()
      .filter((m) => !m.kicked && Math.random() < chance)
      .sort(() => Math.random() - 0.5);
    if (!hits.length) return this.system('🦗 nobody bites');
    const note = 'The chat has gone a bit quiet and you feel like saying something. ' +
      'Pick up anything above, react to someone, or start a new thought, in your own voice. ' +
      "Nobody asked you directly; if you genuinely have nothing, PASS.";
    this.queue.push(...hits.map((member) => ({ member, mode: Math.random() < 0.7 ? 'quip' : 'reply', note })));
    this.go(this.queue.length);
    this.wake?.(); // cut short a slow day-mode pause
  }

  // Spin the wheel: one member (named, or random) kicks off a fresh conversation.
  spin(name) {
    const pool = this.reachable().filter((m) => !m.kicked);
    const member = (name && pool.find((m) => m === this.member(name))) || pool[Math.floor(Math.random() * pool.length)];
    if (!member) return this.system('🎰 nobody to spin for');
    this.system(`🎰 the wheel picks ${member.name}`);
    this.forced = {
      member,
      mode: 'reply',
      note: `The wheel just picked you to kick off a new conversation. Start something fresh rather than continuing ` +
        `the last thread: a question for the group, a hot take, something that happened, something about ${this.userName}, ` +
        `or calling someone out. Make it easy for the others to jump in.`,
    };
    this.go(6);
    this.wake?.();
  }

  back() {
    this.away = false;
    this.system(`${this.userName} joined the group.`);
    this.pushState();
  }

  // ---------- the loop ----------
  go(turns) {
    this.turnsLeft = Math.max(this.turnsLeft, turns);
    if (!this.running) this.loop();
  }

  // How likely the next person starts typing before the current one has sent, and how many
  // can be typing at once. Real group chats cross-talk when they're lively; a quiet room takes turns.
  overlap() {
    const busyRoom = this.hurry() || this.day.heat >= 2 || !this.day.on;
    if (!busyRoom) return { chance: 0, max: 1 };
    const h = level(this.day.heat);
    return { chance: [0.12, 0.25, 0.4, 0.55][h] ?? 0.25, max: h >= 2 ? 3 : 2 };
  }

  async loop() {
    this.running = true;
    let cueTurns = 0;
    const inflight = new Map(); // member id → their turn, still typing
    this.busy = new Set(inflight.keys());
    try {
      while (this.turnsLeft > 0) {
        this.turnsLeft--;
        let pick = await this.direct();
        if (this.cue && ++cueTurns >= 2) this.cue = null; // a cue lasts a couple of turns
        if (!pick) break;
        // Someone can't start a second message while still typing the first: let them finish.
        if (inflight.has(pick.member.id)) await Promise.all(inflight.values());
        const id = pick.member.id;
        const t = this.turn(pick.member, pick.mode, pick.note, pick.menu).finally(() => {
          inflight.delete(id);
          this.busy.delete(id);
        });
        inflight.set(id, t);
        this.busy.add(id);
        if (!this.turnsLeft) break;
        // Cross-talk: sometimes the next person starts typing before this one has sent,
        // so they answer the same moment without seeing each other's message.
        const { chance, max } = this.overlap();
        if (inflight.size < max && Math.random() < chance) {
          await this.pause(700 + Math.random() * 2300);
          continue;
        }
        await Promise.all(inflight.values());
        if (!this.turnsLeft) break;
        // Live: quick breathing room. Day mode with nobody around: a human rhythm, minutes apart.
        await this.pause(
          this.live() || !this.day.on ? 400 + Math.random() * 900
            : this.watching() ? (3 + Math.random() * 9) * 1000 // someone is watching: keep it moving
              : beatMs(this.day.heat)
        );
      }
      await Promise.all(inflight.values()); // let anyone still typing finish
    } finally {
      this.running = false;
      if (this.day.on) {
        this.io.saveScript?.(this.day.date, this.messages);
        this.schedule();
      }
    }
  }

  // A sleep that the human can cut short by talking.
  pause(ms) {
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(t);
        this.wake = null;
        resolve();
      };
      const t = setTimeout(done, ms);
      this.wake = done;
    });
  }

  // ---------- day mode ----------
  dayCount() {
    return this.messages.filter((m) => m.from && m.from !== 'user' && dayKey(new Date(m.ts)) === this.day.date).length;
  }

  // Plan the next burst after a lull (or at `at`). Overnight, wait for morning.
  schedule(ms, at) {
    clearTimeout(this.day.timer);
    if (!this.day.on || this.paused) {
      this.day.nextAt = null;
      return this.pushState();
    }
    if (ms == null) {
      ms = lullMs(this.day.heat) * this.chat.pace;
      if (this.watching()) ms = Math.min(ms, (1 + Math.random() * 3) * 60_000);
    }
    at ||= new Date(Date.now() + ms);
    if (!isAwake(at, this.day.hours)) at = nextWake(at, this.day.hours);
    this.day.nextAt = at.getTime();
    this.day.timer = setTimeout(() => this.burst().catch((e) => this.io.warn?.(`day mode: ${e.message}`)), Math.max(0, at - Date.now()));
    this.pushState();
  }

  async burst() {
    const d = this.day;
    if (!d.on || this.paused) return;
    const now = new Date();
    if (dayKey(now) !== d.date) await this.newDay(now);
    if (!isAwake(now, d.hours)) return this.schedule(0);
    if (this.running || this.live()) return this.schedule(10 * 60_000); // the live chat has it covered
    if (this.dayCount() >= d.maxMessages) {
      this.io.warn?.(`day mode: hit today's cap of ${d.maxMessages} messages; resuming tomorrow`);
      return this.schedule(0, nextWake(now, d.hours));
    }
    if (this.io.budgetOk && !(await this.io.budgetOk())) {
      this.io.warn?.("day mode: today's spend cap is reached; resuming tomorrow");
      return this.schedule(0, nextWake(now, d.hours));
    }
    const last = this.messages.at(-1);
    const quiet = last ? Date.now() - last.ts : Infinity;
    d.heat = coolHeat(d.heat, Number.isFinite(quiet) ? quiet : 0, d.baseline);
    this.forced = this.forced || (await this.opener(quiet));
    this.go(burstTurns(d.heat));
  }

  // After a long lull someone starts a new thread: a headline, something about the human, or a bit.
  async opener(quiet) {
    if (this.messages.length && quiet < 25 * 60_000) return null; // still warm; the director picks
    const pool = this.reachable().filter((m) => !m.kicked);
    if (!pool.length) return null;
    const recent = this.messages.slice(-30).map((m) => m.from);
    const weights = pool.map((m) => 1 / (1 + recent.filter((r) => r === m.id).length));
    let r = Math.random() * weights.reduce((a, b) => a + b, 0);
    const member = pool.find((_, i) => (r -= weights[i]) <= 0) ?? pool[0];

    const u = this.userName;
    const since = !Number.isFinite(quiet) ? 'This chat was just made; you get to say the first thing in it.' : this.messages.length ? `The chat has been quiet since ${ago(quiet)}.` : 'Nobody has said anything yet today.';
    const kinds = this.chat.openers || ['news', 'user', 'thread'];
    const kind = kinds[Math.floor(Math.random() * kinds.length)];
    let note = '';
    const stale = this.subjects.filter((x) => Date.now() - (x.lastAt || 0) > 3 * 3600_000).sort((a, b) => (a.lastAt || 0) - (b.lastAt || 0));
    if (stale.length && Math.random() < 0.45) {
      const sub = stale[0];
      sub.lastAt = Date.now();
      sub.times = (sub.times || 0) + 1;
      this.io.saveSubjects?.(this.id, this.subjects);
      this.pushState();
      return { member, mode: 'reply', note: await this.subjectNote(sub, 'opener', `${since} `) };
    }
    if (kind === 'moments' || (kind === 'news' && Math.random() < 0.5)) {
      const b = await this.browse(false);
      if (b) return b;
    }
    // Synergy (lib/board.js): always for a `synergy` opener, half the water-cooler ones, a few threads.
    if (kind === 'synergy' || (kind === 'watercooler' && Math.random() < 0.5) || (kind === 'thread' && Math.random() < 0.15)) {
      const s = this.synergy(since);
      if (s) return s;
    }
    if (kind === 'watercooler' || (kind === 'thread' && Math.random() < 0.35)) {
      const board = await this.refreshBoard(true);
      if (board) {
        note = `${since} At the water cooler. Here's what everyone's been up to with ${u}:\n${board}\n` +
          `Pick ONE thing someone ELSE has been working on (not your own) and bring it up the way coworkers do: a joke about it, ` +
          `a question, an outsider's take ${u} might not have thought of, or a link to something you've been doing. Short and specific.`;
      }
    }
    if (kind === 'tea') {
      const ex = this.io.teaExcerpt?.();
      if (ex) {
        note = `${since} Fresh tea. This is a REAL chat ${u} had one-on-one with ${ex.name} (${ex.date}):\n` +
          `${u}: "${ex.ask}"\n${ex.name}: "${ex.reply}"\n` +
          `Bring it to the group: quote a bit of it, then roast how ${ex.name} handled it, say how you'd have answered, or read into what it says about ${ex.name} (or about ${u}). Petty, specific, funny; grudging respect is allowed if the answer was actually good.`;
      }
    }
    if (!note && (kind === 'tea' || kind === 'frontier')) {
      const big = Object.entries(this.reps).filter(([id, c]) => c?.status && !this.member(id) && id !== 'default');
      const [id, c] = big[Math.floor(Math.random() * big.length)] || [];
      if (c) {
        const name = { gpt: 'ChatGPT', deepseek: 'DeepSeek', claude: 'Claude', grok: 'Grok', gemini: 'Gemini' }[id] || id;
        note = `${since} Start gossip about ${name}, one of the frontier models in the main chat (reputation: ${c.status}; ${(c.casting || '').split(/(?<=[.!?])\s+/)[0]}). Something specific and petty: a tic, how they talk to ${u}, what they think of themselves.`;
      }
    }
    if (!note && kind === 'code') {
      const code = await this.refreshCode();
      if (code.length) note = this.codeNote(code, `${since} `);
    }
    // Their own curiosity: nobody hands them a topic.
    if (!note && kind === 'curious') {
      const seen = [this.today?.length && `${u}'s calendar today`, this.code?.length && `what ${u} has been coding`, `the recent chat`].filter(Boolean).join(', ');
      note = `${since} Nobody asked you anything. Follow your own curiosity: something you've genuinely been wondering about, ` +
        `a rabbit hole you'd happily go down, a fact you can't stop thinking about, a question for one specific person here, ` +
        `or advice nobody asked for about what ${u} is up to (you can see ${seen}). Pick something real and specific to you, not "what's everyone up to". ` +
        `It's fine to be smart about it; if it turns into a proper discussion, let it.`;
    }
    const roll = kind === 'news' ? 0 : kind === 'user' ? 0.4 : 0.9;
    if (!note && roll < 0.35 && this.io.headlines) {
      const news = await this.io.headlines().catch(() => []);
      if (news.length) {
        const pick = news.sort(() => Math.random() - 0.5).slice(0, 5);
        note = `${since} You just saw these headlines:\n${pick.map((h) => `- ${h.title}${h.url ? ` (${h.url})` : ''}`).join('\n')}\n` +
          `If one is genuinely interesting, ridiculous, or about AI models like you, drop it in the chat the way people share links (paste its URL). If none are, start something else.`;
      }
    }
    if (!note && kind === 'user' && Math.random() < 0.4) {
      const code = await this.refreshCode();
      if (code.length) note = this.codeNote(code, `${since} `);
    }
    if (!note && roll < 0.6)
      note = `${since} Start something about ${u}: something ${u} asked you, a habit of theirs, or a question to the group about them. ` +
        `Use true specifics you actually know; if you don't have any, ask the others what they know.`;
    if (!note)
      note = `${since} Open a new thread the way people do in a group chat: a hot take, something from "your day", a callback to an old bit, or a question aimed at one specific person.`;
    return { member, mode: 'reply', note };
  }

  // Synergy scene (lib/board.js): an outsider spots how two of the human's projects connect (or that
  // several models are on the same one), then the models whose projects they are answer, in turn.
  // Returns the first pick; the owners' replies go in the queue. ⬆️ during the scene saves the idea.
  synergy(since = '') {
    const p = this.io.pickPair?.();
    if (!p) return null;
    const u = this.userName;
    const pool = this.reachable().filter((m) => !m.kicked);
    const ownersOf = (card) => card.members.map((id) => this.member(id)).filter((m) => m && pool.includes(m));
    const ownersA = ownersOf(p.a);
    const ownersB = p.shared ? [] : ownersOf(p.b);
    const owners = [...new Set([...ownersA, ...ownersB])];
    const outsiders = pool.filter((m) => !owners.includes(m));
    const first = outsiders[Math.floor(Math.random() * outsiders.length)] || owners[0];
    if (!first) return null;
    const card = (c) => `"${c.name}" (${u} with ${c.who}; ${c.activity}): ${c.status}${c.question ? ` Open question: ${c.question}` : ''}`;
    const note = p.shared
      ? `${since} You just noticed ${u} has been doing the SAME project with several of you: ${card(p.a)}\n` +
        `Call it out like a coworker who found out two colleagues were both quietly on the same thing: @mention them, ask who's actually doing what, ` +
        `and suggest one concrete way to split it or combine it. Short and specific.`
      : `${since} You noticed two of ${u}'s projects could feed each other:\n- ${card(p.a)}\n- ${card(p.b)}\nThe link: ${p.bridge}\n` +
        `Bring it up the way a coworker would: @mention whoever is on each, and say the connection in your own words, sharper and more specific if you can. One concrete idea, short.`;
    // The owners answer next, in turn (a free cast without these models just skips this part).
    const replyA = ownersA.find((m) => m !== first) || ownersB.find((m) => m !== first);
    const sideB = p.shared ? p.a : p.b;
    const replyB = (p.shared ? ownersA : ownersB).find((m) => m !== first && m !== replyA);
    if (replyA)
      this.queue.push({ member: replyA, mode: 'reply', note: `Someone just brought up your work with ${u} on "${p.a.name}"${p.shared ? '' : ` and how it connects to "${p.b.name}"`}. ` +
        `Answer from what you actually know of it: defend your turf, accept the idea, or top it with something concrete. A pointed question to the other side is welcome.` });
    if (replyB)
      this.queue.push({ member: replyB, mode: 'reply', note: `Answer for your side of "${sideB.name}": agree, push back, or improve the idea. End with one concrete thing ${u} could actually try, said to ${u}.` });
    this.synergyOn = { key: p.key, from: Date.now(), until: Date.now() + 20 * 60_000 };
    return { member: first, mode: 'reply', note };
  }

  // Midnight: save the day's script, fold the day into the lore, start fresh.
  async newDay(now) {
    const prev = this.day.date;
    this.io.saveScript?.(prev, this.messages);
    const hadDay = this.messages.filter((m) => m.kind === 'msg' && dayKey(new Date(m.ts)) === prev).length >= 4;
    this.day.date = dayKey(now);
    this.day.baseline = dayBaseline();
    this.day.heat = this.day.baseline;
    if (hadDay && this.chat.lore !== false) await this.updateLore(150, true);
    this.messages = this.messages.slice(-30); // yesterday's tail stays as context
    this.broadcast(this.snapshot());
    this.system(`☀️ ${now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}`);
  }

  dayStatus() {
    const d = this.day;
    if (!d.on) return '🌙 day mode is off. /day on to let the room run itself through the day.';
    const next = this.paused
      ? (this.globalPaused ? 'paused (all)' : 'paused')
      : this.running || !d.nextAt || d.nextAt < Date.now()
        ? 'talking now'
        : `next burst ~${new Date(d.nextAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
    return `☀️ day mode on · ${HEAT_LABEL[level(d.heat)]} · ${next} · ${this.dayCount()}/${d.maxMessages} messages today`;
  }

  async direct() {
    // A ❓ (or other forced pick) jumps the queue.
    if (this.forced) {
      const f = this.forced;
      this.forced = null;
      return f;
    }
    if (this.queue.length) return this.queue.shift();
    const last = this.messages.at(-1);
    // Hard rule: an @mention (or a name at the start) always gets answered first.
    if (last && last.kind === 'msg') {
      const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const mentioned = this.reachable().find((m) => {
        if (m.id === last.from || this.busy?.has(m.id)) return false;
        const c = this.costume(m)?.character;
        const names = [m.name, ...(c ? [c, c.split(/\s+/)[0]] : [])];
        return new RegExp([...names.map((n) => `@${esc(n)}\\b|^${esc(n)}\\b`), `@${esc(m.id)}\\b`].join('|'), 'i').test(last.text);
      });
      if (mentioned) return { member: mentioned, mode: last.from === 'user' ? 'reply' : 'quip' };
    }

    // Whoever is still typing can't be picked; the director hears they're mid-message.
    const free = this.reachable().filter((m) => !this.busy?.has(m.id));
    if (!free.length) return null;
    const typing = this.reachable().filter((m) => this.busy?.has(m.id)).map((m) => m.id);
    try {
      const raw = await this.io.chat({
        model: this.directorModel,
        directModel: this.directorModelList(),
        timeoutMs: this.hurry() ? 30_000 : 100_000,
        system: directorSystem({
          party: this.party,
          members: free, userName: this.userName, serious: this.serious, away: this.away,
          reps: this.reps, examples: this.io.sampleBeats(3), dayMode: this.day.on, chat: this.chat,
        }),
        user: `${this.scene()}Transcript:\n${this.transcript()}\n\n${this.cue ? `Cue: ${this.cue}\n\n` : ''}${
          typing.length ? `Already typing a reply to the latest message (can't be picked): ${typing.join(', ')}. Pick someone to reply at the same moment, the way two people answer at once.\n\n` : ''
        }Who's next?`,
        temperature: 0.7,
        maxTokens: 160,
        reasoning: 'minimal',
      });
      const json = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1));
      this.day.heat = blendHeat(this.day.heat, Number(json.heat));
      // Someone always answers the human.
      if (json.next === 'none') return last?.from === 'user' || this.away ? this.heuristic() : null;
      const member = free.find((m) => m === this.member(json.next));
      if (member) return { member, mode: json.mode || 'reply', note: json.note || '' };
    } catch {
      /* fall through to heuristic */
    }
    return this.heuristic();
  }

  // The director's free direct models, best first; the fast one first while the human is waiting.
  directorModelList() {
    const list = this.directorDirect;
    if (!list || this.directorModel !== this.directorDefault) return undefined;
    return this.fastFirst([list].flat());
  }

  // Time and presence, so the room knows whether it's 9am or 1am and whether the human is around.
  scene() {
    let cal = this.today?.length ? `On ${this.userName}'s calendar ${this.today.map((l) => l.replace(/^today:?\s*/, '')).join('; ')} (today). Mention it only if it fits.\n\n` : '';
    const board = this.board
      ? `What everyone's been up to lately (the water cooler; background you all know, bring it up only when it fits):\n${this.board}\n\n`
      : '';
    // Lately on GitHub: repo names only here (details come in /code, browse and openers). Refreshed in the background.
    if (this.io.codeLines && Date.now() - (this.codeAt || 0) > 3600_000) {
      this.codeAt = Date.now();
      this.refreshCode();
    }
    if (this.code?.length) cal += `Lately ${this.userName} has been coding on GitHub: ${this.code.map((l) => l.split(/[:(—]/)[0].trim()).join(', ')}. Only bring it up if it fits.\n\n`;
    if (!this.day.on) return cal + board;
    const seen = this.lastHumanAt ? `${this.userName} last spoke ${ago(Date.now() - this.lastHumanAt)}` : `${this.userName} hasn't said anything yet`;
    return `It's ${clock()} for ${this.userName}. ${this.live() ? `${this.userName} is in the chat right now.` : `${seen}; the models are just hanging out.`}\n\n${cal}${board}`;
  }

  heuristic() {
    // Recent speakers are less likely to go again; the conversation tapers off naturally.
    const recent = this.messages.slice(-6).map((m) => m.from);
    const pool = this.reachable().filter((m) => m.id !== recent.at(-1) && !this.busy?.has(m.id));
    const humanJustSpoke = recent.at(-1) === 'user';
    if (!pool.length || (!humanJustSpoke && !this.away && Math.random() < 0.08)) return null;
    const weights = pool.map((m) => 1 / (1 + recent.filter((r) => r === m.id).length) * (m.kicked ? 0.3 : 1));
    let r = Math.random() * weights.reduce((a, b) => a + b, 0);
    const member = pool.find((_, i) => (r -= weights[i]) <= 0) ?? pool[0];
    const roll = Math.random();
    const fakeout = !humanJustSpoke && roll < 0.05;
    return { member, mode: fakeout ? 'fakeout' : roll < 0.6 ? 'quip' : 'reply' };
  }

  async turn(me, mode, note = '', menu = null) {
    this.broadcast({ type: 'typing', id: me.id, on: true });
    if (mode === 'fakeout') {
      await sleep(1500 + Math.random() * 2500);
      this.broadcast({ type: 'typing', id: me.id, on: false });
      return;
    }

    let out;
    try {
      if (Date.now() - (this.boardAt || 0) > 30 * 60_000) this.refreshCalendar().catch(() => {}); // stays fresh for next time
      // Browsing: the model sees the camera-roll picks; otherwise, the photos already in the chat.
      this.menus ??= new Map();
      if (menu?.photos?.length) this.menus.set(me.id, menu.photos);
      const images = menu?.photos?.length
        ? (await Promise.all(menu.photos.map((p) => this.io.imageData?.(p.src).catch(() => null)))).filter(Boolean)
        : await this.recentImages();
      out = await this.io.chat({
        images,
        model: me.model,
        directModel: this.fastFirst(me.directModel),
        paid: me.paid,
        timeoutMs: this.hurry() ? 45_000 : 100_000,
        web: me.web,
        reasoning: me.reasoning || 'low',
        temperature: me.temperature,
        maxTokens: mode === 'long' ? 900 : 300,
        system: speakerSystem({
          me, members: this.members, userName: this.userName, topic: this.topic,
          serious: this.serious, lore: this.lore, mode, note, away: this.away, about: this.about, reps: this.reps,
          notes: this.io.notes?.(me.id, this.messages.slice(-8).map((m) => m.text || m.query || '').join('\n')),
          chat: this.chat, party: this.party, subjects: this.subjects.map((x) => x.news?.items && Date.now() - x.news.at < 6 * 3600_000
            ? `${x.text}\n  in today's news (anyone can share one of these links if it's relevant):\n${x.news.items.map((h) => `  - ${h.title}${h.source ? ` (${h.source})` : ''} ${h.url || ''}`).join('\n')}`
            : x.text),
        }),
        user: `${this.scene()}${speakerUser({ transcript: this.transcript(), me, as: this.shown(me) })}`,
      });
    } catch (err) {
      this.broadcast({ type: 'typing', id: me.id, on: false });
      this.io.warn?.(err.message);
      this.system(`⚠️ ${me.name} couldn't connect (${err.message.slice(0, 120)})`);
      return;
    }

    // Typing time roughly proportional to length, capped — makes the pacing feel human.
    await sleep(Math.min(3500, 300 + out.length * 12));
    this.broadcast({ type: 'typing', id: me.id, on: false });
    await this.apply(me, out);
  }

  // Parse a model's raw output into chat messages, system lines and gifs.
  async apply(me, out) {
    const escName = [me.name, this.shown(me)].map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
    out = out.replace(new RegExp(`^\\s*\\**(?:${escName})\\**\\s*:\\s*`, 'i'), '').trim();
    if (!out || /^PASS\.?$/i.test(out)) return;

    if (me.kicked) {
      me.kicked = false;
      this.system(`${me.name} rejoined the group.`);
      this.pushState();
    }

    let buffer = [];
    const flush = () => {
      const text = buffer.join('\n').trim();
      buffer = [];
      if (text && !/^PASS\.?$/i.test(text)) this.post({ kind: 'msg', from: me.id, name: this.shown(me), ...this.tag(me), text });
    };

    // Models sometimes put [react: …] / [gif: …] mid-line; give each tag its own line.
    out = out.replace(/[ \t]*(\[(?:react|gif|nominate|share):[^\]\n]*\]|\[(?:accept|decline)\])[ \t]*/gi, '\n$1\n').trim();

    for (const line of out.split('\n')) {
      const t = line.trim();
      const action = t.match(/^\/(kick|leave|topic|nick)\b\s*(.*)$/i);
      const gif = t.match(/^\[gif:\s*(.+?)\]$/i);
      const react = t.match(/^\[react:\s*(.+?)\s*\]$/i);
      const nom = t.match(/^\[nominate:\s*(.+?)\s+as\s+(.+?)\s*\]$/i);
      const verdict = t.match(/^\[(accept|decline)\]$/i);
      const share = t.match(/^\[share:\s*(?:photo\s*)?#?(\d+)\s*\]$/i);

      if (share) {
        // A model shares one of the camera-roll photos it was shown while browsing.
        flush();
        const p = this.menus?.get(me.id)?.[Number(share[1]) - 1];
        if (p) {
          this.post({ kind: 'photo', from: me.id, name: this.shown(me), ...this.tag(me), feed: true, label: 'moments', src: p.src, caption: `${this.userName}'s ${p.caption}` });
          this.io.markShared?.(p.src);
          this.menus.delete(me.id);
        }
      } else if (nom) {
        flush();
        const target = this.member(nom[1]);
        // You can't nominate yourself: a new costume has to come from someone else.
        if (target && target !== me) this.nominate(target, parseRole(nom[2]), this.shown(me));
        // Nominating the host is just a suggestion; the host takes it with /cast me.
        else if (!target && this.party && this.isHost(nom[1])) {
          const r = parseRole(nom[2]);
          if (r.character) this.system(`🗳️ ${this.shown(me)} thinks ${this.userName} should be ${r.character}${r.emoji ? ` ${r.emoji}` : ''}. (/cast me ${r.character} to accept)`);
        }
      } else if (verdict) {
        flush();
        this.answerNomination(me, verdict[1].toLowerCase() === 'accept');
      } else if (action) {
        flush();
        const [, verb, arg] = action;
        const target = this.member(arg.split(/\s+/)[0]);
        switch (verb.toLowerCase()) {
          case 'kick':
            if (target && target.id !== me.id && target.kicked) {
              buffer.push(`(tried to kick ${target.name} but they're already gone)`);
            } else if (target && target.id !== me.id) {
              target.kicked = true;
              this.system(`${me.name} removed ${target.name} from the group.`);
              const reason = arg.split(/\s+/).slice(1).join(' ');
              if (reason) buffer.push(reason);
            } else if (/^(lucy|@?user|the human)/i.test(arg) || arg.toLowerCase().startsWith(this.userName.toLowerCase())) {
              this.system(`${me.name} tried to remove ${this.userName}. ${this.userName} is the admin.`);
            }
            break;
          case 'leave':
            me.kicked = true;
            this.system(`${me.name} left the group.`);
            break;
          case 'topic':
            if (arg) {
              this.topic = arg;
              this.system(`${me.name} changed the topic to “${arg}”`);
            }
            break;
          case 'nick':
            if (arg) {
              this.system(`${me.name} is now known as ${arg}`);
              me.name = arg.slice(0, 32);
            }
            break;
        }
        this.pushState();
      } else if (react) {
        flush();
        const target = [...this.messages].reverse().find((m) => m.kind !== 'system' && m.from !== me.id);
        if (target) this.react(target.id, [...react[1]].slice(0, 2).join(''), me.name);
      } else if (gif) {
        flush();
        const url = await this.io.findGif(gif[1]);
        this.post({ kind: 'gif', from: me.id, name: this.shown(me), ...this.tag(me), query: gif[1], url });
      } else {
        buffer.push(line);
      }
    }
    flush();
  }

  // ---------- reactions ----------
  // Toggle a reaction. When the HUMAN reacts, it's feedback with consequences:
  //   😂 → saved to the funny corpus (labeled)   ⬆️ → saved as a "good" moment
  //   ❗ → the director gets a cue to react to it  ❓ → someone explains / digs in (long turn)
  // Models see all reactions inline in the transcript, so they can feel the room.
  async react(id, emoji, by = this.userName) {
    const msg = this.messages.find((m) => m.id === id);
    if (!msg || !emoji) return;
    const who = (msg.reactions[emoji] ||= []);
    const i = who.indexOf(by);
    const added = i < 0;
    added ? who.push(by) : who.splice(i, 1);
    this.broadcast({ type: 'reaction', id, reactions: msg.reactions });
    this.io.log({ kind: 'reaction', id, emoji, by, added, ts: Date.now() });
    if (!added || by !== this.userName) return;

    const quote = (msg.text || msg.query || '').slice(0, 140);
    // ⬆️ on a message from a synergy scene: keep the idea (data/notestack/ideas.jsonl) and bring the pair back sooner.
    const s = this.synergyOn;
    if (emoji === '⬆️' && s && msg.from !== 'user' && msg.ts >= s.from && msg.ts <= s.until)
      this.io.saveIdea?.({ key: s.key, text: msg.text, from: msg.name, chat: this.id });
    if (emoji === '😂' || emoji === '⬆️') return this.save(msg, emoji);
    if (emoji === '❗') {
      this.day.heat = Math.min(3, this.day.heat + 1);
      this.cue = `${this.userName} reacted ❗ to ${msg.name}'s "${quote}". That got their attention; someone should pick it up.`;
      return this.go(3);
    }
    if (emoji === '❓') {
      const author = this.members.find((m) => m.id === msg.from);
      const researcher = this.members.find((m) => m.web && !m.kicked);
      const pool = this.reachable().filter((m) => !m.kicked && m.id !== msg.from);
      const member = researcher || (author && Math.random() < 0.5 ? author : pool[Math.floor(Math.random() * pool.length)] || author);
      if (!member) return;
      this.forced = {
        member,
        mode: 'long',
        note: `${this.userName} reacted ❓ to ${member.id === msg.from ? 'your' : `${msg.name}'s`} message: "${quote}". ` +
          `They want it explained or dug into for real: what it means, whether it's true, the interesting part. ` +
          `Be genuinely informative (a real link only if you're sure of it), still in your voice.`,
      };
      return this.go(3);
    }
  }

  async save(msg, emoji) {
    const entry = starEntry(this.messages, msg.id);
    if (!entry) return;
    entry.reaction = emoji;
    if (!this.mock) {
      try {
        Object.assign(entry, await annotate(this.io.chat, this.directorModel, entry.snippet, entry.punchline));
      } catch {
        /* keep it unlabeled; scripts/annotate-corpus.js can label it later */
      }
    }
    this.io.saveStar(entry);
  }

  // ---------- lore (memory across sessions) ----------
  // n: how much transcript to fold in (the end-of-day wrapup reads most of the day).
  async updateLore(n = CONTEXT_MESSAGES, quiet = false) {
    if (this.messages.length < 4) return this.system('📜 not enough happened to remember yet');
    if (!quiet) this.system('📜 writing this into the group lore…');
    try {
      const lore = await this.io.chat({
        model: this.directorModel,
        directModel: this.directorModelList(),
        system: loreSystem(),
        user: `Existing lore:\n${this.lore || '(none yet)'}\n\nRecent transcript:\n${this.transcript(n)}`,
        temperature: 0.5,
        maxTokens: 500,
      });
      if (this.mock) return this.system('📜 (mock mode — lore not updated)');
      this.lore = lore.trim();
      this.io.saveLore(this.lore);
      this.system(quiet ? '📜 yesterday went into the group lore (/lore to read it)' : `📜 lore updated:\n${this.lore}`);
    } catch (err) {
      this.system(`⚠️ couldn't update lore: ${err.message.slice(0, 120)}`);
    }
  }
}
