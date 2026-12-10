// The two web fonts are self-hosted in fonts/: no page or CSP should point at Google Fonts. Run with `npm test`.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const html = ['.', 'gallery', 'works'].flatMap((d) => fs.readdirSync(path.join(ROOT, d))
  .filter((f) => f.endsWith('.html')).map((f) => path.join(d, f)));

test('no page loads Google Fonts, and every page preloads the self-hosted heading font', () => {
  assert.ok(html.length > 60);
  for (const f of html) {
    const src = read(f);
    assert.doesNotMatch(src, /fonts\.(googleapis|gstatic)\.com/, f);
    assert.match(src, /<link rel="preload" href="[./]*fonts\/marcellus-latin-400\.woff2" as="font" type="font\/woff2" crossorigin>/, f);
  }
});

test('every font file site.css names exists, with its licence', () => {
  const urls = [...read('css/site.css').matchAll(/url\(\.\.\/(fonts\/[^)]+)\)/g)].map((m) => m[1]);
  assert.equal(urls.length, 2);
  for (const u of urls) assert.ok(fs.existsSync(path.join(ROOT, u)), u);
  for (const l of ['fonts/OFL-Marcellus.txt', 'fonts/OFL-HankenGrotesk.txt']) assert.match(read(l), /SIL OPEN FONT LICENSE Version 1\.1/, l);
});

test("the CSP allows fonts only from 'self'", () => {
  const csp = JSON.parse(read('vercel.json')).headers.flatMap((h) => h.headers)
    .find((h) => h.key === 'Content-Security-Policy').value;
  assert.match(csp, /font-src 'self';/);
  assert.doesNotMatch(csp, /fonts\.(googleapis|gstatic)\.com/);
});
