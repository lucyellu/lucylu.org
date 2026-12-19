// Day mode pacing: the room keeps itself going all day at a human rhythm, in bursts.
// A burst is a few messages close together; then the chat goes quiet for a while, like a
// real group chat. "Heat" (0 dead → 3 everyone has to weigh in) sets how often bursts come
// and how long they run. The director rates heat every turn; Lucy talking, ❗ reactions and
// news raise it; quiet cools it.
//
// Rough daily totals over ~16 waking hours: heat 0 ≈ 15–30 messages, heat 1 ≈ 40–80,
// heat 2 ≈ 120–200, heat 3 hits the daily cap. Heat cools on its own, so a calm day stays near 1
// and a spicy one spikes and settles.

const rand = (a, b) => a + Math.random() * (b - a);
const randInt = (a, b) => Math.floor(rand(a, b + 1));
const MIN = 60_000;

// minutes of quiet between bursts, by heat
const LULL = [[60, 150], [30, 90], [12, 40], [4, 15]];
// model turns per burst, by heat
const BURST = [[2, 4], [3, 6], [5, 9], [7, 12]];
// seconds between messages inside a burst, by heat
const BEAT = [[30, 150], [20, 120], [10, 60], [5, 30]];

export const level = (heat) => Math.max(0, Math.min(3, Math.round(heat)));

export function lullMs(heat) {
  const [a, b] = LULL[level(heat)];
  return rand(a, b) * MIN;
}
export function burstTurns(heat) {
  const [a, b] = BURST[level(heat)];
  return randInt(a, b);
}
export function beatMs(heat) {
  // Now and then someone answers ten minutes later, like people do.
  if (Math.random() < 0.12) return rand(3, 10) * MIN;
  const [a, b] = BEAT[level(heat)];
  return rand(a, b) * 1000;
}

// The director's rating spikes heat quickly; it only cools slowly.
export function blendHeat(heat, rated) {
  if (!Number.isFinite(rated)) return heat;
  return rated > heat ? rated : Math.max(rated, heat - 0.5);
}
// Quiet cools the room: about one level per 45 minutes, down to the day's baseline.
export function coolHeat(heat, quietMs, baseline) {
  return Math.max(baseline, heat - quietMs / (45 * MIN));
}
// Every day gets its own baseline mood, so some days are just chattier.
export const dayBaseline = () => (Math.random() < 0.25 ? 0 : Math.random() < 0.85 ? 1 : 2);

// "8-24" → waking hours. Outside them the room sleeps until morning.
export function parseHours(s = '8-24') {
  const [a, b] = String(s).split('-').map(Number);
  return { start: Number.isFinite(a) ? a : 8, end: Number.isFinite(b) ? b : 24 };
}
export function isAwake(date, { start, end }) {
  const h = date.getHours() + date.getMinutes() / 60;
  return start <= end ? h >= start && h < end : h >= start || h < end;
}
export function nextWake(date, { start }) {
  const d = new Date(date);
  if (d.getHours() >= start) d.setDate(d.getDate() + 1);
  d.setHours(start, Math.floor(rand(0, 40)), 0, 0); // nobody posts at exactly 8:00
  return d;
}

export const dayKey = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const clock = (d = new Date()) =>
  d.toLocaleString('en-US', { weekday: 'long', hour: 'numeric', minute: '2-digit' });

export function ago(ms) {
  const m = Math.round(ms / MIN);
  if (m < 2) return 'just now';
  if (m < 60) return `${m} minutes ago`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h} hour${h > 1 ? 's' : ''} ago` : `${Math.round(h / 24)} days ago`;
}

export const HEAT_LABEL = ['quiet', 'normal', 'lively', '🌶️ spicy'];
