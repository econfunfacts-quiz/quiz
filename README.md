# Econ Fun Facts weekly quiz

This is a static quiz site with four small serverless functions. It runs on Netlify's free tier. Scores are stored in Netlify Blobs, which is built in, so there's no database to set up.

## What's here

| Path | What it does |
|---|---|
| `public/index.html` | The quiz. After the last question, players add a nickname and see the top 10. |
| `public/leaderboard.html` | The public leaderboard, plus a "For the Week Ahead" box that copies the top 5 as text or HTML |
| `lib/quiz-001.mjs` | This week's questions **and the answer key**. The key never reaches the browser. |
| `lib/quizzes.mjs` | The list of quizzes. `CURRENT` sets which quiz is live. |
| `netlify/functions/quiz.mjs` | `GET /api/quiz` returns the questions without answers, plus a signed start token |
| `netlify/functions/reveal.mjs` | `POST /api/reveal` returns the answer and explanation for one question, after the player picks |
| `netlify/functions/submit.mjs` | `POST /api/submit` scores the run on the server and records the time from the start token |
| `netlify/functions/leaderboard.mjs` | `GET /api/leaderboard` returns the board. `?format=newsletter` gives the top 5. `DELETE` removes an entry (admin only). |

## How the leaderboard works

- **Ranking:** highest score first. Ties go to the faster time, and the server measures that time, not the browser.
- **Weekly reset:** every quiz has its own id, such as `quiz-001`. Publishing a new quiz starts a new board, and old boards stay readable at `/leaderboard.html?quiz=quiz-001`.
- **Abuse protection:**
  - one entry per device per week
  - at most 5 entries per network per week, because households and offices share an IP (env `ENTRIES_PER_IP`)
  - runs under 20 seconds are rejected
  - start tokens expire after 3 hours
  - nicknames must be unique each week
  - nicknames are 2 to 16 characters, with a profanity and reserved-name filter (add words with env `EXTRA_BLOCKED`)
  - per-IP request rate limits on each function
  - IPs are stored only as salted hashes
- **Known limit:** a determined player could look up the answers through the API before playing. One entry per device and the timer keep that from mattering much on a fun board.

## Weekly routine

1. Copy `lib/quiz-001.mjs` to `lib/quiz-002.mjs`. Change `id`, `number`, `title` and the questions.
2. In `lib/quizzes.mjs`, import it, add it to `QUIZZES`, and set `CURRENT` to it.
3. Push to GitHub. Netlify redeploys on its own, and the new board starts empty.
4. On Sunday, open `/leaderboard.html?quiz=<last week's id>`, click **Copy as text** (or HTML), and paste the result into the Week Ahead issue.

## Deploying

1. Push this folder to a GitHub repo.
2. In Netlify, go to **Add new project → Import an existing project → GitHub** and pick the repo. The settings come from `netlify.toml`, so you can accept the defaults.
3. Optional: under **Site configuration → Environment variables**, add:
   - `ADMIN_TOKEN`, a long random string, to enable removing entries:
     `curl -X DELETE "https://<site>/api/leaderboard?quiz=quiz-001&name=SomeName" -H "Authorization: Bearer <ADMIN_TOKEN>"`
   - `BEEHIIV_API_KEY` and `BEEHIIV_PUBLICATION_ID` turn on the email step. With both set, players enter an email to post their score, it's sent to Beehiiv with the welcome email, and it's never stored here or shown on the board. Players can skip and still see the board. Without them, the quiz asks for a nickname only.
   - `QUIZ_SECRET` is optional. If it's not set, the site creates its own secret on first use.

## Local preview and tests

```
npm install
npm test                                 # 33 API checks against an in-memory store
MEMORY_STORE=1 node test/dev-server.mjs  # then open http://localhost:8888
```
