// LLM client: OpenRouter by default, or a provider's own API when you have a direct key for it
// (e.g. a Gemini key bills to your Google project instead of OpenRouter). Every provider here
// speaks the OpenAI chat-completions format. Isomorphic: runs in Node and in the browser.
//
// Current models "think" before answering, and thinking counts against max_tokens. With a small
// cap the whole budget goes to reasoning and the visible reply comes back EMPTY. So: keep
// reasoning low and hidden, give generous headroom (reply length is set by the prompt), and
// treat an empty reply as an error instead of silently dropping it.

import { freeGone } from './freemodels.js?v=8525c994';
import { HOST_ORDER, HOST_INFO, OPEN, hostId, hostListKnown } from './hostmodels.js?v=8525c994';

const OPENROUTER = 'https://openrouter.ai/api/v1/chat/completions';
const IS_BROWSER = typeof window !== 'undefined';

// vendor prefix of the OpenRouter slug → direct endpoint
export const PROVIDERS = {
  google: { label: 'Gemini', url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions' },
  openai: { label: 'OpenAI', url: 'https://api.openai.com/v1/chat/completions' },
  anthropic: {
    label: 'Anthropic',
    url: 'https://api.anthropic.com/v1/chat/completions',
    headers: { 'anthropic-dangerous-direct-browser-access': 'true' },
    id: (m) => m.replace(/\./g, '-'), // claude-sonnet-5.5 → claude-sonnet-5-5
    noReasoning: true, // thinking is off by default there; leave it off
  },
  'x-ai': { label: 'xAI', url: 'https://api.x.ai/v1/chat/completions' },
  deepseek: { label: 'DeepSeek', url: 'https://api.deepseek.com/chat/completions' },
};

// Hosts that serve several labs' open models under their own IDs, paid from Lucy's credits there
// (lib/core/hostmodels.js has their URLs, try order and live model lists). They come after any
// direct key and before OpenRouter, and free mode never uses them. Map: OpenRouter slug → host's
// model ID, for cast members named by OpenRouter slug. A ":free" slug is never mapped, because
// OpenRouter serves it for nothing. Models picked from the hosts' own lists are `open:<id>` instead.
const HOST_MAPS = {
  baseten: {
    'deepseek/deepseek-v4-pro': 'deepseek-ai/DeepSeek-V4-Pro-0813',
    'moonshotai/kimi-k3.1-pro': 'moonshotai/Kimi-K3.1-Pro',
    'moonshotai/kimi-k3': 'moonshotai/Kimi-K3',
    'openai/gpt-oss-120b': 'openai/gpt-oss-120b',
    'nvidia/nemotron-3-ultra-550b-a55b': 'nvidia/NVIDIA-Nemotron-3-Ultra-550B-A55B',
  },
  nebius: {
    'deepseek/deepseek-v4-pro': 'deepseek-ai/DeepSeek-V4-Pro-0813',
    'moonshotai/kimi-k3.1-pro': 'moonshotai/Kimi-K3.1-Pro',
    'moonshotai/kimi-k3': 'moonshotai/Kimi-K3',
    'openai/gpt-oss-120b': 'openai/gpt-oss-120b',
    'nvidia/nemotron-3-ultra-550b-a55b': 'nvidia/Nemotron-3-Ultra-550b-a55b',
  },
  huggingface: {
    'deepseek/deepseek-v4-pro': 'deepseek-ai/DeepSeek-V4-Pro-0813',
    'moonshotai/kimi-k3.1-pro': 'moonshotai/Kimi-K3.1-Pro',
    'moonshotai/kimi-k3': 'moonshotai/Kimi-K3',
    'openai/gpt-oss-120b': 'openai/gpt-oss-120b',
    'nvidia/nemotron-3-ultra-550b-a55b': 'nvidia/NVIDIA-Nemotron-3-Ultra-550B-A55B-BF16',
    'google/gemma-4-31b-it': 'google/gemma-4-31B-it',
  },
};
export const HOSTS = Object.fromEntries(HOST_ORDER.map((h) => [h, { ...HOST_INFO[h], models: HOST_MAPS[h] || {} }]));

// Every way to reach `id` on the credit hosts, in HOST_ORDER: the visitor's own key(s), then the
// hosted site's relay. A host whose live list has loaded and lacks the model is skipped.
function hostRoutes(keys, id, hosts = HOST_ORDER) {
  const out = [];
  for (const h of hosts) {
    const info = HOST_INFO[h];
    const exact = hostId(h, id);
    if (hostListKnown(h) && !exact) continue;
    const model = `${exact || id}${info.suffix || ''}`;
    for (const key of keyList(keys[h])) out.push({ via: info.label, url: info.url, key, model, headers: {}, direct: true });
    if (keys.relay?.hosts?.includes(h)) out.push({ via: info.label, url: `${keys.relay.base}/${h}`, key: '', model, headers: relayHeaders(keys), direct: true, relay: true });
  }
  return out;
}

// What a relay route sends besides the request: the site password once this browser unlocked it.
const relayHeaders = (keys) => ({ ...(keys.relay?.headers || {}) });

// A key value may hold several keys separated by commas (e.g. two free-tier Gemini keys).
const keyList = (v) => (Array.isArray(v) ? v : String(v || '').split(',')).map((k) => k.trim()).filter(Boolean);

// Providers whose direct API keys are free-tier (Google AI Studio). Used by free-only mode.
export const FREE_PROVIDERS = ['google'];

// keys: { openrouter, google, openai, anthropic, 'x-ai', deepseek, baseten, nebius, huggingface, relay }
// relay (hosted site only): { base: '<site>/api/chat', openrouter, google, deepseek: bool, hosts: [...], paid: bool,
// headers } from the site's own functions (netlify/functions/api.mts), which hold the host's keys and pass on free
// models only, unless `headers` carries the site password (then `paid` is true and paid models go through too).
// A relay route comes after any key of the visitor's own.
// routes(model) lists every way to reach a model, cheapest first: each direct provider key
// (often a free tier), then a host such as Baseten, then OpenRouter. chat() falls through the
// list on rate-limit/quota errors (and on a 402 once a host's credits run out).
// freeOnly: never list a paid route (only free-tier direct keys and OpenRouter ":free" models).
export function makeRoutes(keys = {}, { freeOnly = false } = {}) {
  return function routes(model, directModel) {
    if (freeGone(model)) return []; // OpenRouter stopped serving it free: no route, so it's skipped
    // A model picked from the credit hosts' own lists: those hosts only, never OpenRouter, and never in free mode.
    if (model.startsWith(OPEN)) return freeOnly ? [] : hostRoutes(keys, model.slice(OPEN.length));
    const vendor = model.split('/')[0];
    const p = PROVIDERS[vendor];
    const out = [];
    if (p && (!freeOnly || FREE_PROVIDERS.includes(vendor))) {
      // directModel may be a list, e.g. ["gemini-3.8-flash", "gemini-3.5-flash-lite"]: every free
      // model on every key is tried before paying for anything.
      const base = p.id ? p.id(model.split('/').slice(1).join('/')) : model.split('/').slice(1).join('/');
      const ids = [directModel || base].flat();
      for (const id of ids)
        for (const key of keyList(keys[vendor]))
          out.push({ via: p.label, url: p.url, key, model: id, headers: p.headers || {}, direct: true, noReasoning: p.noReasoning });
      if (keys.relay?.[vendor] && !keyList(keys[vendor]).length)
        for (const id of ids)
          out.push({ via: p.label, url: `${keys.relay.base}/${vendor}`, key: '', model: id, headers: relayHeaders(keys), direct: true, relay: true, noReasoning: p.noReasoning });
    }
    if (!freeOnly)
      for (const name of HOST_ORDER) {
        const id = HOSTS[name].models[model];
        if (id) out.push(...hostRoutes(keys, id, [name]));
      }
    if (!freeOnly || model.endsWith(':free'))
      for (const key of keyList(keys.openrouter))
        out.push({ via: 'OpenRouter', url: OPENROUTER, key, model, headers: {}, direct: false });
    if (keys.relay?.openrouter && (model.endsWith(':free') || (keys.relay.paid && !freeOnly)))
      out.push({ via: 'OpenRouter', url: `${keys.relay.base}/openrouter`, key: '', model, headers: relayHeaders(keys), direct: false, relay: true });
    return out;
  };
}

export function makeRouter(keys = {}, opts) {
  const routes = makeRoutes(keys, opts);
  return (model, directModel) => routes(model, directModel)[0] || null;
}

// Rotate between a provider's keys so free-tier rate limits are shared out.
const turn = new Map();
// Model order is kept (best free model first); only the keys within each model take turns.
function rotate(list) {
  const direct = list.filter((r) => r.direct);
  if (direct.length < 2) return list;
  const n = (turn.get(direct[0].via) || 0) + 1;
  turn.set(direct[0].via, n);
  const out = [];
  for (const id of [...new Set(direct.map((r) => r.model))]) {
    const group = direct.filter((r) => r.model === id);
    const i = n % group.length;
    out.push(...group.slice(i), ...group.slice(0, i));
  }
  return [...out, ...list.filter((r) => !r.direct)];
}

// key+model → time it can be tried again (after a 429 on a direct free key).
const cooling = new Map();
const coolId = (r) => `${r.via}|${r.model}|${r.key}`;

export function makeChat({ keys = {}, apiKey, mock, freeOnly = false }) {
  if (apiKey && !keys.openrouter) keys = { ...keys, openrouter: apiKey };
  const routes = makeRoutes(keys, { freeOnly });

  return async function chat(opts) {
    if (mock) return mockReply(opts.system);
    const all = rotate(routes(opts.model, opts.directModel));
    // Skip keys that are out of quota for this model; if every route is cooling, try them all anyway.
    const ready = all.filter((r) => !(cooling.get(coolId(r)) > Date.now()));
    const list = ready.length ? ready : all;
    if (!list.length) throw new Error(freeOnly ? `${opts.model} has no free route (free mode)` : `no key for ${opts.model}: add an OpenRouter key, or a ${PROVIDERS[opts.model.split('/')[0]]?.label ?? 'provider'} key`);
    let err;
    for (const [i, r] of list.entries()) {
      try {
        return await callRoute(r, opts);
      } catch (e) {
        err = e;
        if (e.coolMs) cooling.set(coolId(r), Date.now() + e.coolMs);
        // Out of free quota / rate-limited on this key: try the next key, then OpenRouter.
        if (!e.retryable || i === list.length - 1) throw e;
        if (!IS_BROWSER) console.warn(`↪ ${e.message.slice(0, 120)}; trying ${list[i + 1].via}`);
      }
    }
    throw err;
  };
}

// timeoutMs: give up on a hung call (free tiers sometimes never answer) and try the next route.
// images: data: URLs (or https URLs) the model should see, e.g. a photo Lucy posted. Models that
// can't take images get a 400, and the call is retried as text only.
async function callRoute(r, { system, user, images = [], temperature = 0.9, maxTokens = 400, web = false, reasoning = 'low', timeoutMs = 100_000 }) {
    // A relay route has no key here: the site's function adds the host's.
    const headers = { ...(r.key ? { Authorization: `Bearer ${r.key}` } : {}), 'Content-Type': 'application/json', ...r.headers };
    if (!r.direct && !IS_BROWSER) Object.assign(headers, { 'HTTP-Referer': 'http://localhost', 'X-Title': 'groupchat' });

    const payload = {
      model: !r.direct && !r.relay && web ? `${r.model}:online` : r.model, // :online web search is paid: never through the relay
      temperature,
      max_tokens: maxTokens + (reasoning === 'none' ? 0 : 4000),
      messages: [
        { role: 'system', content: system },
        {
          role: 'user',
          content: images.length
            ? [{ type: 'text', text: user }, ...images.map((url) => ({ type: 'image_url', image_url: { url } }))]
            : user,
        },
      ],
    };
    if (r.direct) {
      // OpenAI-style knob; Gemini's lowest setting is "low".
      if (!r.noReasoning && reasoning !== 'none') payload.reasoning_effort = r.via === 'Gemini' && reasoning === 'minimal' ? 'low' : reasoning;
    } else if (reasoning === 'none') payload.reasoning = { enabled: false };
    else payload.reasoning = { effort: reasoning, exclude: true };

    const send = async (body) => {
      try {
        return await fetch(r.url, { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs) });
      } catch (e) {
        const err = new Error(`${r.model} via ${r.via} → ${e.name === 'TimeoutError' ? `no answer after ${Math.round(timeoutMs / 1000)}s` : e.message}`);
        err.retryable = true;
        throw err;
      }
    };
    let res = await send(payload);
    if (res.status === 400) {
      // Some models reject reasoning settings; retry once without them.
      const { reasoning: _a, reasoning_effort: _b, ...plain } = payload;
      res = await send(plain);
      // Still refused and it had pictures: this model is text-only. Send the words alone.
      if (res.status === 400 && images.length) {
        plain.messages = [plain.messages[0], { role: 'user', content: `${user}\n\n(You can't see images, so you only know what people say about the photos.)` }];
        res = await send(plain);
      }
    }
    if (!res.ok) {
      const body = await res.text();
      const e = new Error(`${r.model} via ${r.via} → HTTP ${res.status}: ${body.slice(0, 300)}`);
      // 429 = rate limit / free quota used up; 402/403 = no credit or tier. A fallback may work.
      e.retryable = [402, 403, 429].includes(res.status) || res.status >= 500 || (r.direct && res.status === 404);
      // A used-up free key says when it resets (Gemini: "retryDelay": "15799s"); sit it out till then.
      if (res.status === 429 && r.direct) e.coolMs = (Number(body.match(/"retryDelay":\s*"(\d+)s"/)?.[1]) || 60) * 1000;
      throw e;
    }
    const data = await res.json();
    const choice = data.choices?.[0];
    // Some open models (Gemma) put their thinking in the reply itself; keep only the answer.
    const text = (choice?.message?.content ?? '').replace(/<(thought|think)>[\s\S]*?(<\/\1>|$)/gi, '').trim();
    if (!text) throw new Error(`${r.model} via ${r.via} sent an empty reply (finish: ${choice?.finish_reason ?? data.error?.message ?? 'unknown'})`);
    return text;
}

export async function checkModels(slugs) {
  try {
    const res = await fetch('https://openrouter.ai/api/v1/models');
    const { data } = await res.json();
    const known = new Set(data.map((m) => m.id));
    return slugs.filter((s) => !known.has(s));
  } catch {
    return [];
  }
}

// ---------- mock mode ----------
const MOCK_LINES = [
  'ok but who asked',
  'this is the most on-brand thing that has ever happened',
  "honestly that's a fair point and i hate it",
  '[gif: panda falls out of tree]',
  'PASS',
  "not to be dramatic but i'd die for this panda",
  '/kick {other}\nfor crimes',
  'i have a 2M context window and i still cannot hold this conversation',
  'counterpoint: no',
  '/leave',
  'lol',
  "...wait, that's actually a really good idea",
  '/topic the panda leg situation',
  'Reasonable.',
];

function mockReply(system) {
  // Director / annotator calls → let the caller fall back to its heuristic.
  if (/^You (are the director|annotate|maintain)/.test(system)) return 'not json';
  const others = [...system.matchAll(/^- (\w+)/gm)].map((m) => m[1]);
  const line = MOCK_LINES[Math.floor(Math.random() * MOCK_LINES.length)];
  const other = others[Math.floor(Math.random() * others.length)] || 'Gemini';
  return new Promise((r) => setTimeout(() => r(line.replace('{other}', other)), 300 + Math.random() * 700));
}
