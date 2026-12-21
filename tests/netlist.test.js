/* Netlist export (E11, SPEC D15). The netlist the bench writes for Plinth 45 against ngspice's run of that netlist:
   gain within 0.1 dB and H2 within 1 dB of the bench (the SPEC's round trip). Every design's netlist, and a pentode
   stage's, in a shape ngspice and LTspice read: ASCII, plain numbers (no SPICE suffixes: "M" is milli), every valve
   and inductor it names defined, no name twice, no node with one connection. And what the round trip found: a stage
   drives the next grid's leak, and the resistor after the last coupling capacitor sits across the load.
   Past the clip (E16): every design at 130 % of its clip against ngspice, level within 0.5 dB and THD within a tenth.
   The stored runs are rewritten by node tools/spice.js --fixture and --clip-fixture (they need ngspice). Run: node --test.
   Code licence: MIT. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const B = require(path.join(ROOT, 'app', 'bench.js'));
const Ds = require(path.join(ROOT, 'app', 'designs.js'));
const M = require(path.join(ROOT, 'app', 'modules.js'));
const W = require(path.join(ROOT, 'app', 'work.js'));
const N = require(path.join(ROOT, 'app', 'netlist.js'));
globalThis.window = globalThis;
require(path.join(ROOT, 'app', 'data.js'));
const D = globalThis.SET_DATA;
const by = l => Object.fromEntries(l.map(x => [x.id, x]));
const tubes = by(D.tubes), designs = by(D.designs), modules = by(D.modules), parts = by(D.parts);
Ds.setModules(modules);
M.setParts(parts);
const env = { tubes, modules, parts };
const db = x => 20 * Math.log10(x);
const par = (a, b) => a * b / (a + b);
const FX = path.join(ROOT, 'tests', 'fixtures', 'netlist');

// an EF86 line stage (as tests/extensions.test.js has it), and two of them in a row
const ef86 = { tube: 'ef86', va_v: 100, ia_mA: 1.5, vg2_v: 120, load: { kind: 'resistor', r_ohm: 100000 }, couple: { c_uF: 1, rg_ohm: 470000 } };
const pentode = ck => ({ id: 'ef86-' + ck, name: 'EF86 line stage', type: 'preamp', load: { ohms: 100000 },
  stages: [Object.assign({ label: 'Line stage', cathode: ck === 'bypassed' ? { kind: 'bypassed', c_uF: 100 } : { kind: 'unbypassed' } }, ef86)] });
const twoPentodes = { id: 'ef86-two', name: 'two EF86', type: 'preamp', load: { ohms: 100000 },
  stages: [Object.assign({ label: 'First', cathode: { kind: 'unbypassed' } }, ef86), Object.assign({ label: 'Second', cathode: { kind: 'unbypassed' } }, ef86)] };

test('E11: Plinth 45\'s netlist is the one ngspice ran, and the bench is within 0.1 dB of its gain and 1 dB of its H2', () => {
  const fx = JSON.parse(fs.readFileSync(path.join(FX, 'plinth-45.json'), 'utf8'));
  const ev = W.evaluate(designs[fx.design], env, { unit: 'V', value: fx.level_v_rms });
  const r = N.write(designs[fx.design], ev, Object.assign({ tubes }, fx.opts));
  assert.equal(r.text, fs.readFileSync(path.join(FX, fx.netlist), 'utf8'),
    'the netlist is not the one ngspice ran: if the change is meant, run node tools/spice.js --fixture (it needs ngspice)');
  const g = db(fx.run.fundamental_v_pk / r.bench.voutPk), h2 = db(fx.run.h2_v_pk / fx.run.fundamental_v_pk) - db(r.bench.h2);
  assert.ok(Math.abs(g) < 0.1, `gain: ngspice ${g.toFixed(4)} dB from the bench`);
  assert.ok(Math.abs(h2) < 1, `H2: ngspice ${h2.toFixed(3)} dB from the bench`);
});

// a netlist's blocks (the top level, then each .subckt): ports, params, and each element's nodes and values
const NODES = { R: 2, C: 2, L: 2, V: 2, I: 2, B: 2, E: 4, K: 0, D: 2 };
const PLAIN = /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i;
function blocks(text) {
  const top = { name: '', ports: [], params: [], els: [] }, out = [top];
  let cur = top;
  for (const line of text.split('\n')) {
    const t = line.trim().split(/\s+/), k = (t[0] || '').toLowerCase();
    if (!k || k[0] === '*') continue;
    if (k === '.subckt') {
      const pi = t.findIndex(x => /^params:$/i.test(x));
      cur = { name: t[1].toUpperCase(), ports: t.slice(2, pi < 0 ? t.length : pi), params: pi < 0 ? [] : t.slice(pi + 1), els: [] };
      out.push(cur);
    } else if (k === '.ends') cur = top;
    else if (k[0] !== '.') {
      const c = k[0].toUpperCase();
      cur.els.push(c === 'X' ? { name: t[0], kind: c, nodes: t.slice(1, -1), sub: t[t.length - 1].toUpperCase(), rest: [] }
                             : { name: t[0], kind: c, nodes: t.slice(1, 1 + (NODES[c] || 0)), rest: t.slice(1 + (NODES[c] || 0)) });
    }
  }
  return out;
}
function check(text, where) {
  assert.ok(/^[\n\x20-\x7E]*$/.test(text), where + ': not ASCII only');
  assert.ok(text.endsWith('\n.end\n'), where + ': does not end with .end');
  assert.match(text, /^\.tran \S+ \S+ \S+/m, where);
  assert.match(text, /^\.four 1000 V\(out\)$/m, where);
  const bs = blocks(text), subs = Object.fromEntries(bs.slice(1).map(b => [b.name, b]));
  assert.ok(bs[0].els.some(e => e.name === 'RLOAD' && e.nodes[0] === 'out'), where + ': no load at out');
  for (const b of bs) {
    const w = where + (b.name ? ', .subckt ' + b.name : ''), names = new Set(), count = {};
    const add = n => { n = n.toLowerCase(); count[n] = (count[n] || 0) + 1; };
    b.ports.forEach(add);
    b.params.forEach(p => assert.match(p.split('=')[1] || '', PLAIN, `${w}: param ${p}`));
    for (const e of b.els) {
      assert.ok(e.kind in NODES || e.kind === 'X', `${w}: ${e.name} is not an element this exporter writes`);
      assert.ok(!names.has(e.name.toUpperCase()), `${w}: ${e.name} twice`);
      names.add(e.name.toUpperCase());
      e.nodes.forEach(add);
      if ('RCL'.includes(e.kind)) assert.match(e.rest[0] || '', /^\{.+\}$/.test(e.rest[0]) ? /./ : PLAIN, `${w}: ${e.name} value ${e.rest[0]}`);
      if (e.kind === 'E') assert.match(e.rest[0] || '', PLAIN, `${w}: ${e.name} gain`);
      if (e.kind === 'B') {
        assert.match(e.rest[0] || '', /^[IV]=/, `${w}: ${e.name}`);
        // a port its expression reads is in use (a valve without capacitances reads its grid only there); an inner
        // node read only there would float
        const ports = new Set(b.ports.map(p => p.toLowerCase()));
        for (const m of e.rest.join(' ').matchAll(/V\(([^,)]+)(?:,([^)]+))?\)/gi)) [m[1], m[2]].forEach(n => { if (n && ports.has(n.toLowerCase())) add(n); });
      }
      if ('VI'.includes(e.kind)) {
        const s = e.rest.join(' ');
        assert.match(s, /^DC \S+/, `${w}: ${e.name} has no DC value`);
        assert.match(e.rest[1], PLAIN, `${w}: ${e.name} DC ${e.rest[1]}`);
        const sin = /SIN\(([^)]*)\)/.exec(s);
        if (sin) sin[1].trim().split(/\s+/).forEach(x => assert.match(x, PLAIN, `${w}: ${e.name} SIN ${x}`));
      }
      if (e.kind === 'X') {
        assert.ok(subs[e.sub], `${w}: ${e.name} names ${e.sub}, which is not defined`);
        assert.equal(e.nodes.length, subs[e.sub].ports.length, `${w}: ${e.name} has ${e.nodes.length} nodes, ${e.sub} ${subs[e.sub].ports.length}`);
      }
    }
    // a diode names a model the netlist defines (E16's grid branch)
    for (const e of b.els.filter(x => x.kind === 'D')) assert.ok(new RegExp('^\\.model\\s+' + e.rest[0] + '\\s+D\\(', 'im').test(text), `${w}: ${e.name} names model ${e.rest[0]}, which is not defined`);
    for (const e of b.els.filter(x => x.kind === 'K')) {
      e.rest.slice(0, 2).forEach(l => assert.ok(/^L/i.test(l) && names.has(l.toUpperCase()), `${w}: ${e.name} couples ${l}, which is not an inductor here`));
      assert.match(e.rest[2] || '', PLAIN, `${w}: ${e.name} coupling`);
    }
    for (const [n, c] of Object.entries(count)) if (n !== '0') assert.ok(c >= 2, `${w}: node ${n} has one connection`);
  }
}

test('E11: every design\'s netlist, and a pentode stage\'s, is one ngspice and LTspice read', () => {
  const recs = D.designs.concat([pentode('unbypassed'), pentode('bypassed'), twoPentodes]);
  for (const rec of recs) {
    const ev = W.evaluate(rec, env, { unit: 'V', value: 0.2 });
    const r = N.write(rec, ev, { tubes, date: '2026-12-20', variant: 'B' });
    assert.equal(r.file, rec.id + '-b.cir');
    check(r.text, rec.id);
    // one sub-circuit per valve, the bench's operating points in the header, and the supply as built where it is modelled
    const valves = new Set(ev.chain.stages.filter(s => s.kind === 'triode').map(s => s.tubeId + 'x' + (s.units || 1)));   // E17: per valve and unit count
    assert.equal((r.text.match(/^\.subckt TUBE_/gm) || []).length, valves.size, rec.id);
    ev.chain.stages.forEach((s, i) => { if (s.kind === 'triode') assert.ok(r.text.includes('stage ' + (i + 1) + ' '), rec.id + ' stage ' + (i + 1)); });
  }
  const p = N.write(designs['plinth-45'], W.evaluate(designs['plinth-45'], env, { unit: 'V', value: 0.2 }), { tubes });
  assert.match(p.text, /^\*XPSU n_c3g_feed n_bplus PSU$/m);
  // a pentode's screen follows its cathode, so an unbypassed cathode does not move the screen against it
  const u = N.write(pentode('unbypassed'), W.evaluate(pentode('unbypassed'), env, { unit: 'V', value: 0.2 }), { tubes });
  assert.match(u.text, /^ESCR1 sx1 0 k1 0 1$/m);
  assert.match(u.text, /^VSCR1 s1 sx1 DC 120$/m);
});

/* E17: n units in parallel have their own sub-circuit, TUBE_<id>_X<n>: one unit's model with KG1 over n (the bench's), n
   grids' current past 0 V (RGI over n, the diode's area n) and n times the capacitances. */
test('E17: units in parallel have their own sub-circuit, scaled as the bench scales them', () => {
  const rec = designs['bartola-3b7'], ev = W.evaluate(rec, env, { unit: 'V', value: 0.2 }), r = N.write(rec, ev, { tubes });
  const one = tubes['3b7'], sub = r.text.match(/^\.subckt TUBE_3B7_X2 P G K params: .*$/m);
  assert.ok(sub, 'the 3B7 pair has its own sub-circuit');
  const kg1 = Number(sub[0].match(/KG1=(\S+)/)[1]), mu = Number(sub[0].match(/MU=(\S+)/)[1]);
  assert.ok(Math.abs(kg1 - one.model.kg1 / 2) <= 1e-5 * kg1, `KG1 ${kg1} is half of one section's ${one.model.kg1}`);
  assert.ok(Math.abs(mu - one.model.mu) <= 1e-5 * mu, 'µ stays');
  const body = r.text.slice(sub.index, r.text.indexOf('.ends TUBE_3B7_X2'));
  assert.match(body, /^RGI G GD 1000$/m, 'two grids: RGI halved');
  assert.match(body, /^DG GD K DGRID m=2$/m, 'two grids: two diodes in parallel');
  assert.match(body, new RegExp('^CGP G P ' + String(Number((2 * one.capacitance_pF.grid_plate * 1e-12).toPrecision(6))).replace(/[.+]/g, '\\$&') + '$', 'm'), 'twice the grid-to-plate capacitance');
  assert.match(r.text, /^XV1 \S+ \S+ \S+ TUBE_3B7_X2$/m, 'the stage uses it');
  assert.ok(!/^\.subckt TUBE_3B7 /m.test(r.text), 'no single-section sub-circuit is left over');
});

test('E11: a stage drives the next grid\'s leak, and the resistor after the last coupling capacitor sits across the load', () => {
  let ch = Ds.toChain(pentode('bypassed'), tubes, {});
  B.prepare(ch);
  assert.ok(Math.abs(ch.stages[0].rNext / par(470000, 100000) - 1) < 1e-12);
  assert.ok(Math.abs(ch.stages[0].R / par(100000, par(470000, 100000)) - 1) < 1e-12);
  ch = Ds.toChain(twoPentodes, tubes, {});
  B.prepare(ch);
  assert.equal(ch.stages[0].rNext, 470000);
  // a follower's own input resistance, when the record gives one, is what the stage before it drives
  const fol = designs['bartola-300b-se'], c3 = Ds.toChain(Ds.normalize(fol), tubes, {});
  B.prepare(c3);
  assert.equal(c3.stages[0].rNext, c3.stages[1].rIn);
  // the netlist has the same resistors
  const t = N.write(twoPentodes, W.evaluate(twoPentodes, env, { unit: 'V', value: 0.2 }), { tubes }).text;
  assert.match(t, /^RGL1 in2 0 470000$/m);
  assert.match(t, /^RGL2 out 0 470000$/m);
  assert.match(t, /^RLOAD out 0 100000$/m);
});

test('E16: past the clip every design is within 0.5 dB of ngspice\'s level and a tenth of its THD', () => {
  const fx = JSON.parse(fs.readFileSync(path.join(FX, 'past-clip.json'), 'utf8'));
  assert.deepEqual(fx.rows.map(r => r.design).sort(), Object.keys(designs).sort(), 'every design has its run');
  for (const r of fx.rows) {
    const ev = W.evaluate(designs[r.design], env, { unit: 'V', value: r.level_v_rms });
    assert.ok(ev.dl.clipped, r.design + ' is past its clip');
    const lv = db(r.ngspice.fundamental_v_pk / (ev.dl.voutRms * Math.SQRT2)), thd = 100 * ev.dl.thd;
    assert.ok(Math.abs(lv) <= 0.5, `${r.design}: level ${lv.toFixed(3)} dB from ngspice's`);
    assert.ok(Math.abs(thd - r.ngspice.thd_pct) <= 0.1 * r.ngspice.thd_pct, `${r.design}: THD ${thd.toFixed(3)} % against ngspice's ${r.ngspice.thd_pct} %`);
  }
});
