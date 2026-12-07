import { CURRENT, QUIZZES } from '../../lib/quizzes.mjs';
import { signupEnabled, checkEmail, subscribe } from '../../lib/newsletter.mjs';
import { store, secret, verify, hashId, checkName, json, clientIp, rank } from '../../lib/util.mjs';

const MIN_MS = Number(process.env.MIN_MS ?? 20_000);  // faster than this for 8 questions is a bot
const MAX_MS = 3 * 60 * 60_000;   // start tokens expire after 3 hours
const PER_IP = Number(process.env.ENTRIES_PER_IP || 5);  // households and offices share an IP
const BOARD_MAX = 5000;

// POST /api/submit {token, name, choices, device, email}
// When Beehiiv is set up, an email is required to post a score, and it's sent to Beehiiv only.
// The email is never stored here or shown on the board.
// The server scores the choices against its own answer key and times the run from the signed token.
export default async (req, context) => {
  let b; try { b = await req.json(); } catch { return json({ error: 'Bad request' }, 400); }
  const s = await store();
  const key = await secret(s);

  const tok = verify(b?.token, key);
  if (!tok) return json({ error: 'Your session expired. Reload to play again.' }, 400);
  if (tok.q !== CURRENT) return json({ error: 'This week\'s quiz has closed. A new one is up.' }, 409);
  const ms = Date.now() - tok.t;
  if (ms < MIN_MS) return json({ error: 'That was too fast to count.' }, 400);
  if (ms > MAX_MS) return json({ error: 'Your session expired. Reload to play again.' }, 400);

  const z = QUIZZES[tok.q];
  const c = b.choices;
  if (!Array.isArray(c) || c.length !== z.questions.length || !c.every((v, i) => Number.isInteger(v) && v >= 0 && v < z.questions[i].o.length))
    return json({ error: 'Bad answers' }, 400);
  const score = c.reduce((n, v, i) => n + (v === z.questions[i].a ? 1 : 0), 0);

  const nm = checkName(b.name);
  if (nm.error) return json({ error: nm.error }, 400);
  if (typeof b.device !== 'string' || !/^[A-Za-z0-9-]{8,64}$/.test(b.device)) return json({ error: 'Bad request' }, 400);

  let email = null;
  if (signupEnabled()) { const e = checkEmail(b.email); if (e.error) return json({ error: e.error }, 400); email = e.email; }

  const q = z.id;
  const dev = hashId('d:' + b.device, key);
  const ip = hashId('ip:' + clientIp(req, context), key);

  // One entry per device each week.
  const devKey = `${q}/device/${dev}`;
  if ((await s.get(devKey)) !== null) return json({ error: 'You\'re already on this week\'s board. Come back for the next quiz.' }, 409);

  // A few entries per IP each week.
  const ipKey = `${q}/ip/${ip}`;
  for (let tries = 0; ; tries++) {
    const cur = await s.getWithMetadata(ipKey, { type: 'json' });
    const n = cur?.data ?? 0;
    if (n >= PER_IP) return json({ error: 'Too many entries from this network this week.' }, 429);
    const w = cur ? await s.setJSON(ipKey, n + 1, { onlyIfMatch: cur.etag }) : await s.setJSON(ipKey, 1, { onlyIfNew: true });
    if (w.modified) break;
    if (tries > 5) return json({ error: 'Busy, try again.' }, 503);
  }

  const claimed = await s.set(devKey, '1', { onlyIfNew: true });
  if (!claimed.modified) return json({ error: 'You\'re already on this week\'s board.' }, 409);
  const nameKey = `${q}/name/${nm.name.toLowerCase()}`;
  const nameClaim = await s.set(nameKey, dev, { onlyIfNew: true });
  if (!nameClaim.modified) { await s.delete(devKey); return json({ error: 'That nickname is taken this week. Try another.' }, 409); }

  const entry = { name: nm.name, score, ms, at: Date.now() };
  let board;
  for (let tries = 0; ; tries++) {
    const cur = await s.getWithMetadata(`${q}/board`, { type: 'json' });
    board = [...(cur?.data ?? []), entry].sort(rank).slice(0, BOARD_MAX);
    const w = cur ? await s.setJSON(`${q}/board`, board, { onlyIfMatch: cur.etag }) : await s.setJSON(`${q}/board`, board, { onlyIfNew: true });
    if (w.modified) break;
    if (tries > 8) return json({ error: 'Busy, try again.' }, 503);
  }
  const pos = board.findIndex(e => e.at === entry.at && e.name === entry.name);
  const subscribed = email ? await subscribe(email, q) : false;
  return json({ subscribed, score, ms, rank: pos + 1, total: board.length, top: board.slice(0, 10).map(({ name, score, ms }) => ({ name, score, ms })) });
};

export const config = { path: '/api/submit', method: 'POST', rateLimit: { windowLimit: 10, windowSize: 60, aggregateBy: ['ip', 'domain'] } };
