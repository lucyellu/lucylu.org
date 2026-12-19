// Turns a model's [gif: search words] into a GIF URL via Giphy. Isomorphic.
// Without a key the UI just shows the search phrase, which is funny on its own.

// relay: the hosted site's /api/gif, which searches with the host's key (used when there's no key here).
export function makeFindGif(key, { relay = '' } = {}) {
  return async function findGif(query) {
    if (!key && !relay) return null;
    try {
      if (!key) {
        const res = await fetch(`${relay}?q=${encodeURIComponent(query)}`);
        return res.ok ? ((await res.json()).url ?? null) : null;
      }
      const url = new URL('https://api.giphy.com/v1/gifs/search');
      url.search = new URLSearchParams({ api_key: key, q: query, limit: '8', rating: 'pg-13' });
      const res = await fetch(url);
      const { data } = await res.json();
      if (!data?.length) return null;
      // Top results are best, but a little randomness keeps it from repeating.
      const pick = data[Math.floor(Math.random() * Math.min(4, data.length))];
      return pick.images?.fixed_height?.url ?? null;
    } catch {
      return null;
    }
  };
}
