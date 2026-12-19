// Open models on the hosts where Lucy has credits, kept current. Isomorphic (Node and browser).
// Meta (the Muse models), Baseten, Nebius and Hugging Face each list what they serve at an
// OpenAI-style /v1/models. Uses:
// - the "+ add model" picker offers every chat model they serve (hostCatalog → Room.allCatalog), as
//   `open:<org>/<Model>`, which only ever routes to these hosts, never to OpenRouter;
// - a model no host lists any more gets no route and is hidden (openGone), and comes back if it returns;
// - the lists are re-fetched hourly (server.js, or the hosted page via the relay's /api/models).
// HOST_ORDER is the order they're tried in: a 402 (credits used up) or 429 falls through to the next.

export const HOST_ORDER = ['meta', 'baseten', 'nebius', 'huggingface'];
export const HOST_INFO = {
  // Meta's Model API (dev.meta.ai): Muse Ember / Spark / Wonder.
  meta: { label: 'Meta', url: 'https://api.meta.ai/v1/chat/completions', list: 'https://api.meta.ai/v1/models' },
  baseten: { label: 'Baseten', url: 'https://inference.baseten.co/v1/chat/completions', list: 'https://inference.baseten.co/v1/models' },
  nebius: { label: 'Nebius', url: 'https://api.tokenfactory.nebius.com/v1/chat/completions', list: 'https://api.tokenfactory.nebius.com/v1/models' },
  // ":cheapest" lets Hugging Face pick the cheapest provider serving that model.
  huggingface: { label: 'Hugging Face', url: 'https://router.huggingface.co/v1/chat/completions', list: 'https://router.huggingface.co/v1/models', suffix: ':cheapest' },
};
export const OPEN = 'open:';

// Not chat models: embeddings, OCR, speech, images, segmentation, safety classifiers, Baseten's
// routing models. Also Meta's "contributor" versions: cheaper, but Meta trains on those chats.
const NOT_CHAT = /embed|ocr|tts|transcri|guard|rerank|moderation|whisper|voxtral|realtime|decision-models|image|^sam-|contributor/i;

export const isChatModel = (id) => !NOT_CHAT.test(String(id));

let lists = {}; // host → Map(lowercase id → the host's own spelling)

const firstKey = (v) => String(v || '').split(',').map((k) => k.trim()).find(Boolean);

// keys: { baseten, nebius, huggingface }. Returns { host: [ids] } for every host that answered.
export async function fetchHostLists(keys = {}) {
  const out = {};
  await Promise.all(
    HOST_ORDER.map(async (h) => {
      const key = firstKey(keys[h]);
      if (!key) return;
      try {
        const res = await fetch(HOST_INFO[h].list, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(15_000) });
        if (!res.ok) return;
        const ids = ((await res.json()).data || []).map((m) => m.id).filter((id) => typeof id === 'string');
        if (ids.length) out[h] = ids;
      } catch {
        /* keep the last good list */
      }
    }),
  );
  return out;
}

// Store fresh lists (hosts missing from `byHost` keep their old list). Returns true if anything changed.
export function setHostLists(byHost = {}) {
  let changed = false;
  for (const h of HOST_ORDER) {
    const ids = byHost[h];
    if (!Array.isArray(ids) || !ids.length) continue;
    const next = new Map(ids.filter((id) => !NOT_CHAT.test(id)).map((id) => [id.toLowerCase(), id]));
    const old = lists[h];
    if (!old || old.size !== next.size || [...next.keys()].some((k) => !old.has(k))) changed = true;
    lists[h] = next;
  }
  return changed;
}

export const hostListKnown = (host) => !!lists[host];
// The host's own spelling of `id`, or undefined if it doesn't serve it.
export const hostId = (host, id) => lists[host]?.get(String(id).toLowerCase());

// An open: model that no host lists any more. Unknown until a list has loaded, so nothing is hidden early.
export function openGone(model) {
  if (!String(model).startsWith(OPEN)) return false;
  const loaded = HOST_ORDER.filter((h) => lists[h]);
  return loaded.length > 0 && !loaded.some((h) => lists[h].has(model.slice(OPEN.length).toLowerCase()));
}

const COLORS = ['#f0b232', '#3ba55d', '#00a8fc', '#eb459e', '#9b84ee', '#ed4245', '#57f287', '#faa61a'];

// Picker entries, shaped like config/catalog.json's, one per model however many hosts serve it.
export function hostCatalog() {
  const byId = new Map();
  for (const h of HOST_ORDER)
    for (const [low, id] of lists[h] || []) {
      if (!byId.has(low)) byId.set(low, { id, hosts: [] });
      byId.get(low).hosts.push(HOST_INFO[h].label);
    }
  return [...byId.values()].map(({ id, hosts }) => {
    const last = id.split('/').pop();
    let n = 0;
    for (const ch of id) n = (n * 31 + ch.charCodeAt(0)) >>> 0;
    return {
      id: last.toLowerCase(),
      name: last.replace(/[-_]+/g, ' ').replace(/\b[a-z]/g, (c) => c.toUpperCase()),
      model: `${OPEN}${id}`,
      color: COLORS[n % COLORS.length],
      price: 'credits',
      note: `on ${hosts.join(', ')}`,
      group: 'credits',
    };
  });
}
