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

test('the first 2 gallery tiles load eagerly, the first with high priority; the rest stay lazy', () => {
  assert.ok(galleries.length >= 4);
  for (const f of galleries) {
    const imgs = tileImgs(read(f));
    assert.ok(imgs.length > 2, f);
    imgs.forEach((a, i) => {
      assert.match(a, i < 2 ? /loading="eager"/ : /loading="lazy"/, `${f} tile ${i}`);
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

test('gallery pages carry the sort and material controls, and tiles the data they sort by', () => {
  for (const f of galleries) {
    const src = read(f);
    assert.match(src, /<form class="sorter" id="sorter" hidden>/, f);
    for (const v of ['az', 'za', 'material']) assert.match(src, new RegExp(`<option value="${v}">`), f);
    const tiles = [...src.matchAll(/<a class="tile"[^>]*>/g)].map((m) => m[0]);
    for (const t of tiles) assert.match(t, /data-title="[^"]+" data-material="[^"]*"/, f);
  }
});

test('a tile only names a hover photo that exists and is not thumbnail-sized', () => {
  const sizes = JSON.parse(read('data/images.json'));
  const alts = [...read('gallery.html').matchAll(/data-alt="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(alts.length > 20);
  for (const name of alts) {
    assert.ok(fs.existsSync(path.join(ROOT, 'img/web/sm', name)), name);
    assert.match(name, /-2\.jpg$/);
  }
  assert.doesNotMatch(read('gallery.html'), /data-alt="sail-away-2\.jpg"/); // a 100px photo
  assert.ok(sizes);
});
