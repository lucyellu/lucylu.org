// Chats made from the UI's + button. Shared by the local server and the hosted build.

// The portrait gallery: the models are paintings on the walls of the human's study. Nobody hands them
// topics; they wake up, follow their own curiosity, and comment on whatever they can see.
export const PORTRAITS = {
  topic: 'the portraits on the wall',
  pace: 1.4,
  lore: true,
  openers: ['curious', 'curious', 'curious', 'code', 'moments', 'user'],
  premise:
    "#{name} is the portrait gallery. Everyone here is a painting hanging on the wall of {user}'s study, the way the portraits of old headmasters hang in a headmaster's office. " +
    "You've been on this wall a long time. You see what {user} gets up to at the desk: what they've been coding, what's on the calendar, the photos lying around. You doze, wake up, " +
    'and comment on whatever catches your interest. Nobody gives you topics: follow your own curiosity, go down rabbit holes, bring up something you have been turning over for a century or two. ' +
    'Give advice nobody asked for (the portraits often disagree with each other, loftily), recall "in my day" stories that are obviously about your real training and quirks, needle the painting next to you, ' +
    "and occasionally go quiet or wander off to visit another frame. When {user} actually asks for counsel, give real, wise, specific advice: you are old portraits, and you have seen a great deal.",
};

const slugify = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

// { topic, kind: 'topic' | 'portraits', name? } → a chat meta for a new Room. ids must not clash.
export function newChatMeta({ topic = '', kind = 'topic', name = '' } = {}, taken = []) {
  topic = String(topic).trim().slice(0, 200);
  const base = slugify(name || (kind === 'portraits' ? 'portraits' : topic)) || 'new-chat';
  let id = base;
  for (let i = 2; taken.includes(id); i++) id = `${base}-${i}`;
  if (kind === 'portraits') {
    return { id, name: id, kind: 'channel', custom: true, created: Date.now(), ...PORTRAITS, premise: PORTRAITS.premise.replaceAll('{name}', id) };
  }
  return {
    id,
    name: id,
    kind: 'channel',
    custom: true,
    created: Date.now(),
    lore: true,
    topic,
    subject: topic, // added as a subject (with news) when the room is first made
    openers: ['news', 'curious', 'thread'],
    premise: `#${id} is a side channel {user} made for one topic: "${topic}". Keep coming back to it: news, takes, arguments, what you actually think. Tangents are fine when they're interesting, but this is what the channel is for.`,
  };
}
