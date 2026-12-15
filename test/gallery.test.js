// Checks the generated gallery pages (gallery.html, gallery/*.html, from scripts/build.py). Run with `npm test`.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const galleries = ['gallery.html', ...fs.readdirSync(path.join(ROOT, 'gallery'))
  .filter((f) => f.endsWith('.html')).map((f) => `gallery/${f}`)];
const tileImgs = (src) => [...src.matchAll(/<a class="tile"[^>]*>.*?<img ([^>]*)>/g)].map((m) => m[1]);

test('the first 3 gallery tiles load eagerly, the first with high priority; the rest stay lazy', () => {
  assert.ok(galleries.length >= 4);
  for (const f of galleries) {
    const imgs = tileImgs(read(f));
    assert.ok(imgs.length > 3, f);
    imgs.forEach((a, i) => {
      assert.match(a, i < 3 ? /loading="eager"/ : /loading="lazy"/, `${f} tile ${i}`);
      assert.equal(/fetchpriority="high"/.test(a), i === 0, `${f} tile ${i}`);
    });
  }
});

test('the home page tiles stay lazy (its hero image is the LCP there)', () => {
  const imgs = tileImgs(read('index.html'));
  assert.ok(imgs.length > 0);
  for (const a of imgs) {
    assert.match(a, /loading="lazy"/);
    assert.doesNotMatch(a, /fetchpriority/);
  }
});
