// Form fields must stay visible: WCAG 1.4.11 (3:1 at a control's edge) and 1.4.3 (4.5:1 for text).
// axe checks neither field borders nor placeholders. Run with `npm test`.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const css = fs.readFileSync(path.join(__dirname, '..', 'css', 'site.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const color = (name) => (css.match(new RegExp(`--${name}:\\s*(#[0-9a-f]{6})\\b`, 'i')) || assert.fail(`no --${name}`))[1];
const rule = (selector) => (css.split('}').map((r) => r.split('{')).find(([s]) => s.trim() === selector) || assert.fail(`no rule for ${selector}`))[1];

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

test('field borders are at least 3:1 against the page and the field', () => {
  const [, name] = rule('input, select, textarea').match(/border: 1px solid var\(--([\w-]+)\)/);
  for (const bg of ['ground', 'paper']) {
    const ratio = contrast(color(name), color(bg));
    assert.ok(ratio >= 3, `--${name} on --${bg} is ${ratio.toFixed(2)}:1`);
  }
});

test('placeholder text is at least 4.5:1 against the field', () => {
  const body = rule('::placeholder');
  assert.match(body, /opacity: 1;/); // Firefox fades placeholders by default
  const ratio = contrast(color(body.match(/color: var\(--([\w-]+)\)/)[1]), color('paper'));
  assert.ok(ratio >= 4.5, `${ratio.toFixed(2)}:1`);
});
