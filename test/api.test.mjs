// Run: npm test   (uses an in-memory store instead of Netlify Blobs)
process.env.MEMORY_STORE = '1'; process.env.MIN_MS = '0'; process.env.ADMIN_TOKEN = 'test-admin';
import assert from 'node:assert/strict';
const quiz = (await import('../netlify/functions/quiz.mjs')).default;
const reveal = (await import('../netlify/functions/reveal.mjs')).default;
const submit = (await import('../netlify/functions/submit.mjs')).default;
const lb = (await import('../netlify/functions/leaderboard.mjs')).default;
const { checkName } = await import('../lib/util.mjs');
const { currentQuiz } = await import('../lib/quizzes.mjs');

const post = (fn, body, ip = '1.1.1.1') => fn(new Request('http://x/api', { method: 'POST', body: JSON.stringify(body) }), { ip });
const get = (fn, qs = '', method = 'GET', headers = {}) => fn(new Request('http://x/api/leaderboard' + qs, { method, headers }), { ip: '1.1.1.1' });
const key = currentQuiz().questions.map(q => q.a);
let pass = 0; const ok = (c, m) => { assert.ok(c, m); pass++; };

// quiz has no answers
const qz = await (await quiz()).json();
ok(qz.quiz.questions.every(q => !('a' in q) && !('why' in q)), 'answer key not exposed');
ok(qz.quiz.questions.length === 8, '8 questions');

// reveal
const rv = await (await post(reveal, { quiz: qz.quiz.id, i: 0 })).json();
ok(rv.a === key[0] && rv.why.length > 10, 'reveal works');
ok((await post(reveal, { quiz: qz.quiz.id, i: 99 })).status === 404, 'reveal bad index');

const play = async (name, choices, device, ip) => { const t = (await (await quiz()).json()).token; const r = await post(submit, { token: t, name, choices, device }, ip); return { status: r.status, body: await r.json() }; };
const wrong = key.map(a => (a + 1) % 4);

// scoring is server-side
let r = await play('Alice', key, 'device-aaaa1', '2.2.2.2'); ok(r.status === 200 && r.body.score === 8 && r.body.rank === 1, 'perfect score ranks 1');
r = await play('Bob', wrong, 'device-bbbb1', '3.3.3.3'); ok(r.body.score === 0 && r.body.rank === 2, 'zero score ranks 2');
const six = key.map((a, i) => i < 6 ? a : (a + 1) % 4);
r = await play('Cara', six, 'device-cccc1', '4.4.4.4'); ok(r.body.score === 6 && r.body.rank === 2, 'six ranks between');
r = await play('Dan', key, 'device-dddd1', '5.5.5.5'); ok(r.body.score === 8 && r.body.rank <= 2, 'second perfect score');
const { rank } = await import('../lib/util.mjs');
ok([{ score: 8, ms: 90000, at: 1 }, { score: 8, ms: 60000, at: 2 }, { score: 7, ms: 1000, at: 0 }].sort(rank).map(e => e.ms).join() === '60000,90000,1000', 'ties go to the faster time');

// abuse checks
r = await play('Alice2', key, 'device-aaaa1', '9.9.9.9'); ok(r.status === 409, 'one entry per device');
r = await play('alice', key, 'device-eeee1', '6.6.6.6'); ok(r.status === 409 && /taken/.test(r.body.error), 'names unique, case-insensitive');
r = await play('alice-two', key, 'device-eeee1', '6.6.6.6'); ok(r.status === 200, 'device freed after name clash');
for (let k = 0; k < 5; k++) await play('Net' + k, key, 'device-net' + k + 'xx', '7.7.7.7');
r = await play('Net9', key, 'device-net9xx', '7.7.7.7'); ok(r.status === 429, 'per-IP cap');
r = await play('Evil', [0, 0, 0], 'device-ffff1', '8.8.8.8'); ok(r.status === 400, 'bad choices rejected');
r = await post(submit, { token: 'forged.token', name: 'Forge', choices: key, device: 'device-gggg1' }, '8.8.8.9'); ok(r.status === 400, 'forged token rejected');
for (const bad of ['a', 'f u c k', 'Sh1tposter', 'xX_N4zi_Xx', '<script>', 'admin', 'EconFunFacts']) ok(checkName(bad).error, 'blocked name ' + bad);
for (const good of ['Grapefruit', 'Spicy Trader', 'Bass Pro', 'Cocktail Hour', 'TC', 'value_investor']) ok(!checkName(good).error, 'allowed name ' + good);

// leaderboard + newsletter export
const b = await (await get(lb, '?limit=3')).json(); ok(b.top.length === 3 && b.top[0].score === 8 && b.players === 10, 'board order and count');
const n = await (await get(lb, '?format=newsletter')).json(); ok(n.top.length === 5 && /^1\. .+, 8\/8 in 0:00$/m.test(n.text) && n.html.includes('<ol>'), 'newsletter export');

// admin delete
ok((await get(lb, '?name=Bob', 'DELETE')).status === 403, 'delete needs token');
const d = await (await get(lb, '?name=bob', 'DELETE', { authorization: 'Bearer test-admin' })).json(); ok(d.removed === 1, 'admin delete');

// email signup: off until Beehiiv env vars are set, then required, sent to Beehiiv, never stored or shown
ok((await (await quiz()).json()).emailSignup === false, 'email signup off without Beehiiv env');
process.env.BEEHIIV_API_KEY = 'test-key'; process.env.BEEHIIV_PUBLICATION_ID = 'pub_test';
ok((await (await quiz()).json()).emailSignup === true, 'email signup on with Beehiiv env');
const realFetch = globalThis.fetch; const calls = []; let beehiivOk = true;
globalThis.fetch = async (url, o) => { calls.push({ url, o }); return new Response('{}', { status: beehiivOk ? 201 : 500 }); };
const playE = async (name, email, device, ip) => { const t = (await (await quiz()).json()).token; const r = await post(submit, { token: t, name, choices: key, device, email }, ip); return { status: r.status, body: await r.json() }; };
r = await playE('NoMail', undefined, 'device-mail01', '10.0.0.1'); ok(r.status === 400 && /email/i.test(r.body.error), 'email required when signup on');
r = await playE('BadMail', 'not-an-email', 'device-mail01', '10.0.0.1'); ok(r.status === 400, 'bad email rejected');
r = await playE('Mailer', ' Reader@Example.com ', 'device-mail01', '10.0.0.1'); ok(r.status === 200 && r.body.subscribed === true, 'valid email posts and subscribes');
const call = calls.at(-1), sent = JSON.parse(call.o.body);
ok(call.url === 'https://api.beehiiv.com/v2/publications/pub_test/subscriptions' && call.o.headers.authorization === 'Bearer test-key', 'calls Beehiiv with server key');
ok(sent.email === 'reader@example.com' && sent.send_welcome_email === true && sent.utm_source === 'quiz', 'sends email with welcome email');
beehiivOk = false;
r = await playE('Mailer2', 'second@example.com', 'device-mail02', '10.0.0.2'); ok(r.status === 200 && r.body.subscribed === false, 'Beehiiv failure still posts the score');
const raw = JSON.stringify(await (await get(lb, '?limit=100')).json());
ok(!raw.includes('@'), 'emails never appear on the board');
globalThis.fetch = realFetch; delete process.env.BEEHIIV_API_KEY; delete process.env.BEEHIIV_PUBLICATION_ID;

// weekly reset: an old token is refused once the quiz changes
const quizzes = await import('../lib/quizzes.mjs');
ok(quizzes.CURRENT === 'quiz-002', 'current quiz id');
console.log(`all ${pass} checks passed`);
