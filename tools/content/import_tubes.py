"""Turn staged valve records (content/<batch>/tubes/*.json) into the app's data/tubes records.
Usage (from the content dir): python3 -I tools/import_tubes.py <repo> [--redo] <batch dir> [...]

What it trusts:
- a quote counts only when its text is found in its saved source (as checkquotes.py finds it) or it is marked
  read by eye; a number is kept only when a quote covering its field contains it;
- a quote label covers its field in every column of the table: the readers quoted a printed row once
  ("Plate Voltage 90 135 180 volts") under the first column's index;
- sheet-level values (datasheet.mu, datasheet.nominal.*) cover the same field of every operating point;
- supplements.json (next to the batch dirs) adds quotes the editor copied verbatim from a saved source and
  corrects a reader's reading, each with its reason; its quotes are checked like any other.

Bias that is not printed is rebuilt from what is:
- cathode resistor: the cathode sits at rk x ia; the grid is at its grid supply (0 when none) minus that;
- a printed plate *supply* (supply_v, or a va whose quoted line says "supply" / Vba) loses that drop too;
- a rebuilt row is set aside when the same sheet prints grid voltages for other (non cut-off) rows: it adds doubt, not data;
- cut-off rows (a grid voltage for a tiny current) are test criteria, not operating points: left out.
- a point with `units` (a current printed for both units of a twin triode, as in push-pull rows) is checked as
  printed, then divided by `units` for one section.
`ratings` rows with power or harmonics become the fit's `large` rows (one row: held out; more: alternate).
No plate-dissipation or plate-voltage maximum: the sheet's highest operating row, said so in pa_note.
Left out (reported): pentodes with no triode rows, sheets with no operating point.
Never overwrites a record already in data/tubes; with --redo it rewrites only records git does not track."""
import glob, json, os, re, subprocess, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from checkquotes import num_in, norm, found

SEG = re.compile(r'([A-Za-z_][A-Za-z0-9_]*)(?:\[(\*|\d+(?:\.\.\d+)?)\])?')
IDENT = re.compile(r'^[A-Za-z_][A-Za-z0-9_]*$')
SRC = {}

def segs(path):
    """'datasheet.points[0..2].va' -> [('datasheet', None), ('points', '0..2'), ('va', None)]"""
    return [(n, i or None) for n, i in SEG.findall(path)]

def labels(qfor):
    """The paths one quote label covers. Forms seen from the readers:
    'datasheet.points[0].va', 'datasheet.points[0..2]', 'datasheet.points[*].va', 'datasheet.points va, vg, ia_mA',
    'datasheet.points[0..2] ra, gm_mAV (read by eye ...)', 'limits.va_v, pa_w (triode connection)', 'datasheet.mu (note)'."""
    qfor = (qfor or '').strip()
    m = re.match(r'[A-Za-z_][A-Za-z0-9_.\[\]*]*', qfor)
    if not m: return []
    path = segs(m.group(0))
    rest = qfor[m.end():].split('(')[0]
    items = [x.strip() for x in rest.strip().strip(',').split(',') if x.strip()]
    if not items or not all(IDENT.match(x) for x in items): return [path]
    if rest.lstrip().startswith(','): return [path] + [path[:-1] + [(x, None)] for x in items]
    return [path + [(x, None)] for x in items]

def covers(qfor, target):
    """Names must agree segment by segment; row indices do not matter (a quoted table row holds every column)."""
    t = segs(target)
    return any(all(qn == tn for (qn, _), (tn, _) in zip(q, t)) for q in labels(qfor))

def quote_ok(q):
    if q.get('read'): return True
    s = SRC.get(q.get('source'))
    t = norm(q.get('text', ''))
    return bool(s and t and found(t, s))

def alts(path):
    m = re.match(r'datasheet\.points\[\d+\]\.(\w+)$', path)
    return [path] + ([f'datasheet.{m.group(1)}', f'datasheet.nominal.{m.group(1)}'] if m else [])

def verified(rec, path, n):
    for q in rec.get('quotes', []):
        if q.get('for') and any(covers(q['for'], a) for a in alts(path)) and quote_ok(q):
            if q.get('read') or num_in(n, norm(q.get('text', ''))): return True
    return False

def says_supply(rec, path, n):
    """True when the quoted line that carries this plate voltage calls it a supply voltage."""
    for q in rec.get('quotes', []):
        if not (q.get('for') and covers(q['for'], path) and quote_ok(q)): continue
        for part in q.get('text', '').split(' / '):
            t = norm(part)
            if num_in(n, t) and re.search(r'(plate|anode)[- ]?supply|\bvba?\b', t): return True
    return False

def rated_at(rec, path):
    """How the sheet rates its power, read from the quoted line itself: U.P.O. ("undistorted power output") is the
    drive where the second harmonic reaches 5 %; German sheets give the total distortion (d tot, k) instead."""
    for q in rec.get('quotes', []):
        if not (q.get('for') and covers(q['for'], path) and quote_ok(q)): continue
        t = norm(q.get('text', ''))
        m = re.search(r'd\s?[eo]?tot\s*=?\s*(\d+(?:[.,]\d+)?)\s*%', t)
        if m: return ('at_thd_pct', float(m.group(1).replace(',', '.')), f'power rated at {m.group(1)} % total distortion (d tot), not at full grid swing')
        if re.search(r'\bu\.\s?p{1,2}\.\s?[oc]\.|undistorted', t):
            return ('at_h2_pct', 5, 'power rated as undistorted output (U.P.O.): the drive where the second harmonic reaches 5 %, not full grid swing')
    return None

def put(rec, path, value, unset=False):
    keys = re.findall(r'[^.\[\]]+|\[\d+\]', path)
    cur = rec
    for k in keys[:-1]:
        cur = cur[int(k[1:-1])] if k.startswith('[') else cur.setdefault(k, {})
    last = keys[-1]
    if unset: cur.pop(last, None)
    else: cur[last] = value

def rebuild(p, rec, path):
    """Fill vg (and the plate voltage) from a cathode resistor or grid supply. Returns True when rebuilt."""
    gs = p.get('grid_supply_v', p.get('grid1_supply_v'))
    rk, ia = p.get('rk_ohm'), p.get('ia_mA')
    if p.get('vg') is None and rk and ia:
        vk = rk * ia / 1000
        vb = p.get('supply_v')
        if vb is None and p.get('va') is not None and says_supply(rec, f'{path}.va', p['va']): vb = p['va']
        words = [f'cathode at rk x ia = {vk:.3g} V']
        if vb is not None:
            p['va'] = round(vb - vk, 2); words.append(f'plate = the {vb:g} V supply minus that')
        p['vg'] = round((gs or 0) - vk, 3)
        words.append(f'grid = its +{gs:g} V supply minus that' if gs else 'grid at 0 V')
        p['from'] = (p.get('from') or '') + '; bias rebuilt: ' + ', '.join(words)
        return True
    if p.get('vg') is None and gs is not None and not rk:
        p['vg'] = -abs(gs)
        p['from'] = (p.get('from') or '') + '; grid bias from the printed grid supply'
        return True
    return False

def clean(v):
    """Drop empty values (None, '', [], {}) at every depth: the page should never print 'null'."""
    if isinstance(v, dict):
        v = {k: clean(x) for k, x in v.items()}
        return {k: x for k, x in v.items() if x is not None and x != '' and x != [] and x != {}}
    if isinstance(v, list): return [clean(x) for x in v]
    return v

POINT_KEYS = ('va', 'vg', 'ia_mA', 'ra', 'gm_mAV', 'mu', 'rk_ohm', 'supply_v', 'grid_supply_v', 'grid1_supply_v')

def main(repo, dirs, redo=False):
    for f in glob.glob('*/sources/*.txt'):
        SRC[os.path.basename(f)[:-4]] = norm(open(f, encoding='utf-8', errors='replace').read())
    sup = json.load(open('supplements.json')) if os.path.exists('supplements.json') else {}
    have = set(f[:-5] for f in os.listdir(os.path.join(repo, 'data', 'tubes')))
    if redo:
        tracked = subprocess.run(['git', '-C', repo, 'ls-files', 'data/tubes'], capture_output=True, text=True, check=True).stdout.split()
        have = set(os.path.basename(f)[:-5] for f in tracked)
    log, written = [], []
    for d in dirs:
        td = os.path.join(d, 'tubes')
        for f in sorted(os.listdir(td)) if os.path.isdir(td) else []:
            r = json.load(open(os.path.join(td, f)))
            tid = r['id']
            if tid in have: log.append(f'{tid}: already in data/tubes, kept the existing record'); continue
            kind = r.get('kind', '')
            if re.search(r'pentode|tetrode|beam', kind, re.I) and not re.search(r'triode-connected', kind, re.I):
                log.append(f'{tid}: {kind}: no triode rows, left for the pentode model'); continue
            notes = []
            s = sup.get(tid)
            if s:
                r.setdefault('quotes', []).extend(s.get('quotes', []))
                for path in s.get('unset', []): put(r, path, None, unset=True)
                for path, v in s.get('set', {}).items(): put(r, path, v)
                bad = [q['text'][:60] for q in s.get('quotes', []) if not quote_ok(q)]
                if bad: log.append(f'{tid}: SUPPLEMENT QUOTE NOT FOUND {bad}')
            ds = r.get('datasheet') or {}
            dropped, pts, rebuilt = [], [], []
            for i, p in enumerate(ds.get('points') or []):
                path = f'datasheet.points[{i}]'
                p = dict(p)
                for k in POINT_KEYS:
                    if p.get(k) is not None and not verified(r, f'{path}.{k}', p[k]):
                        dropped.append(f'{path}.{k}={p[k]}'); p.pop(k)
                if p.get('vg') is None and not p.get('rk_ohm'):
                    m = re.search(r'cathode\W?bias resistor\D*?(\d+(?:\.\d+)?)\s*ohm', ' '.join([str(p.get('note') or '')] + [q.get('text', '') for q in r.get('quotes', []) if q.get('for', '').startswith(path) and quote_ok(q)]), re.I)
                    if m: p['rk_ohm'] = float(m.group(1))
                was = rebuild(p, r, path)
                if not all(isinstance(p.get(k), (int, float)) for k in ('va', 'vg', 'ia_mA')) or p['ia_mA'] <= 0 or p['va'] <= 0:
                    dropped.append(f'{path} (no va, vg and ia)'); continue
                if p.get('use') not in ('fit', 'check'): p['use'] = 'fit'
                if re.search(r'cut-?off|for (plate|anode) current|plate ma\.? ?=', p.get('from') or '', re.I):
                    dropped.append(f'{path} (a cut-off criterion, not an operating point)'); continue
                # a current printed for several units together (a twin triode's push-pull rows, "both units") is
                # checked as printed, then shared out: one section carries 1/units of it
                n_units = p.pop('units', None)
                if n_units:
                    p['ia_mA'] = round(p['ia_mA'] / n_units, 4)
                    p['from'] = (p.get('from') or '') + f'; the printed plate current is for {n_units:g} units together, so one section carries 1/{n_units:g} of it'
                for k in ('supply_v', 'grid_supply_v', 'grid1_supply_v', 'note'): p.pop(k, None)
                pts.append(p); rebuilt.append(was)
            printed = [not w for w in rebuilt]
            if any(rebuilt) and any(printed):
                aside = [i for i, w in enumerate(rebuilt) if w]
                notes.append(f'set aside {len(aside)} row(s) whose bias was rebuilt from a cathode resistor: the sheet prints grid voltages for its other rows')
                pts = [p for p, w in zip(pts, rebuilt) if not w]
            if not pts:
                log.append(f'{tid}: no operating point with plate volts, grid volts and current: not modelled yet' + (f' (dropped {", ".join(dropped)})' if dropped else '')); continue
            if not any(p['use'] == 'fit' for p in pts): pts[0]['use'] = 'fit'
            large = []
            for i, L0 in enumerate(ds.get('ratings') or []):
                path = f'datasheet.ratings[{i}]'
                L = dict(L0)
                was = rebuild(L, r, path)
                if was and any(printed): continue
                keep = {}
                for k in ('va', 'vg', 'ia_mA', 'rl', 'p_w', 'h2_pct', 'h3_pct', 'at_p_w'):
                    if L.get(k) is None: continue
                    ok = verified(r, f'{path}.{k}', L0.get(k, L[k])) or (k in ('va', 'vg', 'ia_mA') and any(p.get(k) == L[k] for p in pts)) or (k in ('va', 'vg') and was)
                    if not ok: dropped.append(f'{path}.{k}={L[k]}'); continue
                    keep[k] = L[k]
                if not all(isinstance(keep.get(k), (int, float)) for k in ('va', 'vg', 'rl')) or not any(k in keep for k in ('p_w', 'h2_pct', 'h3_pct')): continue
                keep['from'] = L.get('from') or 'typical operation'
                conv = rated_at(r, f'{path}.p_w') if 'p_w' in keep else None
                if conv:
                    keep[conv[0]] = conv[1]
                    keep['from'] += '; ' + conv[2]
                # A "typical operation" row from an American sheet (full swing, U.P.O. or a stated second harmonic) was
                # worked out on the plate family through the zero-signal point; power at a German total distortion
                # (d tot) was measured. The bench reproduces each the way it was made.
                if not conv or conv[0] != 'at_thd_pct': keep['graphical'] = True
                large.append(keep)
            for j, L in enumerate(large): L['use'] = 'check' if len(large) == 1 else ('fit' if j % 2 == 0 else 'check')
            lim = dict(r.get('limits') or {})
            for k in list(lim):
                if isinstance(lim[k], (int, float)) and not verified(r, f'limits.{k}', lim[k]) and not verified(r, 'limits', lim[k]):
                    dropped.append(f'limits.{k}={lim[k]}'); lim.pop(k)
            top = max(pts, key=lambda p: p['va'] * p['ia_mA'])
            # the reader's note on the maxima, less sentences that only describe our bookkeeping
            pa = [' '.join(x for x in re.split(r'(?<=[.;])\s+', lim.get('pa_note') or '') if x and not re.search(r'datasheet\.|\bnull\b|\bOCR\b|\bpa_note\b|\bfield\b', x))]
            pa = [x for x in pa if x]
            if not isinstance(lim.get('pa_w'), (int, float)):
                lim['pa_w'] = round(top['va'] * top['ia_mA'] / 1000, 2)
                lim['pa_basis'] = 'row'   # not a rating: the bench warns above it and never calls the valve failed
                pa.append(f"No plate-dissipation maximum read from the sheet; {lim['pa_w']} W is its highest operating row, {top['va']} V at {top['ia_mA']} mA.")
            if not isinstance(lim.get('va_v'), (int, float)):
                lim['va_v'] = max(p['va'] for p in pts)
                lim['va_basis'] = 'row'
                pa.append(f"No plate-voltage maximum read from the sheet; {lim['va_v']} V is its highest operating row.")
            lim['pa_note'] = ' '.join(pa)
            lim = {k: v for k, v in lim.items() if v is not None and v != ''}
            out = {k: r[k] for k in ('id', 'name', 'kind', 'summary') if k in r}
            if r.get('maker'): out['maker'] = r['maker']
            out['filament'] = r.get('filament') or {}
            if r.get('filament_alt'): out['filament_alt'] = r['filament_alt']
            if r.get('base'): out['base'] = r['base']
            out['limits'] = lim
            if r.get('capacitance_pF'): out['capacitance_pF'] = r['capacitance_pF']
            out['sources'] = r['sources']
            nds = {'source': ds.get('source') or r['sources'][0]['id']}
            if ds.get('mu') is not None and verified(r, 'datasheet.mu', ds['mu']): nds['mu'] = ds['mu']
            if ds.get('convention'): nds['convention'] = ds['convention']
            if ds.get('fit_note'): nds['fit_note'] = ds['fit_note']
            nds['points'] = pts
            if large: nds['large'] = large
            dn = ds.get('notes')
            dn = [dn] if isinstance(dn, str) else list(dn or [])
            if s and s.get('why'): dn.append('Editor: ' + s['why'])
            dn += [n[0].upper() + n[1:] + '.' for n in notes]
            if dn: nds['notes'] = ' '.join(dn)
            out['datasheet'] = nds
            out = clean(out)
            out['status'] = 'to_check'; out['checked'] = None
            out['quotes'] = r.get('quotes', [])
            json.dump(out, open(os.path.join(repo, 'data', 'tubes', tid + '.json'), 'w'), indent=1, ensure_ascii=False)
            written.append(tid); have.add(tid)
            log.append(f'{tid}: written, {len(pts)} points ({sum(p["use"] == "fit" for p in pts)} fit), {len(large)} large rows' + (f'; {"; ".join(notes)}' if notes else '') + (f'; dropped {", ".join(dropped)}' if dropped else ''))
    print('\n'.join(log)); print(f'\n{len(written)} written')

if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if a != '--redo']
    main(args[0], args[1:], redo='--redo' in sys.argv)
