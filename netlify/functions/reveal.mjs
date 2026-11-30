import { QUIZZES } from '../../lib/quizzes.mjs';
import { json } from '../../lib/util.mjs';

// POST /api/reveal {quiz, i}: the right answer and explanation for one question,
// fetched after the player has locked in a choice. Scoring happens separately in /api/submit.
export default async (req) => {
  let b; try { b = await req.json(); } catch { return json({ error: 'Bad request' }, 400); }
  const z = QUIZZES[b?.quiz];
  const q = z?.questions?.[b?.i];
  if (!q || !Number.isInteger(b.i)) return json({ error: 'Unknown question' }, 404);
  return json({ a: q.a, why: q.why });
};

export const config = { path: '/api/reveal', method: 'POST', rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ['ip', 'domain'] } };
