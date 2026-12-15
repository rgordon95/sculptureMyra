// Checks the SEO tags of the generated pages (from scripts/build.py). Run with `npm test`.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const html = ['.', 'gallery', 'works'].flatMap((d) => fs.readdirSync(path.join(ROOT, d))
  .filter((f) => f.endsWith('.html')).map((f) => path.join(d, f)));
// The live site is served from www; the bare domain redirects there, so every absolute URL must use www.
const WWW = 'https://www.sculpturemyra.com/';

test('canonical and og:url point at the www host, at the page itself', () => {
  let checked = 0;
  for (const f of html) {
    const src = read(f);
    const canon = src.match(/<link rel="canonical" href="([^"]+)">/);
    const og = src.match(/<meta property="og:url" content="([^"]+)">/);
    if (!canon) { assert.equal(og, null, f); continue; }
    const want = WWW + (f === 'index.html' ? '' : f.split(path.sep).join('/'));
    assert.equal(canon[1], want, f);
    assert.equal(og[1], want, f);
    checked++;
  }
  assert.ok(checked > 60, `only ${checked} pages had a canonical`);
});

test('no generated page, sitemap or robots.txt names the bare domain', () => {
  for (const f of [...html, 'sitemap.xml', 'robots.txt']) assert.doesNotMatch(read(f), /https?:\/\/sculpturemyra\.com/, f);
});

test('every sitemap <loc> and the robots.txt Sitemap line use the www host', () => {
  const locs = [...read('sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  assert.ok(locs.length > 60);
  for (const l of locs) assert.ok(l.startsWith(WWW), l);
  assert.match(read('robots.txt'), /^Sitemap: https:\/\/www\.sculpturemyra\.com\/sitemap\.xml$/m);
});
