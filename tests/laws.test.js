/* The layout law, checked in the source (the browser half is in tests/e2e.js). Run: node --test
   - no `margin: auto` and no `max-width` on blocks (a media query's condition is not a rule);
   - no underlines, and no rules drawn between blocks (border-top / border-bottom / <hr>);
   - margins and gaps from the ladder 8, 16, 24, 32, 48, 64 px or var(--s1..s6); under 8 px is allowed only as
     spacing between the lines of one component;
   - page code sets no margin or max-width inline.
   Code licence: MIT. */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const css = fs.readFileSync(path.join(ROOT, 'app', 'style.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
// declarations only: drop @media conditions, keep what is inside their braces
const decls = [];
css.replace(/([^{}]+)\{([^{}]*)\}/g, function (m, sel, body) {
  body.split(';').forEach(function (d) { var i = d.indexOf(':'); if (i > 0) decls.push({ sel: sel.trim().replace(/^@media[^{]*$/, ''), prop: d.slice(0, i).trim(), val: d.slice(i + 1).trim() }); });
  return m;
});
const LADDER = [0, 8, 16, 24, 32, 48, 64];

test('the stylesheet has declarations to check', () => { assert.ok(decls.length > 100, decls.length); });

test('no margin: auto and no max-width on blocks', () => {
  const bad = decls.filter(d => (/^margin/.test(d.prop) && /\bauto\b/.test(d.val)) || d.prop === 'max-width');
  assert.deepStrictEqual(bad.map(d => d.sel + ' { ' + d.prop + ': ' + d.val + ' }'), []);
});

test('no underlines and no rules between blocks', () => {
  const bad = decls.filter(d => (d.prop === 'text-decoration' && !/none/.test(d.val)) || /^border-(top|bottom)$/.test(d.prop) || (d.prop === 'border' && !/^(0|none)$/.test(d.val) && !/\b(input|select|seg)\b/.test(d.sel) && !/select|input/.test(d.sel)));
  assert.deepStrictEqual(bad.map(d => d.sel + ' { ' + d.prop + ': ' + d.val + ' }'), []);
});

test('margins and gaps come from the spacing ladder', () => {
  const bad = [];
  decls.filter(d => /^(margin(-top|-bottom|-left|-right)?|gap|row-gap|column-gap)$/.test(d.prop)).forEach(d => {
    d.val.split(/\s+/).forEach(v => {
      if (/^var\(--s[1-6]\)$/.test(v) || v === '0' || v === 'auto') return;
      const m = v.match(/^(-?\d+(?:\.\d+)?)px$/);
      if (m && (LADDER.indexOf(+m[1]) >= 0 || Math.abs(+m[1]) < 8)) return;
      bad.push(d.sel + ' { ' + d.prop + ': ' + d.val + ' }');
    });
  });
  assert.deepStrictEqual(bad, []);
});

test('page code sets no margin or max-width inline', () => {
  const dir = path.join(ROOT, 'app');
  const files = ['app.js'].concat(fs.readdirSync(path.join(dir, 'pages')).map(f => 'pages/' + f)).concat(fs.readdirSync(path.join(dir, 'views')).map(f => 'views/' + f));
  const bad = [];
  files.forEach(f => {
    const src = fs.readFileSync(path.join(dir, f), 'utf8');
    (src.match(/style="[^"]*"/g) || []).forEach(s => { if (/margin|max-width/.test(s)) bad.push(f + ': ' + s); });
    if (/<hr\b/.test(src)) bad.push(f + ': <hr>');
  });
  assert.deepStrictEqual(bad, []);
});
