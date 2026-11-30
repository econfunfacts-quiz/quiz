import { createHmac, randomBytes, timingSafeEqual, createHash } from 'node:crypto';

// ---------- storage ----------
// Netlify Blobs in production. MEMORY_STORE=1 swaps in an in-memory store for local tests.
const mem = new Map();
let etagN = 0;
const memoryStore = {
  async get(key, o = {}) { const v = mem.get(key); if (!v) return null; return o.type === 'json' ? JSON.parse(v.data) : v.data; },
  async getWithMetadata(key, o = {}) { const v = mem.get(key); if (!v) return null; return { data: o.type === 'json' ? JSON.parse(v.data) : v.data, etag: v.etag, metadata: {} }; },
  async set(key, data, o = {}) {
    const cur = mem.get(key);
    if (o.onlyIfNew && cur) return { modified: false };
    if (o.onlyIfMatch && (!cur || cur.etag !== o.onlyIfMatch)) return { modified: false };
    const etag = 'e' + (++etagN); mem.set(key, { data: String(data), etag }); return { modified: true, etag };
  },
  async setJSON(key, v, o) { return this.set(key, JSON.stringify(v), o); },
  async delete(key) { mem.delete(key); },
  async list({ prefix = '' } = {}) { return { blobs: [...mem.keys()].filter(k => k.startsWith(prefix)).map(key => ({ key, etag: mem.get(key).etag })) }; },
};
export const _resetMemory = () => mem.clear();

export async function store() {
  if (process.env.MEMORY_STORE) return memoryStore;
  const { getStore } = await import('@netlify/blobs');
  return getStore({ name: 'leaderboard', consistency: 'strong' });
}

// ---------- secrets ----------
// QUIZ_SECRET env var if set; otherwise a random secret created once and kept in Blobs.
let cachedSecret = null;
export async function secret(s) {
  if (process.env.QUIZ_SECRET) return process.env.QUIZ_SECRET;
  if (cachedSecret) return cachedSecret;
  await s.set('_secret', randomBytes(32).toString('hex'), { onlyIfNew: true });
  cachedSecret = await s.get('_secret');
  return cachedSecret;
}

const b64 = (b) => Buffer.from(b).toString('base64url');
export function sign(payload, key) {
  const body = b64(JSON.stringify(payload));
  const mac = createHmac('sha256', key).update(body).digest('base64url');
  return body + '.' + mac;
}
export function verify(token, key) {
  if (typeof token !== 'string' || token.length > 500) return null;
  const [body, mac] = token.split('.');
  if (!body || !mac) return null;
  const want = createHmac('sha256', key).update(body).digest('base64url');
  const a = Buffer.from(mac), b = Buffer.from(want);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try { return JSON.parse(Buffer.from(body, 'base64url').toString()); } catch { return null; }
}
export const hashId = (v, key) => createHash('sha256').update(key + '|' + v).digest('hex').slice(0, 32);

// ---------- names ----------
// Small starter blocklist. Matching runs on a normalized form (lowercase, leetspeak undone,
// separators and repeated letters removed). Add words to EXTRA_BLOCKED (comma separated) in
// Netlify env vars without a code change.
// BLOCKED_ANY matches anywhere in the name; BLOCKED_WORD only as a whole word, to avoid
// blocking innocent names like "Grapefruit" or "Spicy".
const BLOCKED_ANY = ['fuck', 'shit', 'cunt', 'bitch', 'nigger', 'nigga', 'faggot', 'retard', 'whore', 'slut',
  'kike', 'chink', 'pussy', 'penis', 'vagina', 'asshole', 'bastard', 'twat', 'wank', 'jizz', 'hitler'];
const BLOCKED_WORD = ['fag', 'cum', 'sex', 'kkk', 'anal', 'spic', 'dick', 'cock', 'tits', 'heil', 'rape', 'porn', 'nazi', 'ass'];
const RESERVED = ['admin', 'moderator', 'econfunfacts', 'official', 'anthropic', 'claude'];
const LEET = { '0': 'o', '1': 'i', '!': 'i', '3': 'e', '4': 'a', '@': 'a', '5': 's', '$': 's', '7': 't', '8': 'b', '9': 'g' };
const norm = (s) => s.toLowerCase().replace(/[0-9!@$]/g, c => LEET[c] || c).replace(/[^a-z]/g, '').replace(/(.)\1+/g, '$1');

export function checkName(raw) {
  if (typeof raw !== 'string') return { error: 'Pick a nickname.' };
  const name = raw.normalize('NFKC').replace(/\s+/g, ' ').trim();
  if (name.length < 2 || name.length > 16) return { error: 'Nicknames are 2 to 16 characters.' };
  if (!/^[A-Za-z0-9 _.\-]+$/.test(name)) return { error: 'Use letters, numbers, spaces, dots, dashes or underscores.' };
  const n = norm(name);
  const extra = (process.env.EXTRA_BLOCKED || '').split(',').map(w => norm(w)).filter(Boolean);
  const tokens = name.toLowerCase().split(/[\s_.\-]+/).map(norm);
  const hit = [...BLOCKED_ANY.map(norm), ...extra].some(w => n.includes(w)) || BLOCKED_WORD.some(w => tokens.includes(norm(w)));
  if (hit) return { error: 'Please pick a different nickname.' };
  if (RESERVED.some(r => n.includes(norm(r)))) return { error: 'That nickname is reserved.' };
  return { name };
}

// ---------- misc ----------
export const json = (v, status = 200, headers = {}) =>
  new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers } });

export const clientIp = (req, context) =>
  context?.ip || req.headers.get('x-nf-client-connection-ip') || req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';

export const rank = (a, b) => b.score - a.score || a.ms - b.ms || a.at - b.at;
export const fmtTime = (ms) => { const s = Math.round(ms / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
