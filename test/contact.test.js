// Unit tests for api/contact.js. Run with `npm test` (node:test, no dependencies).
// fetch is stubbed, so nothing reaches Google or Brevo.
const { test, beforeEach, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const MODULE = path.join(__dirname, '..', 'api', 'contact.js');
const ENV_KEYS = ['BREVO_API_KEY', 'EMAIL_FROM', 'CONTACT_TO', 'TURNSTILE_SECRET_KEY', 'VERCEL_URL', 'VERCEL_BRANCH_URL', 'VERCEL_ENV'];
const realFetch = globalThis.fetch;
let savedEnv;
let calls; // [{ url, init }]
let siteverify; // the JSON the stubbed siteverify returns

// A fresh copy of the module for each test, so the rate limit's Map starts empty.
function load() {
  delete require.cache[require.resolve(MODULE)];
  return require(MODULE);
}

function post(handler, { headers = {}, body = {} } = {}) {
  const req = {
    method: 'POST',
    headers: { origin: 'https://www.sculpturemyra.com', 'x-forwarded-for': '203.0.113.7', ...headers },
    body: { name: 'Ada', email: 'ada@example.com', msg: 'Hello', 'cf-turnstile-response': 'tok', ...body },
  };
  const res = {
    statusCode: 0, body: undefined, headers: {},
    setHeader(k, v) { this.headers[k] = v; },
    status(code) { this.statusCode = code; return this; },
    json(b) { this.body = b; return this; },
    end() { this.ended = true; return this; },
  };
  return handler(req, res).then(() => res);
}

const brevoCalls = () => calls.filter((c) => c.url.startsWith('https://api.brevo.com/'));

beforeEach(() => {
  savedEnv = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
  for (const k of ENV_KEYS) delete process.env[k];
  Object.assign(process.env, {
    BREVO_API_KEY: 'test-brevo-key', EMAIL_FROM: 'site@example.com', CONTACT_TO: 'myra@example.com',
    TURNSTILE_SECRET_KEY: 'test-turnstile-secret', VERCEL_URL: 'sculpture-myra-abc123.vercel.app',
  });
  calls = [];
  siteverify = { success: true, hostname: 'www.sculpturemyra.com' };
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    if (String(url).startsWith('https://challenges.cloudflare.com/turnstile/')) {
      return { ok: true, json: async () => siteverify };
    }
    return { ok: true, status: 201, text: async () => '{}', json: async () => ({}) };
  };
});

afterEach(() => {
  globalThis.fetch = realFetch;
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k];
    else process.env[k] = savedEnv[k];
  }
  mock.restoreAll();
  mock.timers.reset();
});

test('a normal submission from the site is sent (200)', async () => {
  const res = await post(load());
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, { ok: true });
  assert.equal(brevoCalls().length, 1);
});

test('the bare domain and the deployment URL are accepted too', async () => {
  const handler = load();
  for (const origin of ['https://sculpturemyra.com', 'https://sculpture-myra-abc123.vercel.app']) {
    siteverify.hostname = new URL(origin).hostname;
    const res = await post(handler, { headers: { origin, 'x-forwarded-for': origin } });
    assert.equal(res.statusCode, 200, origin);
  }
});

test('the branch preview URL is accepted when VERCEL_BRANCH_URL is set', async () => {
  process.env.VERCEL_BRANCH_URL = 'sculpture-myra-git-feature-team.vercel.app';
  siteverify.hostname = 'sculpture-myra-git-feature-team.vercel.app';
  const res = await post(load(), { headers: { origin: 'https://sculpture-myra-git-feature-team.vercel.app' } });
  assert.equal(res.statusCode, 200);
  assert.equal(brevoCalls().length, 1);
});

test('a foreign Origin gets 403 and no email is sent', async () => {
  const res = await post(load(), { headers: { origin: 'https://evil.example' } });
  assert.equal(res.statusCode, 403);
  assert.equal(calls.length, 0);
});

test('a look-alike Origin gets 403', async () => {
  const handler = load();
  for (const origin of ['https://sculpturemyra.com.evil.example', 'https://evilsculpturemyra.com', 'null']) {
    const res = await post(handler, { headers: { origin } });
    assert.equal(res.statusCode, 403, origin);
  }
  assert.equal(calls.length, 0);
});

test('without Origin, the Referer host decides', async () => {
  const handler = load();
  const ok = await post(handler, { headers: { origin: undefined, referer: 'https://www.sculpturemyra.com/contact.html' } });
  assert.equal(ok.statusCode, 200);
  const bad = await post(handler, { headers: { origin: undefined, referer: 'https://evil.example/contact.html' } });
  assert.equal(bad.statusCode, 403);
});

test('a post with neither Origin nor Referer gets 403', async () => {
  const res = await post(load(), { headers: { origin: undefined } });
  assert.equal(res.statusCode, 403);
  assert.equal(calls.length, 0);
});

test('GET still gets 405', async () => {
  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
  await load()({ method: 'GET', headers: {} }, res);
  assert.equal(res.statusCode, 405);
});

test('the 6th POST from the same IP within 10 minutes gets 429', async () => {
  mock.timers.enable({ apis: ['Date'], now: 1_000_000 });
  const handler = load();
  for (let i = 1; i <= 5; i++) {
    const res = await post(handler);
    assert.equal(res.statusCode, 200, `post ${i}`);
    mock.timers.tick(60 * 1000);
  }
  const sixth = await post(handler);
  assert.equal(sixth.statusCode, 429);
  assert.match(sixth.body.error, /wait 10 minutes/);
  assert.equal(brevoCalls().length, 5);

  const other = await post(handler, { headers: { 'x-forwarded-for': '198.51.100.9' } });
  assert.equal(other.statusCode, 200, 'another IP is not affected');
});

test('the limit frees up once the oldest post is 10 minutes old', async () => {
  mock.timers.enable({ apis: ['Date'], now: 1_000_000 });
  const handler = load();
  for (let i = 0; i < 5; i++) await post(handler);
  assert.equal((await post(handler)).statusCode, 429);
  mock.timers.tick(10 * 60 * 1000);
  assert.equal((await post(handler)).statusCode, 200);
});

test('a siteverify success with a foreign hostname is rejected', async () => {
  siteverify = { success: true, hostname: 'evil.example' };
  const res = await post(load());
  assert.equal(res.statusCode, 400);
  assert.equal(brevoCalls().length, 0);
});

test('a siteverify success with no hostname is rejected', async () => {
  siteverify = { success: true };
  const res = await post(load());
  assert.equal(res.statusCode, 400);
  assert.equal(brevoCalls().length, 0);
});

test('a failed siteverify is rejected', async () => {
  siteverify = { success: false, hostname: 'www.sculpturemyra.com' };
  const res = await post(load());
  assert.equal(res.statusCode, 400);
  assert.equal(brevoCalls().length, 0);
});

test('with no secret in production, the post is sent but an error is logged each time', async () => {
  delete process.env.TURNSTILE_SECRET_KEY;
  process.env.VERCEL_ENV = 'production';
  const error = mock.method(console, 'error', () => {});
  const handler = load();
  for (let i = 1; i <= 2; i++) {
    const res = await post(handler);
    assert.equal(res.statusCode, 200);
    assert.equal(error.mock.callCount(), i);
    assert.match(String(error.mock.calls[i - 1].arguments[0]), /TURNSTILE_SECRET_KEY/);
  }
  assert.equal(calls.filter((c) => c.url.startsWith('https://www.google.com/')).length, 0);
});

test('with no secret outside production, nothing is logged', async () => {
  delete process.env.TURNSTILE_SECRET_KEY;
  process.env.VERCEL_ENV = 'preview';
  const error = mock.method(console, 'error', () => {});
  const res = await post(load());
  assert.equal(res.statusCode, 200);
  assert.equal(error.mock.callCount(), 0);
});

// A form submitted without JavaScript (card 9F8y78uZ): the browser posts urlencoded fields to /api/contact.
const FORM = 'application/x-www-form-urlencoded';

test('a form post without JavaScript is sent back to the page with a status only (303), and nothing is emailed', async () => {
  const res = await post(load(), {
    headers: { 'content-type': FORM },
    body: { name: 'Test Person', email: 't@example.com', phone: '555 0100', msg: 'hello there', 'cf-turnstile-response': '' },
  });
  assert.equal(res.statusCode, 303);
  assert.ok(res.ended);
  const loc = res.headers.Location;
  assert.equal(loc, '/contact.html?status=needs-js#needs-js');
  for (const v of ['Test', 'example.com', '555', 'hello']) assert.ok(!loc.includes(v), `${v} leaked into ${loc}`);
  assert.equal(calls.length, 0, 'no captcha or Brevo call');
});

test('form posts do not depend on the captcha secret being set', async () => {
  delete process.env.TURNSTILE_SECRET_KEY;
  const handler = load();
  for (const type of [FORM, `${FORM}; charset=UTF-8`, 'multipart/form-data; boundary=x']) {
    const res = await post(handler, { headers: { 'content-type': type } });
    assert.equal(res.statusCode, 303, type);
  }
  assert.equal(calls.length, 0);
});

test('form posts do not use up the rate limit', async () => {
  const handler = load();
  for (let i = 0; i < 8; i++) await post(handler, { headers: { 'content-type': FORM } });
  const res = await post(handler, { headers: { 'content-type': 'application/json' } });
  assert.equal(res.statusCode, 200);
});

test('a cross-site form post still gets 403', async () => {
  const res = await post(load(), { headers: { 'content-type': FORM, origin: 'https://evil.example' } });
  assert.equal(res.statusCode, 403);
  assert.equal(res.headers.Location, undefined);
});

test('the JSON post from the page script is still emailed', async () => {
  const res = await post(load(), { headers: { 'content-type': 'application/json' } });
  assert.equal(res.statusCode, 200);
  assert.equal(brevoCalls().length, 1);
});
