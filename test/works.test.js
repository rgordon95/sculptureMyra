// Checks the generated work pages (works/*.html, from scripts/build.py). Run with `npm test`.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const WORKS = path.join(__dirname, '..', 'works');
const pages = fs.readdirSync(WORKS).filter((f) => f.endsWith('.html'))
  .map((f) => ({ f, html: fs.readFileSync(path.join(WORKS, f), 'utf8') }));

test('meta descriptions have no raw inch marks', () => {
  for (const { f, html } of pages) {
    const desc = html.match(/<meta name="description" content="([^"]*)">/)[1];
    assert.doesNotMatch(desc, /&quot;|"/, f);
  }
});

test('parsed dimensions show as "H × W × D in" and match the JSON-LD', () => {
  let checked = 0;
  for (const { f, html } of pages) {
    const ld = JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/)[1]);
    if (!ld.height) continue;
    const want = `${ld.height.value} × ${ld.width.value} × ${ld.depth.value} in (H × W × D)`;
    const spoken = `${ld.height.value} inches high, ${ld.width.value} inches wide, ${ld.depth.value} inches deep`;
    assert.ok(html.includes(`<dt>Dimensions</dt><dd><span aria-hidden="true">${want}</span>` +
      `<span class="sr-only">${spoken}</span></dd>`), `${f}: expected ${want}`);
    assert.ok(html.includes(`, ${ld.height.value} × ${ld.width.value} × ${ld.depth.value} inches.">`), f);
    checked++;
  }
  assert.ok(checked > 50, `only ${checked} pages had dimensions`);
});
