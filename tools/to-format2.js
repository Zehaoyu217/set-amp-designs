#!/usr/bin/env node
/* SET amp designs: one-time converter from design record format 1 to format 2 (designs composed of modules).
     node tools/to-format2.js            convert data/designs/*.json in place; the originals go to tests/fixtures/format1/
     node tools/to-format2.js --dry      print what would change, write nothing
   Stages keep their v1 fields; each cathode, load, coupling and follower becomes a module slot { use, params, part }.
   What format 1 kept in free text (supplies, diode counts, the fixed-bias voltage) comes from the table below,
   read from each record's own words. A record already in format 2 is left alone. No dependencies. Code licence: MIT. */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const DRY = process.argv.includes('--dry');

const BIAS = { bypassed: 'cathode-rc', unbypassed: 'cathode-r', 'filament-bias': 'filament-bias', diodes: 'diode-bias', led: 'diode-bias', fixed: 'fixed-bias' };

/* Per design: what the v1 text says, as structure. stage: extra slot fields by stage index; supplies: the rails,
   each with the module that makes it where the record names one (bplus and heater modules arrive with Phase 3). */
const EXTRA = {
  'plinth-45': {
    input: { use: 'input-volume', params: { r_ohm: 10000 }, part: 'khozmo-attenuator' },
    stage: {
      0: { feed: 'c3g-feed', heater: { feed: 'heater-c3g' } },
      1: { feed: 'bplus', filament: { feed: 'fil-45' }, biasPart: 'vishay-rh10' }
    },
    supplies: [
      { id: 'bplus', rail: 'B+', per: 'amp' },
      { id: 'c3g-feed', rail: 'C3g feed', use: 'rc-decouple', params: { r_ohm: 7500, c_uF: 100 }, from: 'bplus', per: 'channel' },
      { id: 'fil-45', rail: '45 filaments', use: 'coleman-filament-regulator', params: { a: 1.5, filament_v: 2.5, raw_v: 7 }, per: 'valve' },
      { id: 'heater-c3g', rail: 'C3g heaters', per: 'amp' }
    ]
  },
  'bartola-26-gen3': {
    input: { use: 'input-volume', params: { r_ohm: 100000 } },
    stage: { 0: { feed: 'ht', filament: { feed: 'fil-26', note: 'The 26 is rated 1.05 A; the author runs it at 800 mA.' }, biasParams: { filament_a: 0.8 }, dropAc: true } },
    supplies: [
      { id: 'raw-ht', rail: 'Raw HT', v: 260, how: 'Not described by the author: recorded as 260 V raw, source not given.' },
      { id: 'ht', rail: 'HT', use: 'salas-sshv2', params: { v_in: 260, v_out: 165, shunt_mA: 25, load_mA: 6 }, from: 'raw-ht' },
      { id: 'fil-26', rail: 'Filament', use: 'coleman-filament-regulator', params: { a: 0.8, filament_v: 1.5, raw_v: 16, bias_v: 8 }, per: 'valve' }
    ]
  },
  'bartola-300b-se': {
    input: { use: 'input-grid-leak', params: { r_ohm: 47000 } },
    stage: {
      0: { feed: 'hv', heater: { feed: 'heater-d3a' }, biasParams: { n: 3 }, biasPart: 'wolfspeed-c3d02060' },
      1: { use: 'bartola-source-follower', params: { ia_mA: 15, series_ohm: 330 }, feeds: { pos: 'follower-25', neg: 'bias-200' } },
      2: { feed: 'hv', filament: { feed: 'fil-300b' }, biasParams: { v: -76 }, biasFeed: 'bias-reg' }
    },
    supplies: [
      { id: 'hv', rail: 'HT' },
      { id: 'bias-200', rail: 'Bias', v: -200, how: '−200 V rail. Bias transformers by JMS.' },
      { id: 'bias-reg', rail: 'Fixed bias', v: -76, how: 'Fixed-bias regulator Reg1 gives −76 V from the −200 V rail.', from: 'bias-200' },
      { id: 'follower-25', rail: 'Follower' },
      { id: 'fil-300b', rail: '300B filament', per: 'valve' },
      { id: 'heater-d3a', rail: 'D3a heater' }
    ]
  }
};

function convert(d) {
  const x = EXTRA[d.id];
  if (!x) throw new Error(`${d.id}: no conversion table; add one to EXTRA`);
  const o = {};
  // keep the field order of v1, with format first and the new blocks where the old ones were
  o.format = 2;
  for (const k of Object.keys(d)) {
    if (k === 'input') o.input = Object.assign({}, x.input, { text: d.input });
    else if (k === 'stages') {
      const lastValve = d.stages.map(s => s.kind !== 'follower').lastIndexOf(true);
      o.stages = d.stages.map((s, i) => stage(s, i, x.stage[i] || {}, i === lastValve));
    }
    else if (k === 'supply') o.supplies = supplies(d.supply, x.supplies, d.id);
    else o[k] = d[k];
  }
  return o;
}

function stage(s, i, x, last) {
  if (s.kind === 'follower') {
    const o = { label: s.label, use: x.use, params: x.params, rin_ohm: s.rin_ohm };
    if (x.feeds) o.feeds = x.feeds;
    if (s.note) o.note = s.note;
    return o;
  }
  const o = {};
  for (const k of Object.keys(s)) {
    if (k === 'cathode') {
      const c = s.cathode, b = { use: BIAS[c.kind] };
      const p = Object.assign({}, c.r_ohm != null ? { r_ohm: c.r_ohm } : {}, c.c_uF != null ? { c_uF: c.c_uF } : {}, x.biasParams || {});
      if (Object.keys(p).length) b.params = p;
      if (x.biasPart) b.part = x.biasPart;
      if (x.biasFeed) b.feed = x.biasFeed;
      if (c.note) b.note = c.note;
      o.bias = b;
    } else if (k === 'load') o.load = load(s.load, last);
    else if (k === 'couple') {
      const c = s.couple, cp = { use: 'capacitor-coupling', params: { c_uF: c.c_uF, rg_ohm: c.rg_ohm } };
      if (c.note) cp.note = c.note;
      o.couple = cp;
    } else if (k === 'filament') { /* the filament is fed from a supply below */ }
    else if (k === 'rk_ac_ohm' && x.dropAc) { /* the filament-bias module carries it */ }
    else o[k] = s[k];
  }
  if (x.feed) o.feed = x.feed;
  if (x.filament) o.filament = x.filament;
  if (x.heater) o.heater = x.heater;
  return o;
}

function load(L, last) {
  const LOADS = { resistor: 'resistor-load', ccs: 'ccs-load', choke: 'choke-load' };
  let use;
  if (L.kind === 'transformer') use = last ? 'output-transformer' : 'interstage-transformer';
  else if (L.kind === 'mu-follower') use = L.part === 'bartola-gyrator' ? 'bartola-gyrator' : null;
  else use = LOADS[L.kind];
  if (!use) throw new Error(`no module for load kind ${L.kind}`);
  const o = { use };
  const params = {};
  for (const k of Object.keys(L)) {
    if (k === 'kind') continue;
    if (['part', 'connection', 'copper_note', 'lp_note', 'assumed_note', 'note'].includes(k)) o[k] = L[k];
    else if (use === 'bartola-gyrator' && (k === 'r_dyn_ohm' || k === 'rout_ohm')) continue;   // the module's assumed values
    else params[k] = L[k];
  }
  if (Object.keys(params).length) o.params = params;
  return o;
}

function supplies(v1, table, id) {
  const byRail = Object.fromEntries((v1 || []).map(r => [r.rail, r]));
  const used = new Set();
  const out = table.map(t => {
    // the v1 row this supply came from has the same rail name; a supply the v1 text only mentions has none
    const src = byRail[t.rail];
    if (src) used.add(src.rail);
    const o = { id: t.id, rail: t.rail };
    const v = t.v != null ? t.v : src && src.v, mA = src && src.mA;
    if (v != null) o.v = v;
    if (mA != null) o.mA = mA;
    o.how = t.how || (src && src.how) || '';
    for (const k of ['use', 'params', 'from', 'per']) if (t[k] != null) o[k] = t[k];
    return o;
  });
  (v1 || []).forEach(r => { if (!used.has(r.rail)) throw new Error(`${id}: supply row "${r.rail}" has nowhere to go`); });
  return out;
}

function main() {
  const dir = path.join(ROOT, 'data/designs'), fix = path.join(ROOT, 'tests/fixtures/format1');
  if (!DRY) fs.mkdirSync(fix, { recursive: true });
  for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.json')).sort()) {
    const d = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    if (d.format === 2) { console.log(`${f}: already format 2`); continue; }
    const o = convert(d);
    if (DRY) { console.log(`--- ${f}\n` + JSON.stringify(o, null, 1).slice(0, 3000)); continue; }
    fs.writeFileSync(path.join(fix, f), JSON.stringify(d, null, 1) + '\n');
    fs.writeFileSync(path.join(dir, f), JSON.stringify(o, null, 1) + '\n');
    console.log(`${f}: format 2 (original kept in tests/fixtures/format1/)`);
  }
}

if (require.main === module) main();
module.exports = { convert };
