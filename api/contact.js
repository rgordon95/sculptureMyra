// Vercel function: receives the contact form and emails it through Brevo's transactional API.
// Env: BREVO_API_KEY (secret), EMAIL_FROM (a sender verified in Brevo), CONTACT_TO (comma-separated recipients),
// TURNSTILE_SECRET_KEY (Cloudflare Turnstile secret; checks the widget's token server-side; required in production).
const BREVO_URL = 'https://api.brevo.com/v3/smtp/email';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LIMITS = { name: 120, email: 200, phone: 40, piece: 120, price: 80, msg: 5000 };
const SITE_HOSTS = ['sculpturemyra.com', 'www.sculpturemyra.com'];
const RATE_MAX = 5; // posts per IP per window
const RATE_WINDOW_MS = 10 * 60 * 1000;

// Where a plain HTML form post (JavaScript not running) is sent back to. Only a status, never the visitor's details.
const NEEDS_JS_URL = '/contact.html?status=needs-js#needs-js';

const clean = (v, max) => String(v == null ? '' : v).replace(/\r/g, '').trim().slice(0, max);
const send = (res, status, body) => res.status(status).json(body);
const hostOf = (url) => {
  try { return new URL(url).hostname.toLowerCase(); } catch { return ''; }
};

// The site's own hostnames, plus this deployment's URL and its branch alias (both bare hosts such as
// "x-abc.vercel.app"), so posts from a preview's branch URL work too.
function allowedHosts() {
  const own = [process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL]
    .filter(Boolean)
    .map((h) => hostOf(`https://${h}`))
    .filter(Boolean);
  return [...SITE_HOSTS, ...own];
}

// Browsers send Origin on every POST; fall back to the Referer's host when it is missing.
function sameSite(headers) {
  const from = headers.origin || headers.referer || '';
  return allowedHosts().includes(hostOf(from));
}

// The page's script posts JSON. A urlencoded or multipart body means the browser submitted the form itself,
// so the script (and the captcha widget) never ran.
function isFormPost(headers) {
  return /^\s*(application\/x-www-form-urlencoded|multipart\/form-data)\b/i.test(String(headers['content-type'] || ''));
}

// Best-effort: one Map per warm function instance, so a determined sender spread over cold starts gets through.
const recent = new Map(); // ip -> timestamps of posts within the window
function overLimit(ip) {
  const now = Date.now();
  for (const [key, times] of recent) {
    const kept = times.filter((t) => now - t < RATE_WINDOW_MS);
    if (kept.length) recent.set(key, kept);
    else recent.delete(key);
  }
  const times = recent.get(ip) || [];
  if (times.length >= RATE_MAX) return true;
  times.push(now);
  recent.set(ip, times);
  return false;
}

// Cloudflare Turnstile. Each token is valid once and for 5 minutes; siteverify rejects a replayed token.
const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
async function captchaOk(token, ip) {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) {
    if (process.env.VERCEL_ENV === 'production') {
      console.error('contact: TURNSTILE_SECRET_KEY is not set, so the bot check is skipped');
    }
    return true; // not configured: rely on the honeypot, the Origin check and the rate limit
  }
  if (!token) return false;
  const params = { secret, response: token };
  if (ip) params.remoteip = ip;
  const r = await fetch(SITEVERIFY_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params),
    signal: AbortSignal.timeout(8000),
  });
  const out = await r.json();
  if (!out.success) {
    console.warn('contact: turnstile rejected', out['error-codes']);
    return false;
  }
  // A token solved on another site that uses the same widget is not good enough.
  return allowedHosts().includes(String(out.hostname || '').toLowerCase());
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return send(res, 405, { error: 'Use POST.' });
  }
  if (!sameSite(req.headers)) return send(res, 403, { error: 'Send the form from sculpturemyra.com.' });

  // A form submitted without JavaScript has no captcha answer, so it is never emailed (and never fails a
  // captcha check). Send the visitor back to the page, which explains why, with nothing of theirs in the URL.
  if (isFormPost(req.headers)) {
    res.setHeader('Location', NEEDS_JS_URL);
    res.setHeader('Cache-Control', 'no-store');
    return res.status(303).end();
  }

  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  if (overLimit(ip || 'unknown')) {
    return send(res, 429, { error: 'You\'ve sent a few messages already. Please wait 10 minutes and try again.' });
  }

  const body = typeof req.body === 'object' && req.body ? req.body : {};

  // Honeypot: hidden from people, often filled by bots. Pretend success.
  if (clean(body.website, 200)) return send(res, 200, { ok: true });

  const f = {};
  for (const k of Object.keys(LIMITS)) f[k] = clean(body[k], LIMITS[k]);
  // `field` is the form field's name, so the page can show the error next to that field.
  if (!f.name) return send(res, 400, { error: 'Fill in your name.', field: 'name' });
  if (!EMAIL_RE.test(f.email)) return send(res, 400, { error: 'Enter a valid email address.', field: 'email' });
  if (!f.msg) return send(res, 400, { error: 'Write a message.', field: 'msg' });

  const { BREVO_API_KEY, EMAIL_FROM, CONTACT_TO } = process.env;
  if (!BREVO_API_KEY || !EMAIL_FROM || !CONTACT_TO) {
    console.error('contact: email is not configured');
    return send(res, 503, { error: 'Email is not set up yet.' });
  }

  try {
    if (!(await captchaOk(clean(body['cf-turnstile-response'], 4000), ip))) {
      return send(res, 400, { error: 'The security check failed. Please try again.' });
    }
  } catch (err) {
    console.error('contact: captcha check failed', err);
    return send(res, 502, { error: 'Could not check the captcha.' });
  }

  const about = f.piece || 'General question';
  const text = [
    'New message from sculpturemyra.com',
    '',
    `Name: ${f.name}`,
    `Email: ${f.email}`,
    `Phone: ${f.phone || '—'}`,
    `About: ${about}`,
    `Budget: ${f.price || '—'}`,
    '',
    f.msg,
  ].join('\n');

  try {
    const r = await fetch(BREVO_URL, {
      method: 'POST',
      headers: { 'api-key': BREVO_API_KEY, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        sender: { name: 'Sculpture Myra website', email: EMAIL_FROM },
        to: CONTACT_TO.split(',').map((email) => ({ email: email.trim() })).filter((t) => t.email),
        replyTo: { email: f.email, name: f.name },
        subject: `Sculpture Myra: ${about} (from ${f.name})`.slice(0, 200),
        textContent: text,
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) throw new Error(`Brevo ${r.status}: ${(await r.text()).slice(0, 300)}`);
  } catch (err) {
    console.error('contact: send failed', err);
    return send(res, 502, { error: 'Your message could not be sent.' });
  }
  return send(res, 200, { ok: true });
};
