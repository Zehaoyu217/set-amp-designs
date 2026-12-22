/* What the site says was done to its records. An AI reads each design and valve from its source, once or a second time;
   "checked" is kept for a person who compares a record with its source, and nothing may claim that before one has.
   Run: node --test. Code licence: MIT. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
globalThis.window = globalThis;
require(path.join(ROOT, 'app', 'data.js'));
const D = globalThis.SET_DATA, records = D.designs.concat(D.tubes);
const person = records.filter(r => r.status === 'checked');

test('every design and valve says how far its reading has gone, and since when', () => {
  for (const r of records) {
    assert.ok(['to_check', 'read_twice', 'checked'].includes(r.status), `${r.id}: ${r.status}`);
    assert.ok(!('checked' in r), `${r.id}: the day it was read goes in "read"`);
    if (r.status !== 'to_check') assert.match(String(r.read), /^\d{4}-\d\d-\d\d$/, `${r.id}: read ${r.read}`);
  }
});

test('no record says more than the log of readings holds', () => {
  const log = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools', 'content', 'readings.json'), 'utf8')).readings;
  const ids = new Set(records.map(r => r.id)), read = { ai: new Set(), person: new Set() };
  for (const x of log) {
    assert.ok(x.readers > 0 && x.found <= x.planted, `${x.day}: ${x.found} of ${x.planted} by ${x.readers}`);
    for (const id of x.records) { assert.ok(ids.has(id), `the log names ${id}, which is no record`); read[x.who].add(id); }
  }
  for (const r of records) {
    if (r.status === 'read_twice') assert.ok(read.ai.has(r.id), `${r.id} says it was read twice`);
    if (r.status === 'checked') assert.ok(read.person.has(r.id), `${r.id} says a person checked it`);
  }
});

test('the pages and the README claim a person\'s check only where a person has made one', () => {
  const texts = ['README.md', 'tools/content/README.md', 'app/app.js'].concat(fs.readdirSync(path.join(ROOT, 'app', 'pages')).map(f => 'app/pages/' + f)).map(f => [f, fs.readFileSync(path.join(ROOT, f), 'utf8')]);
  for (const [f, s] of texts) assert.ok(!/once a person has read/.test(s), `${f} says a person has read the records`);
  const readme = texts[0][1];
  assert.match(readme, /An AI reads them/);
  assert.equal(/No record is marked checked yet\./.test(readme), person.length === 0, `README against ${person.length} records marked checked`);
});
