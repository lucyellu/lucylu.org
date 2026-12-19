// OpenRouter's free models, kept current. Isomorphic (Node and browser). The list is public, needs
// no key, and `?max_price=0` keeps it small (~20 KB). Used three ways:
// - the "+ add model" picker offers every free model (freeCatalog → Room.allCatalog);
// - a ":free" slug that has left the list has no route (freeGone → makeRoutes), so rooms skip it
//   and the member list hides it; if OpenRouter brings it back, it comes back;
// - watchFreeModels() re-checks every hour (and each page load / server start re-checks too).
// Until the first fetch succeeds nothing is hidden, so being offline never empties a chat.

const LIST = 'https://openrouter.ai/api/v1/models?max_price=0';
let ids = null; // Set of free slugs, or null while unknown
let models = [];

// Returns true when the set of free models changed.
export async function refreshFreeModels() {
  try {
    const res = await fetch(LIST, { signal: AbortSignal.timeout(15_000) });
    if (!res.ok) return false;
    const { data } = await res.json();
    const free = (data || []).filter(
      (m) => typeof m.id === 'string' && m.id.endsWith(':free') && (m.architecture?.output_modalities || ['text']).includes('text'),
    );
    if (!free.length) return false; // an empty answer is likelier a glitch than every free model gone
    const next = new Set(free.map((m) => m.id));
    const changed = !ids || next.size !== ids.size || [...next].some((id) => !ids.has(id));
    ids = next;
    models = free;
    return changed;
  } catch {
    return false;
  }
}

// A ":free" model OpenRouter no longer lists. Paid slugs and direct-provider models are never "gone".
export const freeGone = (model) => !!ids && String(model).endsWith(':free') && !ids.has(model);

const COLORS = ['#5865f2', '#57f287', '#eb459e', '#fee75c', '#ed4245', '#3ba55d', '#faa61a', '#00b0f4', '#9b84ee', '#f47fff'];

// Picker entries, shaped like config/catalog.json's.
export function freeCatalog() {
  return models.map((m) => {
    const id = m.id.replace(/:free$/, '').split('/').pop().replace(/^~/, '').toLowerCase();
    const name = String(m.name || id).replace(/^[^:]+:\s*/, '').replace(/\s*\(free\)\s*$/i, '').replace(/\s+/g, ' ').trim();
    let h = 0;
    for (const ch of m.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return {
      id,
      name,
      model: m.id,
      color: COLORS[h % COLORS.length],
      price: 'free',
      note: `free on OpenRouter${m.context_length ? `, ${Math.round(m.context_length / 1000)}k context` : ''}`,
      vision: (m.architecture?.input_modalities || []).includes('image'),
    };
  });
}

// Re-check every `everyMs`; onChange runs when models were added or dropped.
export function watchFreeModels(onChange, everyMs = 60 * 60_000) {
  const tick = async () => {
    if (await refreshFreeModels()) onChange?.();
  };
  const timer = setInterval(tick, everyMs);
  timer.unref?.(); // don't keep a Node process alive just for this
  return tick;
}
