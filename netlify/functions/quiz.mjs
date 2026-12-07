import { currentQuiz, publicQuiz } from '../../lib/quizzes.mjs';
import { store, secret, sign, json } from '../../lib/util.mjs';
import { randomBytes } from 'node:crypto';
import { signupEnabled } from '../../lib/newsletter.mjs';

// GET /api/quiz: this week's questions (no answers) plus a signed start token.
// The token carries the server's start time, so the finish time can't be faked by the browser.
export default async () => {
  const z = currentQuiz();
  const s = await store();
  const token = sign({ q: z.id, t: Date.now(), n: randomBytes(6).toString('hex') }, await secret(s));
  return json({ quiz: publicQuiz(z), token, emailSignup: signupEnabled() });
};

export const config = { path: '/api/quiz', method: 'GET', rateLimit: { windowLimit: 30, windowSize: 60, aggregateBy: ['ip', 'domain'] } };
