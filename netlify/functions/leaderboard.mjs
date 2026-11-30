import { CURRENT, QUIZZES } from '../../lib/quizzes.mjs';
import { store, json, fmtTime } from '../../lib/util.mjs';

const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// GET    /api/leaderboard?quiz=quiz-001&limit=10           -> JSON board
// GET    /api/leaderboard?quiz=quiz-001&format=newsletter  -> top 5 as text and HTML for the Week Ahead
// DELETE /api/leaderboard?quiz=quiz-001&name=Foo  (header Authorization: Bearer ADMIN_TOKEN) -> remove an entry
export default async (req) => {
  const u = new URL(req.url);
  const q = u.searchParams.get('quiz') || CURRENT;
  const z = QUIZZES[q];
  if (!z) return json({ error: 'Unknown quiz' }, 404);
  const s = await store();

  if (req.method === 'DELETE') {
    const admin = process.env.ADMIN_TOKEN;
    if (!admin || req.headers.get('authorization') !== 'Bearer ' + admin) return json({ error: 'Forbidden' }, 403);
    const name = (u.searchParams.get('name') || '').toLowerCase();
    for (let tries = 0; tries < 8; tries++) {
      const cur = await s.getWithMetadata(`${q}/board`, { type: 'json' });
      if (!cur) return json({ removed: 0 });
      const next = cur.data.filter(e => e.name.toLowerCase() !== name);
      const w = await s.setJSON(`${q}/board`, next, { onlyIfMatch: cur.etag });
      if (w.modified) return json({ removed: cur.data.length - next.length });
    }
    return json({ error: 'Busy, try again.' }, 503);
  }

  const board = (await s.get(`${q}/board`, { type: 'json' })) ?? [];
  const rows = board.map(({ name, score, ms }, i) => ({ rank: i + 1, name, score, ms, time: fmtTime(ms) }));
  const cache = { 'cache-control': 'public, max-age=15' };

  if (u.searchParams.get('format') === 'newsletter') {
    const top = rows.slice(0, 5), n = z.questions.length;
    const text = [`${z.title}: top 5 (${board.length} ${board.length === 1 ? "player" : "players"})`, ...top.map(r => `${r.rank}. ${r.name}, ${r.score}/${n} in ${r.time}`)].join('\n');
    const html = `<p><strong>${esc(z.title)} leaderboard</strong> (${board.length} ${board.length === 1 ? "player" : "players"})</p><ol>` +
      top.map(r => `<li><strong>${esc(r.name)}</strong>, ${r.score}/${n} in ${r.time}</li>`).join('') + '</ol>';
    return json({ quiz: q, players: board.length, top, text, html }, 200, cache);
  }

  const limit = Math.min(Math.max(parseInt(u.searchParams.get('limit') || '10', 10) || 10, 1), 100);
  return json({ quiz: q, title: z.title, questions: z.questions.length, players: board.length, top: rows.slice(0, limit) }, 200, cache);
};

export const config = { path: '/api/leaderboard', method: ['GET', 'DELETE'], rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ['ip', 'domain'] } };
