// Week Ahead signups from the quiz's score screen. The Beehiiv key stays on the server.
// Set BEEHIIV_API_KEY and BEEHIIV_PUBLICATION_ID in Netlify env vars to turn it on.
// Until both are set, the quiz doesn't ask for an email and works exactly as before.
export const signupEnabled = () => !!(process.env.BEEHIIV_API_KEY && process.env.BEEHIIV_PUBLICATION_ID);

export function checkEmail(raw) {
  if (typeof raw !== 'string') return { error: 'Add your email to post your score.' };
  const email = raw.trim().toLowerCase();
  if (!email) return { error: 'Add your email to post your score.' };
  if (email.length > 254 || !/^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(email)) return { error: 'That email doesn\'t look right.' };
  return { email };
}

// Adds the email to the Week Ahead and sends the welcome email. Never throws: a Beehiiv
// problem must not cost a player their leaderboard spot.
export async function subscribe(email, quizId) {
  if (!signupEnabled()) return false;
  try {
    const r = await fetch(`https://api.beehiiv.com/v2/publications/${process.env.BEEHIIV_PUBLICATION_ID}/subscriptions`, {
      method: 'POST',
      headers: { authorization: `Bearer ${process.env.BEEHIIV_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ email, reactivate_existing: false, send_welcome_email: true,
        utm_source: 'quiz', utm_medium: 'leaderboard', utm_campaign: quizId, referring_site: 'econfunfacts-quiz.netlify.app' }),
      signal: AbortSignal.timeout(5000),
    });
    if (!r.ok) console.error('beehiiv signup failed', r.status, (await r.text()).slice(0, 300));
    return r.ok;
  } catch (e) { console.error('beehiiv signup error', e.message); return false; }
}
