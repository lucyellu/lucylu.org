// The funny corpus, pure logic (storage lives in the Node / browser adapters).
// Examples are stored as BEATS (the shape of the joke + why it works). The director
// gets a small rotating sample each turn, so it learns the move rather than the line.

export function formatBeats(examples) {
  return examples
    .map((ex) => `• [${(ex.beats || []).join(', ')}] ${ex.why}\n  e.g. ${ex.snippet.replace(/\n/g, ' / ').slice(0, 260)}`)
    .join('\n');
}

// Pick n examples, favoring Lucy's own starred moments (they're the real target).
export function sampleBeats(found, starred, n = 3) {
  const labeled = starred.filter((s) => s.why && (s.reaction ?? '😂') === '😂'); // funny ones only
  const pool = [...labeled, ...labeled, ...found]; // starred counts double
  const out = [];
  while (out.length < n && pool.length) {
    const [ex] = pool.splice(Math.floor(Math.random() * pool.length), 1);
    if (!out.includes(ex)) out.push(ex);
  }
  return formatBeats(out);
}

export const lineOf = (m) =>
  m.kind === 'system' ? `* ${m.text}`
  : m.kind === 'gif' ? `${m.name}: [gif: ${m.query}]`
  : m.kind === 'photo' ? `${m.name}: [photo${m.label ? ` #${m.label}` : ''}${m.caption ? `: ${m.caption}` : ''}]${m.text ? ` ${m.text}` : ''}`
  : `${m.name}: ${m.text}`;

export function starEntry(messages, id) {
  const idx = messages.findIndex((m) => m.id === id);
  if (idx < 0) return null;
  return {
    ts: Date.now(),
    source: 'starred',
    snippet: messages.slice(Math.max(0, idx - 6), idx + 2).map(lineOf).join('\n'),
    punchline: lineOf(messages[idx]),
  };
}

const ANNOTATE_SYSTEM = `You annotate funny group-chat moments for a comedy writers' room. Given a snippet (and the line that got the laugh, if marked), return ONLY JSON:
{"beats": ["<1-3 of: straight-man, escalation, misread, callback, turn, exit, pile-on, self-own, roast, hierarchy, reputation, reveal, other>"], "why": "<one sentence: the mechanism that makes it funny, general enough to reuse>", "dynamics": "<optional: what the group dynamic or character reputation contributes>"}`;

export async function annotate(chat, model, snippet, punchline = '') {
  const raw = await chat({
    model,
    system: ANNOTATE_SYSTEM,
    user: `Snippet:\n${snippet}${punchline ? `\n\nThe line that got the laugh:\n${punchline}` : ''}`,
    temperature: 0.3,
    maxTokens: 200,
  });
  return JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1));
}
