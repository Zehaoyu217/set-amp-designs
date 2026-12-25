/* SET amp designs: a chain and its supply as a SPICE netlist (E11, SPEC D15). One global: Netlist. Code licence: MIT.

   Netlist.write(rec, ev, opts) -> { text, file, vinPk, bench }
     rec   the design record the bench holds (format 1 or 2)
     ev    the bench's evaluation of it, as Work.evaluate returns it: { n, chain, res, dl, tree }
     opts  { tubes: fitted tube records by id, name, variant, date }

   The netlist is an independent check of the bench, not a second model of it. Every valve is the bench's own fitted
   model as a behavioural source; every part is the record's, at its value. Where the bench takes something as given,
   the netlist states it the same way and says so in a comment:
   - each stage sits at the bench's operating point: its rail is the voltage that point needs (Bench.supplyFor), its
     cathode resistor the value that gives the bench's bias with the fitted model (the record's value beside it);
   - a pentode's screen is held at the stage's screen voltage above its cathode, as the bench holds it, or fed through
     the record's own resistor and capacitor from the voltage that puts it there (E30);
   - a follower is the gain block the bench takes it for; a current-source or gyrator load is a current source with
     its dynamic resistance (and, for a gyrator, a unity follower of the record's output resistance);
   - the record's supplies, as their models give them, are a block to switch to;
   - past 0 V each grid conducts through Koren's branch, a diode (DGRID: IS 1 nA, RS 1 ohm) in series with RGI = 2 kohm,
     the bench's E16; a source whose own resistance the chain knows drives the input through it (RSRC).
   It runs in ngspice and LTspice alike: B sources (I=expr), a diode, .subckt with params:, .tran and .four; numbers plain or with
   an exponent, never a SPICE suffix ("M" is milli); every pwr() base clamped at zero (ngspice keeps a negative base's
   sign, LTspice does not); ASCII only. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./bench.js'));
  else root.Netlist = factory(root.Bench);
})(typeof self !== 'undefined' ? self : this, function (Bench) {
  'use strict';

  var HZ = 1000;                                 // the test tone
  function num(x) { return String(Number(Number(x).toPrecision(6))); }
  var ASCII = { 'Ω': 'ohm', 'µ': 'u', 'μ': 'u', '·': '-', '–': '-', '—': '-', '−': '-', '×': 'x', '²': '2', '³': '3', '°': ' deg', '‘': "'", '’': "'",
                '“': '"', '”': '"', '…': '...', 'é': 'e', 'è': 'e', 'ü': 'u', 'ö': 'o', 'ä': 'a', '≈': '~', '≤': '<=', '≥': '>=', '→': '->', '½': '1/2', '±': '+/-' };
  function ascii(s) { return String(s == null ? '' : s).replace(/[\r\n\t]+/g, ' ').replace(/[^\x20-\x7E]/g, function (c) { return ASCII[c] != null ? ASCII[c] : ''; }); }
  // a comment, wrapped at about 110 characters
  function cm(s) {
    var words = ascii(s).split(' '), out = [], line = '*';
    words.forEach(function (w) { if (line.length + w.length + 1 > 112 && line !== '*') { out.push(line); line = '*  '; } line += ' ' + w; });
    out.push(line);
    return out.join('\n');
  }
  // a valve's subcircuit; n units in parallel (E17) have their own, TUBE_<id>_X<n>
  function subName(id, n) { return 'TUBE_' + String(id).toUpperCase().replace(/[^A-Z0-9]+/g, '_') + (n > 1 ? '_X' + n : ''); }
  function ohms(r) { return r >= 1e6 ? num(r / 1e6) + ' Mohm' : r >= 1e3 ? num(r / 1e3) + ' kohm' : num(r) + ' ohm'; }

  // ------------------------------------------------------------------ valves
  function capsOf(t) {
    var c = t.capacitance_pF || {};
    function pick() { for (var i = 0; i < arguments.length; i++) if (c[arguments[i]] != null) return c[arguments[i]]; return null; }
    return { gk: pick('grid_cathode', 'grid_filament', 'input'), gp: pick('grid_plate'), pk: pick('plate_cathode', 'plate_filament', 'output') };
  }
  /* t: the valve's record (for n units in parallel, as Bench.parallelTube gives it: capacitances n times); p: the model
     the bench runs (already n units: kg1 over n). Past 0 V the n grids draw n times one grid's current: RGI over n and
     n diodes in parallel (m=n, which ngspice and LTspice both read), as gridDrive has it. */
  function valve(t, p, n) {
    n = n > 1 ? n : 1;
    var name = subName(t.id, n), c = capsOf(t), L = [];
    if (p.law === 'pentode') {
      L.push('.subckt ' + name + ' P G2 G K params: MU=' + num(p.mu) + ' EX=' + num(p.ex) + ' KG1=' + num(p.kg1) + ' KP=' + num(p.kp) + ' KVB=' + num(p.kvb) + ' KG2=' + num(p.kg2));
      L.push(cm(t.name + ": Koren's pentode with the bench's fitted parameters; MU is the screen-to-grid factor."));
      L.push('B1 P K I=2*pwr(max(V(G2,K),0)/KP*ln(1+exp(min(KP*(1/MU+V(G,K)/max(V(G2,K),0.001)),500))),EX)/KG1*atan(max(V(P,K),0)/KVB)');
      L.push('B2 G2 K I=pwr(max(V(G,K)+max(V(G2,K),0)/MU,0),EX)/KG2');
    } else if (p.law === 'power') {
      L.push('.subckt ' + name + ' P G K params: MU=' + num(p.mu) + ' KK=' + num(p.k) + ' NN=' + num(p.n || 1.5));
      L.push(cm(t.name + ': the power law the bench uses for it, Ia = k (Vg + Va/mu)^n.'));
      L.push('B1 P K I=KK*pwr(max(V(G,K)+V(P,K)/MU,0),NN)');
    } else {
      L.push('.subckt ' + name + ' P G K params: MU=' + num(p.mu) + ' EX=' + num(p.ex) + ' KG1=' + num(p.kg1) + ' KP=' + num(p.kp) + ' KVB=' + num(p.kvb));
      L.push(cm(t.name + ": Koren's triode with the bench's fitted parameters."));
      L.push('B1 P K I=2*pwr(max(V(P,K),0)/KP*ln(1+exp(min(KP*(1/MU+V(G,K)/sqrt(KVB+V(P,K)*V(P,K))),500))),EX)/KG1');
    }
    if (n > 1) L.push(cm(n + ' units in parallel, plates, grids and cathodes joined: one unit\'s model with ' + (p.law === 'power' ? 'KK times ' + n : 'KG1' + (p.law === 'pentode' ? ' and KG2' : '') + ' over ' + n) + ' (E17).'));
    L.push(cm("Grid current past 0 V: Koren's branch, as the bench has it (E16)" + (n > 1 ? ', for ' + n + ' grids: RGI over ' + n + ', ' + n + ' diodes in parallel' : '') + '.'));
    L.push('RGI G GD ' + num(Bench.GRID.rgi / n));
    L.push('DG GD K DGRID' + (n > 1 ? ' m=' + n : ''));
    if (c.gk != null) L.push('CGK G K ' + num(c.gk * 1e-12));
    if (c.gp != null) L.push('CGP G P ' + num(c.gp * 1e-12));
    if (c.pk != null) L.push('CPK P K ' + num(c.pk * 1e-12));
    if (c.gk != null || c.gp != null || c.pk != null) L.push(cm('Capacitances from the sheet, in farads.'));
    L.push('.ends ' + name);
    return L.join('\n');
  }

  // ------------------------------------------------------------------ the supply as built
  /* A rectifier as the supply model has it: a valve by Child's law through its rated point, a diode as a fixed drop and
     a resistance (smoothed over 20 mV so the simulator can step through it). pol -1: a negative supply, reversed. */
  function rectifier(nm, a, k, law, pol) {
    var x = pol < 0 ? 'V(' + k + ',' + a + ')' : 'V(' + a + ',' + k + ')', from = pol < 0 ? k : a, to = pol < 0 ? a : k;
    if (law.law === 'valve') {
      var kk = (law.drop_mA / 1000) / Math.pow(law.drop_v, 1.5);
      return 'B' + nm + ' ' + from + ' ' + to + ' I=' + num(kk) + '*pwr(max(' + x + ',0),1.5)';
    }
    var vf = law.vf_v != null ? law.vf_v : 0.9, rd = Math.max(law.r_ohm || 0, 0.01);
    return 'B' + nm + ' ' + from + ' ' + to + ' I=0.02*ln(1+exp(min((' + x + '-' + num(vf) + ')/0.02,500)))/' + num(rd);
  }
  function ladderSupply(id, node, o, L) {
    var cfg = o.sim && o.sim.cfg; if (!cfg) return false;
    var pol = o.v < 0 ? -1 : 1, vpk = cfg.v_rms * Math.SQRT2, hz = cfg.hz || 50, r = cfg.r_ohm || 0, law = cfg.rect || { law: 'diode' }, t = id.replace(/[^A-Za-z0-9]+/g, '');
    var c1 = 'c1_' + t;
    L.push(cm(o.rail + ': ' + (cfg.wave === 'bridge' ? 'a bridge on one winding' : cfg.wave === 'half' ? 'half-wave' : 'full-wave, centre-tapped') + ', ' + num(cfg.v_rms) + ' V rms' +
      (cfg.wave === 'ct' ? ' a side' : '') + ' at ' + hz + ' Hz, ' + num(r) + ' ohm of winding (the primary\'s reflected in), ' +
      (law.law === 'valve' ? 'a valve rectifier by Child\'s law through its rated ' + num(law.drop_v) + ' V at ' + num(law.drop_mA) + ' mA' : 'silicon at ' + num(law.vf_v != null ? law.vf_v : 0.9) + ' V a diode') + '.'));
    if (cfg.wave === 'bridge') {
      L.push('VW_' + t + ' wa_' + t + ' wb_' + t + ' DC 0 SIN(0 ' + num(vpk) + ' ' + hz + ')');
      L.push('RWA_' + t + ' wb_' + t + ' wc_' + t + ' ' + num(Math.max(r, 0.001)));
      L.push('RLK1_' + t + ' wa_' + t + ' 0 1e9');
      L.push('RLK2_' + t + ' wc_' + t + ' 0 1e9');
      L.push(rectifier('R1_' + t, 'wa_' + t, c1, law, pol), rectifier('R2_' + t, 'wc_' + t, c1, law, pol));
      L.push(rectifier('R3_' + t, '0', 'wa_' + t, law, pol), rectifier('R4_' + t, '0', 'wc_' + t, law, pol));
    } else {
      L.push('VA_' + t + ' wa_' + t + ' 0 DC 0 SIN(0 ' + num(vpk) + ' ' + hz + ')');
      L.push('RA_' + t + ' wa_' + t + ' ra_' + t + ' ' + num(Math.max(r, 0.001)));
      L.push(rectifier('RA_' + t, 'ra_' + t, c1, law, pol));
      if (cfg.wave !== 'half') {
        L.push('VB_' + t + ' wb_' + t + ' 0 DC 0 SIN(0 ' + num(vpk) + ' ' + hz + ' 0 0 180)');
        L.push('RB_' + t + ' wb_' + t + ' rb_' + t + ' ' + num(Math.max(r, 0.001)));
        L.push(rectifier('RB_' + t, 'rb_' + t, c1, law, pol));
      }
    }
    var lad = cfg.ladder, prev = c1, k = 1;
    lad.forEach(function (e, i) {
      if (i === 0) { L.push('C1_' + t + ' ' + c1 + ' 0 ' + num(e.c_uF * 1e-6)); return; }
      if (i % 2 === 1) {
        var next = i === lad.length - 2 ? node : 'c' + (k + 1) + '_' + t;
        if (e.l_h) { L.push('L' + k + '_' + t + ' ' + prev + ' l' + k + '_' + t + ' ' + num(e.l_h)); L.push('RL' + k + '_' + t + ' l' + k + '_' + t + ' ' + next + ' ' + num(Math.max(e.dcr_ohm || 0, 0.001))); }
        else L.push('RS' + k + '_' + t + ' ' + prev + ' ' + next + ' ' + num(e.r_ohm));
        prev = next;
      } else { L.push('C' + (k + 1) + '_' + t + ' ' + prev + ' 0 ' + num(e.c_uF * 1e-6)); k++; }
    });
    if (lad.length === 1) L.push('RJ_' + t + ' ' + c1 + ' ' + node + ' 0.001');
    return true;
  }
  /* The record's supplies that feed the stages, as their models give them: rectifier ladders, R-C droppers, shunt
     regulators (an ideal source at their output). Filament and heater supplies are DC and regulated: left out. The other
     channel's current, on a supply the channels share, is a current sink. */
  function supplyBlock(ev, feeds) {
    var T = ev.tree && !ev.tree.error ? ev.tree : null, recs = {}, L = [], done = {}, ok = true, missing = [];
    (ev.n.supplies || []).forEach(function (s) { recs[s.id] = s; });
    function nodeOf(id) { return 'n_' + id.replace(/[^A-Za-z0-9]+/g, '_'); }
    function emit(id) {
      if (done[id]) return; done[id] = true;
      var s = recs[id], o = T && T.supplies[id];
      if (!s || !o || !o.modelled) { ok = false; missing.push(s ? s.rail : id); return; }
      var m = s.use || '', nd = nodeOf(id);
      if (o.sim && o.sim.cfg) { if (!ladderSupply(id, nd, o, L)) { ok = false; missing.push(s.rail); return; } }
      else if (s.from && recs[s.from] && s.params && s.params.r_ohm != null && s.params.c_uF != null) {
        emit(s.from);
        L.push(cm(s.rail + ': ' + ohms(s.params.r_ohm) + ' from ' + recs[s.from].rail + ', ' + num(s.params.c_uF) + ' uF to ground.'));
        L.push('RD_' + nd + ' ' + nodeOf(s.from) + ' ' + nd + ' ' + num(s.params.r_ohm));
        L.push('CD_' + nd + ' ' + nd + ' 0 ' + num(s.params.c_uF * 1e-6));
      } else if (/regulator|shunt/.test(m) || (s.params && s.params.v_out != null)) {
        L.push(cm(s.rail + ': its regulator as an ideal source at ' + num(o.v) + ' V (the regulator itself is not modelled here).'));
        L.push('VREG_' + nd + ' ' + nd + ' 0 DC ' + num(o.v));
      } else { ok = false; missing.push(s.rail); return; }
      if ((s.per || 'amp') === 'amp' && o.drawn_mA > 0) {
        L.push(cm('The other channel draws ' + num(o.drawn_mA / 2) + ' mA from ' + s.rail + '.'));
        L.push('IOTHER_' + nd + ' ' + nd + ' 0 DC ' + num(o.drawn_mA / 2000));
      }
    }
    feeds.forEach(function (f) { if (f) emit(f); });
    return { ok: ok, lines: L, missing: missing, nodeOf: nodeOf };
  }

  // ------------------------------------------------------------------ the chain
  function write(rec, ev, opts) {
    opts = opts || {};
    var n = ev.n, ch = JSON.parse(JSON.stringify(ev.chain)), tubes = opts.tubes || {};
    Bench.prepare(ch);
    var st = ch.stages, last = st.length - 1, out = [], subs = [], seen = {}, rails = [], feeds = [];
    var vinPk = ev.dl.vinPk, sim = Bench.simulate(ch, vinPk, 128), zl = ch.load.ohms;
    var bench = { gainDb: ev.res.gainDb, vinPk: vinPk, voutPk: sim.voutPk, levelDb: 20 * Math.log10(sim.voutPk / vinPk), h2: sim.dist.h2, h3: sim.dist.h3, thd: sim.dist.thd };
    var db = function (x) { return x > 0 ? num(20 * Math.log10(x)) + ' dB' : 'nil'; };
    var nm = opts.name || n.name || n.id;

    // the DC each input must sit at: 0, or a fixed-bias stage's grid (through a follower before it, at the follower's gain)
    // (standing on a return resistor of its own, the cathode is that much above ground, and the grid's bias with it)
    var onto = function (s) { return (s.vg || 0) + (s.rk_ac > 0 ? (s.ik != null ? s.ik : s.ia) * s.rk_ac : 0); };
    var ref = st.map(function (s, i) {
      // E22: or the voltage above ground its grid leak returns to
      if (s.kind === 'triode') return s.cathode && s.cathode.kind === 'fixed' ? onto(s) : st[i - 1] && st[i - 1].couple && st[i - 1].couple.lift || 0;
      var nx = st[i + 1];
      return nx && nx.kind === 'triode' && nx.cathode && nx.cathode.kind === 'fixed' ? onto(nx) / (s.gain || 1) : 0;
    });
    function refNode(i) { return i > last ? '0' : ref[i] ? 'ref' + (i + 1) : '0'; }
    function inNode(i) { return i > last ? 'out' : 'in' + (i + 1); }

    // header: what this is, and the bench's numbers to set beside .four
    out.push('* ' + ascii(nm) + (opts.variant ? ', variant ' + opts.variant : '') + ': the chain as the bench takes it, for ngspice or LTspice');
    out.push(cm('Exported by SET amp designs' + (opts.date ? ' on ' + opts.date : '') + '. Design: ' + (n.name || n.id) + (n.designer ? ' by ' + (n.designer.name || n.designer) : '') +
      (n.source && n.source.url ? ', ' + n.source.url : '') + '. Content licence CC BY-NC-SA 4.0, as the design record; for study, not for sale.'));
    out.push('*');
    out.push(cm('The bench, to set beside the .four lines this prints for V(out): a ' + HZ + ' Hz tone of ' + num(vinPk * 1e3) + ' mV peak at the input gives ' +
      num(sim.voutPk) + ' V peak into ' + num(zl) + ' ohm (' + num(bench.levelDb) + ' dB); second harmonic ' + db(bench.h2) + ', third ' + db(bench.h3) +
      ', THD ' + num(bench.thd * 100) + ' %. Small-signal gain ' + num(bench.gainDb) + ' dB.'));
    out.push(cm('Operating points, plate and grid from the cathode (a directly heated valve: from its filament\'s mid-point): ' + st.map(function (s, i) {
      if (s.kind !== 'triode') return 'stage ' + (i + 1) + ' a follower of gain ' + num(s.gain);
      return 'stage ' + (i + 1) + ' ' + (tubes[s.tubeId] ? tubes[s.tubeId].name : s.tubeId) + ' ' + num(s.va) + ' V ' + num(s.ia * 1e3) + ' mA, grid ' + num(s.vg) + ' V' + (s.screen ? ', screen ' + num(s.screen.v) + ' V' : '');
    }).join('; ') + '.'));
    out.push(cm('Run: ngspice -b this-file.cir, or open it in LTspice. Valve models: the bench\'s own fits, as behavioural sources.'));
    out.push('');

    // valves
    st.forEach(function (s) {
      var key = subName(s.tubeId, s.units);
      if (s.kind !== 'triode' || seen[key]) return;
      seen[key] = true;
      subs.push(valve(Bench.parallelTube(tubes[s.tubeId] || { id: s.tubeId, name: s.tubeId }, s.units), s.tube, s.units));
    });

    // the input
    var inp = n.input || {}, rv = Bench.stepOf(ch) ? Bench.stepOf(ch).rg : inp.r_ohm || (inp.params || {}).r_ohm, rsrc = ch.source && ch.source.rsrc > 0 ? ch.source.rsrc : 0;
    out.push(cm('Input: a ' + HZ + ' Hz tone (AC 1 for an .ac run).'));
    // a source with its own output resistance: the tone behind it (what grid current loads, E16)
    var vinAt = function (node, ref) {
      if (!rsrc) return 'VIN ' + node + ' ' + ref + ' DC 0 AC 1 SIN(0 ' + num(vinPk) + ' ' + HZ + ')';
      return 'VIN vsrc ' + ref + ' DC 0 AC 1 SIN(0 ' + num(vinPk) + ' ' + HZ + ')\nRSRC vsrc ' + node + ' ' + num(rsrc) + '\n' + cm("The source's own output resistance.");
    };
    // E34: a step-up transformer first: perfect coupling, with its leakage and its windings' capacitance beside the secondary
    var tin = Bench.stepOf(ch);
    if (tin) {
      var sec = tin.pot ? 'src' : inNode(0), cold = tin.pot ? '0' : refNode(0), lin = tin.lp || 1000;
      out.push('VIN vsrc 0 DC 0 AC 1 SIN(0 ' + num(vinPk) + ' ' + HZ + ')', 'RSRC vsrc tia ' + num(Math.max(rsrc, 0.001)), cm(rsrc ? "The source's own output resistance." : 'An ideal source: its own resistance is not known.'));
      out.push(cm('The input transformer, 1 : ' + num(tin.n) + ', ' + num(tin.rp) + ' and ' + num(tin.rs) + ' ohm of copper, ' + num(lin) + ' H; ' + num(tin.ll * 1e3) + ' mH of leakage and ' + num(tin.cs_pF) + ' pF at the secondary' + (tin.rz > 0 && tin.cz_pF > 0 ? ', damped by ' + ohms(tin.rz) + ' with ' + num(tin.cz_pF) + ' pF' : '') + '.'));
      out.push('RPIN tia tib ' + num(Math.max(tin.rp, 0.001)), 'LPIN tib 0 ' + num(lin), 'LSIN tic ' + cold + ' ' + num(lin * tin.n * tin.n), 'KIN LPIN LSIN 1');
      out.push('LLIN tic tid ' + num(Math.max(tin.ll, 1e-9)), 'RSIN tid ' + sec + ' ' + num(Math.max(tin.rs, 0.001)));
      if (tin.cs_pF > 0) out.push('CSIN ' + sec + ' ' + cold + ' ' + num(tin.cs_pF * 1e-12));
      if (tin.rz > 0 && tin.cz_pF > 0) out.push('RZIN ' + sec + ' tiz ' + num(tin.rz), 'CZIN tiz ' + cold + ' ' + num(tin.cz_pF * 1e-12));
    }
    if (tin && !tin.pot) { if (tin.rg > 0) out.push('RIN1 ' + inNode(0) + ' ' + refNode(0) + ' ' + num(tin.rg)); }
    else if ((inp.kind === 'volume' || tin) && rv) {
      if (!tin) out.push(vinAt('src', '0'));
      out.push(cm('The volume control, ' + ohms(rv) + ': VOL 1 is full, as the bench takes it.'));
      out.push('.param VOL=1');
      out.push('RVOLA src ' + inNode(0) + ' {max(' + num(rv) + '*(1-VOL),0.001)}');
      out.push('RVOLB ' + inNode(0) + ' ' + refNode(0) + ' {max(' + num(rv) + '*VOL,0.001)}');
    } else {
      out.push(vinAt(inNode(0), refNode(0)));
      if (rv) out.push('RIN1 ' + inNode(0) + ' ' + refNode(0) + ' ' + num(rv));
    }
    out.push('');

    st.forEach(function (s, i) {
      var r = n.stages[i] || {}, j = i + 1, gin = inNode(i), nxIn = inNode(i + 1), nxRef = refNode(i + 1), on;
      var label = r.label || ('Stage ' + j);
      // the DC an input sits at, where something returns to it (a stage a follower drives directly takes the follower's)
      var refUsed = new RegExp('\\sref' + j + '(\\s|$)');
      if (ref[i] && out.some(function (l) { return refUsed.test(l); })) rails.push('VBIAS' + j + ' ref' + j + ' 0 DC ' + num(ref[i]) + '\n' + cm('The DC the input of stage ' + j + ' sits at: ' + (ref[i] > 0 ? 'the voltage its grid leak returns to' : 'the fixed bias') + ', as the bench takes it.'));
      feeds[i] = s.kind === 'triode' ? (r.feed || null) : null;
      if (s.kind === 'follower') {
        out.push(cm('Stage ' + j + ', ' + label + ': a follower, the gain block the bench takes it for: gain ' + num(s.gain) + ', output ' + ohms(s.rout || 0) + '.'));
        if (s.rIn && !(st[i - 1] && st[i - 1].couple && st[i - 1].couple.rg)) out.push('RIN' + j + ' ' + gin + ' ' + refNode(i) + ' ' + num(s.rIn));
        out.push('EF' + j + ' fo' + j + ' 0 ' + gin + ' 0 ' + num(s.gain));
        on = 'fx' + j;
        out.push('RFO' + j + ' fo' + j + ' ' + on + ' ' + num(Math.max(s.rout || 0, 0.001)));
      } else {
        var t = tubes[s.tubeId] || { name: s.tubeId }, c = s.cathode || { kind: 'bypassed' }, ck = c.kind || 'bypassed';
        var vk = Bench.cathodeV(s), ik = s.ik != null ? s.ik : s.ia, g = 'g' + j, k = ck === 'fixed' && !(s.rk_ac > 0) ? '0' : 'k' + j, p = 'p' + j, L = s.load;
        out.push(cm('Stage ' + j + ', ' + label + ': ' + t.name + ' at ' + num(s.va) + ' V and ' + num(s.ia * 1e3) + ' mA, grid ' + num(s.vg) + ' V.' +
          (s.vin ? (Bench.isDirect(st[i - 1]) ? ' Its grid is wired to the ' + (st[i - 1].load.kind === 'cathode' ? 'cathode' : 'plate') + ' before it, ' : ' Its grid leak returns to ') + num(s.vin) + ' V above ground; its cathode sits at ' + num(s.vk) + ' V.' : '')));
        if (r.grid_stopper_ohm) out.push('RGS' + j + ' ' + gin + ' ' + g + ' ' + num(r.grid_stopper_ohm)); else g = gin;
        out.push(s.tube.law === 'pentode' ? 'XV' + j + ' ' + p + ' s' + j + ' ' + g + ' ' + k + ' ' + subName(s.tubeId, s.units) : 'XV' + j + ' ' + p + ' ' + g + ' ' + k + ' ' + subName(s.tubeId, s.units));
        // the bypass capacitor: to ground, to the feed (ultrapath), or one to each (E26)
        var caps = function (node) {
          var up = c.toFeed ? 0 : c.up_uF || 0;
          out.push('CK' + j + ' ' + node + ' ' + (c.toFeed ? 'rail' + j : '0') + ' ' + num(((c.c_uF || 10000) - up) * 1e-6));
          if (up) { out.push('CU' + j + ' ' + node + ' rail' + j + ' ' + num(up * 1e-6)); out.push(cm('A second capacitor goes from the cathode to the feed.')); }
          if (c.toFeed) out.push(cm('Its capacitor goes to the feed, not to ground (ultrapath).'));
          if (!c.c_uF) out.push(cm('The record gives no bypass capacitor: a large one here.'));
        };
        // the cathode: the bench's bias, by the record's kind of network
        var rkDc = vk / ik, rac = L.kind === 'cathode' ? s.rkd : s.toK || s.rk_ac || 0, note = c.r != null ? ' (the record: ' + ohms(c.r) + ')' : '';
        if (ck === 'fixed' && s.rk_ac > 0) out.push('RKAC' + j + ' ' + k + ' 0 ' + num(s.rk_ac), cm('Fixed bias. The plate current returns through ' + ohms(s.rk_ac) + ', which feeds back; the bias source and the supply make up for the volts it stands on.'));
        else if (ck === 'fixed') out.push(cm('Fixed bias: the cathode to ground; the grid returns to the bias source.'));
        else if (ck === 'bypassed' && rac > 0 && rac < rkDc) {
          // part of the resistor unbypassed: the bench's AC resistance in series with the bypassed rest
          out.push('RKAC' + j + ' ' + k + ' kb' + j + ' ' + num(rac));
          out.push('RK' + j + ' kb' + j + ' 0 ' + num(rkDc - rac));
          caps('kb' + j);
          out.push(cm('The cathode resistors that give the bench\'s bias with the fitted model, ' + ohms(rac) + ' of them unbypassed' + note + '.'));
        } else if (ck === 'bypassed' || (ck === 'unbypassed' && (s.rk_auto || Math.abs(rac - rkDc) < 1e-6 * rkDc))) {
          out.push('RK' + j + ' ' + k + ' 0 ' + num(rkDc));
          out.push(cm('The cathode resistor that gives the bench\'s bias with the fitted model' + note + '.'));
          if (ck === 'bypassed') caps(k);
        } else {
          var why = ck === 'filament-bias' ? 'filament bias: the filament current in its return resistor' + note + ' holds the filament above ground'
                  : ck === 'diodes' || ck === 'led' ? 'the diodes in the cathode' : 'the cathode network';
          out.push(cm('The bias, ' + why + ': here a source of the bench\'s bias' + (rac ? ', in series with the ' + ohms(rac) + ' the plate current sees' : '') + '.'));
          if (rac) { out.push('VK' + j + ' kx' + j + ' 0 DC ' + num(vk - ik * rac)); out.push('RKAC' + j + ' ' + k + ' kx' + j + ' ' + num(rac)); }
          else out.push('VK' + j + ' ' + k + ' 0 DC ' + num(vk));
        }
        // a pentode's screen: held at its voltage above the cathode, its current back through the cathode network, as
        // the bench takes it (the bench adds the screen's signal current to the cathode's, rkScale)
        var Q = s.tube.law === 'pentode' && s.screen && s.screen.kind ? s.screen : null, vs2 = Q ? Q.v + vk : 0;
        if (Q && Q.kind === 'ref') rails.push('VSCR' + j + ' s' + j + ' 0 DC ' + num(vs2) + '\n' + cm('The screen of stage ' + j + ' on its reference: ' + num(vs2) + ' V above ground, held there.'));
        else if (Q) {
          // E30: through its own resistor, with its capacitor: a source that puts it where the bench has it
          out.push('RSCR' + j + ' sf' + j + ' s' + j + ' ' + num(Q.r)); out.push('CSCR' + j + ' s' + j + ' ' + (Q.to === 'cathode' ? k : '0') + ' ' + num(Q.c_uF * 1e-6));
          out.push(cm('The screen: ' + ohms(Q.r) + ' from its supply and ' + num(Q.c_uF) + ' uF to ' + (Q.to === 'cathode' ? 'the cathode' : 'ground') + ', at ' + num(vs2) + ' V.'));
          rails.push('VSCR' + j + ' sf' + j + ' 0 DC ' + num(vs2 + s.ig2 * Q.r) + '\n' + cm('What feeds the screen of stage ' + j + ': the voltage its operating point needs, from the bench' + (Q.feed ? ' (the record\'s feed: ' + Q.feed + ')' : '') + '.'));
        } else if (s.tube.law === 'pentode') rails.push((k === '0' ? 'VSCR' + j + ' s' + j + ' 0 DC ' + num(s.screen.v)
                                                           : 'ESCR' + j + ' sx' + j + ' 0 ' + k + ' 0 1\nVSCR' + j + ' s' + j + ' sx' + j + ' DC ' + num(s.screen.v)) + '\n' +
          cm('The screen of stage ' + j + ', ' + num(s.screen.v) + ' V above its cathode, held there as the bench holds it, its current returning through the cathode network (in the amplifier: its resistor, and a bypass capacitor to the cathode).'));
        // the plate load and what it hands on
        var vr = Bench.supplyFor(s), rail = 'rail' + j;
        if (vr == null) {
          var f = (n.supplies || []).filter(function (x) { return x.id === r.feed; })[0], T = ev.tree && !ev.tree.error && ev.tree.supplies[r.feed];
          vr = T && T.v != null ? T.v : f && f.v != null ? f.v : s.va + vk + 100;
        }
        if (ck === 'fixed' && s.rk_ac > 0) vr += ik * s.rk_ac;
        // E19: the driver before this stage hangs from a tap on its primary, whose lower part carries both plates' current
        var td = st[i - 1] && st[i - 1].tap > 0 && L.kind === 'transformer' && s.loopK ? st[i - 1] : null, tapFrac = td ? td.tap : 0;
        if (td) vr += (L.rp || 0) * tapFrac * td.ia;
        if (s.loop) {
          // this stage's rail is the tap: a source makes up the difference between the tap's DC and what the bench's point needs
          var nxS = st[i + 1], vTap = Bench.supplyFor(nxS) - (nxS.load.rp || 0) * s.tap * nxS.ia;
          rails.push('VTAP' + j + ' ' + rail + ' tap' + (j + 1) + ' DC ' + num(vr - vTap) + '\n' + cm('Stage ' + j + '\'s plate load hangs from the tap on the next stage\'s primary; this source trims the tap\'s DC to what the bench\'s operating point needs.'));
        } else rails.push('VRAIL' + j + ' ' + rail + ' 0 DC ' + num(vr) + '\n' + cm('Stage ' + j + '\'s supply: ' + (Bench.supplyFor(s) != null ? 'what its operating point needs, from the bench' : 'its feed') + (r.feed ? ' (the record\'s feed: ' + r.feed + ')' : '') + '.'));
        on = p;
        if (L.kind === 'transformer') {
          var lp = L.lp || 1000, n2 = L.ratio, tp = L.rp ? 'tp' + j : rail, ts = L.rs ? 'ts' + j : nxIn, top = Bench.hasTop(s), tw = top ? 'tw' + j : ts;
          out.push(cm('Plate load: a transformer of ' + num(n2) + ' : 1, ' + num(L.rp || 0) + ' ohm and ' + num(L.rs || 0) + ' ohm of copper, ' + (L.lp ? num(L.lp) + ' H' : 'no primary inductance on record: 1000 H here') +
            (L.damping ? ', ' + ohms(L.damping) + ' across the secondary' : '') + (L.invert ? '; secondary wired the other way round' : '') + '.'));
          if (td) {
            var fa = tapFrac, fb = 1 - tapFrac, rpp = Math.max(L.rp || 0, 0.001);
            out.push(cm('Its primary in two parts, ' + num(100 * fa) + ' % of the turns from the supply to the tap that feeds stage ' + i + '.'));
            out.push('RPA' + j + ' ' + rail + ' ta' + j + ' ' + num(rpp * fa)); out.push('LPA' + j + ' tap' + j + ' ta' + j + ' ' + num(lp * fa * fa));
            out.push('RPB' + j + ' tap' + j + ' tb' + j + ' ' + num(rpp * fb)); out.push('LP' + j + ' ' + p + ' tb' + j + ' ' + num(lp * fb * fb));
          } else {
            if (L.rp) out.push('RP' + j + ' ' + rail + ' ' + tp + ' ' + num(L.rp));
            out.push('LP' + j + ' ' + p + ' ' + tp + ' ' + num(lp));
          }
          out.push(L.invert ? 'LS' + j + ' ' + nxRef + ' ' + tw + ' ' + num(lp / (n2 * n2)) : 'LS' + j + ' ' + tw + ' ' + nxRef + ' ' + num(lp / (n2 * n2)));
          out.push('KT' + j + ' LP' + j + ' LS' + j + ' 1');
          if (td) { out.push('KTA' + j + ' LPA' + j + ' LS' + j + ' 1'); out.push('KTB' + j + ' LPA' + j + ' LP' + j + ' 1'); }
          // E35: its leakage and what the windings lose there, on the way out of the secondary, and their capacitance across it
          if (top) {
            out.push('LLK' + j + ' ' + tw + ' ' + ts + ' ' + num(L.ll)); if (L.loss > 0) out.push('RLK' + j + ' ' + tw + ' ' + ts + ' ' + num(L.loss));
            out.push('CSW' + j + ' ' + nxIn + ' ' + nxRef + ' ' + num(L.cs_pF * 1e-12), cm(num(L.ll * 1e3) + ' mH of leakage and ' + num(L.cs_pF) + ' pF at its secondary' + (L.loss > 0 ? ', ' + ohms(L.loss) + ' of losses beside the leakage' : '') + '.'));
          }
          if (L.rs) out.push('RS' + j + ' ' + ts + ' ' + nxIn + ' ' + num(L.rs));
          if (L.damping) out.push('RDAMP' + j + ' ' + nxIn + ' ' + nxRef + ' ' + num(L.damping));
          return out.push('');
        }
        if (L.kind === 'cathode') { out.push(cm('No plate load: the plate goes straight to the supply, and the output is the cathode (a cathode follower).')); out.push('RPL' + j + ' ' + rail + ' ' + p + ' 0.001'); on = k; }
        else if (L.kind === 'resistor') { out.push(cm('Plate load: ' + ohms(L.r) + '.')); out.push('RL' + j + ' ' + rail + ' ' + p + ' ' + num(L.r)); }
        else if (L.kind === 'srpp') {
          // E24: the valve on top, the stage's own type: its cathode on the lower plate through R2, its grid on that plate
          out.push(cm('Plate load: a second ' + t.name + ' on top (SRPP), at ' + num(s.pair.top.va) + ' V with ' + num(s.pair.top.vg) + ' V on its grid; ' + ohms(L.r2) + ' from its cathode to the lower plate, which its grid is wired to. The output is the ' + (L.out === 'plate' ? 'lower plate.' : 'upper cathode.')));
          out.push('RSR' + j + ' u' + j + ' ' + p + ' ' + num(L.r2));
          out.push('XU' + j + ' ' + rail + ' ' + p + ' u' + j + ' ' + subName(s.tubeId, s.units));
          if (L.out !== 'plate') on = 'u' + j;
        }
        else if (L.kind === 'choke') {
          out.push(cm('Plate load: a choke of ' + num(L.l) + ' H, ' + num(L.dcr || 0) + ' ohm.'));
          out.push('LCH' + j + ' ' + rail + ' xch' + j + ' ' + num(L.l)); out.push('RCH' + j + ' xch' + j + ' ' + p + ' ' + num(Math.max(L.dcr || 0, 0.001)));
          if (s.couple && s.couple.para) { out.push('RCHX' + j + ' ' + rail + ' xch' + j + ' 1e7'); out.push(cm('10 Mohm across the inductance, far above anything here, lets the simulator step with two ideal inductances on one node.')); }
        } else {
          // a current source with its dynamic resistance; its current puts the plate where the bench has it
          var rd = L.r_dyn || 1e6, va0 = s.va + vk, icc = s.ia - (vr - va0) / rd;
          out.push(cm('Plate load: ' + (L.kind === 'mu-follower' ? 'a gyrator or mu-follower, as the bench takes it: a current source of ' : 'a current source of ') + ohms(rd) + ' dynamic resistance, set to the bench\'s current.'));
          out.push('ICCS' + j + ' ' + rail + ' ' + p + ' DC ' + num(icc));
          out.push('RDYN' + j + ' ' + rail + ' ' + p + ' ' + num(rd));
          if (L.c_pF) out.push('CDYN' + j + ' ' + rail + ' ' + p + ' ' + num(L.c_pF * 1e-12));
          if (L.kind === 'mu-follower') {
            out.push(cm('Its output: a unity follower of ' + ohms(L.rout != null ? L.rout : 50) + ', as the bench takes it.'));
            out.push('EMU' + j + ' mo' + j + ' 0 ' + p + ' 0 1'); out.push('RMU' + j + ' mo' + j + ' mx' + j + ' ' + num(Math.max(L.rout != null ? L.rout : 50, 0.001)));
            on = 'mx' + j;
          }
        }
      }
      // coupling to what follows: the record's capacitor and grid leak; a follower drives the next grid directly, or the output through its own (E28)
      var cpl = s.couple, nx = st[i + 1];
      if (cpl && cpl.para) {
        // E25: the capacitor, then a transformer with no DC in it; its cold end on ground or back on the cathode
        var ret = cpl.to === 'cathode' && s.kind === 'triode' && !(s.cathode && s.cathode.kind === 'fixed') ? 'k' + j : '0', lpp = cpl.lp || 1000;
        out.push(cm('Parafeed: ' + num(cpl.c_uF) + ' uF into a transformer of ' + num(cpl.ratio) + ' : 1, ' + num(cpl.rp) + ' ohm and ' + num(cpl.rs) + ' ohm of copper, ' + (cpl.lp ? num(cpl.lp) + ' H' : 'no primary inductance on record: 1000 H here') +
          ', its primary returned to ' + (ret === '0' ? 'ground' : 'the cathode') + (cpl.rsh ? '; ' + ohms(cpl.rsh) + ' across the secondary' : '') + '.'));
        out.push('CC' + j + ' ' + on + ' cx' + j + ' ' + num(cpl.c_uF * 1e-6));
        out.push('RXP' + j + ' cx' + j + ' tx' + j + ' ' + num(Math.max(cpl.rp, 0.001)));
        out.push('LXP' + j + ' tx' + j + ' ' + ret + ' ' + num(lpp)); out.push('LXS' + j + ' ty' + j + ' ' + nxRef + ' ' + num(lpp / (cpl.ratio * cpl.ratio))); out.push('KX' + j + ' LXP' + j + ' LXS' + j + ' 1');
        out.push('RXS' + j + ' ty' + j + ' ' + nxIn + ' ' + num(Math.max(cpl.rs, 0.001)));
        if (cpl.rsh) out.push('RXH' + j + ' ' + nxIn + ' ' + nxRef + ' ' + num(cpl.rsh));
        if (nx && nx.rIn) out.push('RGL' + j + ' ' + nxIn + ' ' + nxRef + ' ' + num(nx.rIn));
      } else if (cpl && cpl.c_uF) {
        out.push(cm('Coupling: ' + num(cpl.c_uF) + ' uF' + (cpl.rg ? ', ' + ohms(cpl.rg) + ' after it' + (nx && nx.rIn != null && nx.rIn !== cpl.rg ? ' (the next stage gives its input as ' + ohms(nx.rIn) + ': that here, as the bench takes it)' : '') : '') + '.'));
        out.push('CC' + j + ' ' + on + ' ' + nxIn + ' ' + num(cpl.c_uF * 1e-6));
        // the next stage's input, as the bench takes it: its own figure, else this grid leak; at the end, across the load
        if (cpl.rg) out.push('RGL' + j + ' ' + nxIn + ' ' + nxRef + ' ' + num(nx && nx.rIn != null ? nx.rIn : cpl.rg));
      } else if (cpl && cpl.direct) {
        out.push(cm('Direct coupling: the plate wired straight to the ' + (nx && nx.kind === 'follower' ? 'follower\'s gate.' : 'next grid.')));
        out.push('RDC' + j + ' ' + on + ' ' + nxIn + ' 0.001');
      } else if (s.kind === 'follower') {
        out.push('RFX' + j + ' ' + on + ' ' + nxIn + ' 0.001');
      } else {
        out.push(cm('The record names no coupling capacitor here: an ideal one, as the bench takes it.'));
        out.push('CC' + j + ' ' + on + ' ' + nxIn + ' 1');
        var leak = nx && nx.rIn ? nx.rIn : 1e9;
        out.push('RGL' + j + ' ' + nxIn + ' ' + nxRef + ' ' + num(leak));
      }
      out.push('');
    });
    out.push(cm('The load: ' + num(zl) + ' ohm' + (n.load && n.load.what ? ', ' + n.load.what : '') + '.'));
    out.push('RLOAD out 0 ' + num(zl));
    out.push('');

    // rails as the bench takes them, and the supply as built to switch to
    out.push(cm('Rails as the bench takes them: each stage\'s supply exactly what its operating point needs, ideal (no ripple, no sag).'));
    rails.forEach(function (x) { out.push(x); });
    var sb = supplyBlock(ev, feeds);
    out.push('');
    if (sb.lines.length && sb.ok) {
      out.push(cm('The supply as built, from the record\'s supply models. To run on it: put a * before each VRAIL line above, remove the * from the lines below and from XPSU, and run the transient for about 5 s (.tran 1e-6 5 4.99 1e-6): it starts at switch-on. The operating points are then the supply\'s own, with the cathode resistors above.'));
      var uniq = feeds.filter(function (f, i) { return f && feeds.indexOf(f) === i; });
      feeds.forEach(function (f, i) { if (f && st[i].kind === 'triode') out.push('*VRAIL' + (i + 1) + ' rail' + (i + 1) + ' ' + sb.nodeOf(f) + ' DC 0'); });
      out.push('*XPSU ' + uniq.map(sb.nodeOf).join(' ') + ' PSU');
      out.push('.subckt PSU ' + uniq.map(sb.nodeOf).join(' '));
      sb.lines.forEach(function (x) { out.push(x); });
      out.push('.ends PSU');
    } else if (sb.missing.length) out.push(cm('The supply as built is not written: no model yet for ' + sb.missing.join(', ') + '.'));
    out.push('');

    if (subs.length) out.push('.model DGRID D(IS=' + num(Bench.GRID.is) + ' RS=' + num(Bench.GRID.rs) + ')\n' + cm("The grid's diode in Koren's models (his DX also has 10 pF and 1 ns, left out as the bench leaves them out)."));
    out.push(subs.join('\n\n'));
    out.push('');
    out.push(cm('Analysis: settle, then read the harmonics of the last cycles at V(out). LTspice reads .four from an uncompressed waveform with plotwinsize=0.'));
    // a choke and a parafeed transformer on one node, both ideal, need the voltage tolerance a step looser to settle
    out.push('.options reltol=1e-6 ' + (st.some(function (s) { return s.load && s.load.kind === 'choke' && s.couple && s.couple.para; }) ? 'abstol=1e-11 vntol=1e-8' : 'abstol=1e-12 vntol=1e-9') + ' plotwinsize=0');
    out.push('.tran 1e-6 0.3 0.297 1e-6');
    out.push('.four ' + HZ + ' V(out)');
    out.push('.end');
    var text = out.join('\n').replace(/\n{3,}/g, '\n\n') + '\n';
    var file = String(n.id || nm).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') + (opts.variant ? '-' + opts.variant.toLowerCase() : '') + '.cir';
    return { text: text, file: file, vinPk: vinPk, bench: bench };
  }

  return { write: write, valve: valve };
});
