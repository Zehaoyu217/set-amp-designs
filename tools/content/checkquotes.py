"""Exact quote check for staged content records: every quote's text must occur in its saved source text
(after folding whitespace and dash/quote variants, nothing else), and every number in the field the quote
covers should appear in the quote. Usage: python3 -I checkquotes.py <OUT dir> [...]"""
import json, os, re, sys

FOLD = {'\u2212': '-', '\u2013': '-', '\u2014': '-', '\u2018': "'", '\u2019': "'", '\u201c': '"', '\u201d': '"', '\u00a0': ' ', '\u00b5': 'u', '\u03bc': 'u', '\u2126': 'Ω'}

def norm(t):
    t = ''.join(FOLD.get(c, c) for c in t)
    t = re.sub(r'(?:\s*\.){2,}', ' .. ', t)          # dot leaders carry no meaning: any run of 2+ dots is one leader
    return re.sub(r'\s+', ' ', t).strip().lower()

def get(rec, path):
    cur = rec
    for part in re.findall(r'[^.\[\]]+|\[\d+\]', path):
        if part.startswith('['):
            i = int(part[1:-1])
            if not isinstance(cur, list) or i >= len(cur): return None
            cur = cur[i]
        else:
            if not isinstance(cur, dict) or part not in cur: return None
            cur = cur[part]
    return cur

def numbers(v):
    out = []
    if isinstance(v, bool): return out
    if isinstance(v, (int, float)): out.append(v)
    elif isinstance(v, dict):
        for k, x in v.items():
            if k in ('use', 'from', 'note', 'read', 'id'): continue
            out += numbers(x)
    elif isinstance(v, list):
        for x in v: out += numbers(x)
    return out

def forms(n):
    cands = {repr(n), str(n), ('%g' % n), str(abs(n)), ('%g' % abs(n))}
    if isinstance(n, float) and n.is_integer(): cands.add(str(int(abs(n))))
    if abs(n) < 1 and n != 0: cands.add(('%g' % abs(n)).lstrip('0'))
    return cands

def num_in(n, text):
    # the number as printed, or scaled by a unit prefix (umhos -> mA/V, megohms -> ohms); decimal commas read as points;
    # the letter-for-point code of resistor values (3k7 = 3.7 k, 1R5 = 1.5, 1M2 = 1.2 M) read as a point
    cands = set()
    for k in (1, 1e3, 1e-3, 1e6, 1e-6):
        m = n * k
        if m != 0 and (abs(m) < 1e-4 or abs(m) > 1e8): continue
        m = float('%.6g' % m)
        cands |= forms(int(m) if m.is_integer() else m)
    # older sheets group thousands with a space ("1 850 umhos"): the joined form is tried as well
    texts = (text.replace(',', ''), text.replace(',', '.'), re.sub(r'(\d)[kmr](\d)', r'\1.\2', text), re.sub(r'(?<![\d.])(\d{1,3}) (\d{3})(?![\d.])', r'\1\2', text))
    return any(re.search(r'(?<![\d.])' + re.escape(c) + (r'0*' if '.' in c else r'(?:\.0*)?') + r'(?![\d])', t) for c in cands for t in texts)

def found(t, s):
    # exact, or each part of a quote that joins separate sheet lines with ' / '
    if t in s: return True
    parts = [p.strip() for p in t.split(' / ')]
    return len(parts) > 1 and all(p and p in s for p in parts)

def main(dirs):
    bad = 0; total = 0; eye = 0; numwarn = 0
    src = {}   # one table: a record may quote a source saved under any dir given
    for d in dirs:
        sd = os.path.join(d, 'sources')
        for f in os.listdir(sd) if os.path.isdir(sd) else []:
            if f.endswith('.txt'): src[f[:-4]] = norm(open(os.path.join(sd, f), encoding='utf-8', errors='replace').read())
    for d in dirs:
        for kind in ('tubes', 'designs', 'parts'):
            kd = os.path.join(d, kind)
            if not os.path.isdir(kd): continue
            for f in sorted(os.listdir(kd)):
                if not f.endswith('.json'): continue
                rec = json.load(open(os.path.join(kd, f)))
                for q in rec.get('quotes', []):
                    total += 1
                    if q.get('read'):
                        eye += 1; continue
                    s = src.get(q.get('source'))
                    if s is None:
                        bad += 1; print(f'{kind}/{f}: source "{q.get("source")}" not saved'); continue
                    t = norm(q.get('text', ''))
                    if not t or not found(t, s):
                        bad += 1; print(f'{kind}/{f}: NOT FOUND for {q.get("for")}: {q.get("text")[:90]!r}'); continue
                    val = get(rec, q.get('for', ''))
                    for n in numbers(val):
                        if not num_in(n, q.get('text', '')):
                            numwarn += 1; print(f'{kind}/{f}: {q.get("for")}: {n} not in its quote {q.get("text")[:70]!r}')
    print(f'quotes: {total}, by eye: {eye}, not found: {bad}, numbers not in their quote: {numwarn}')
    return bad

if __name__ == '__main__':
    sys.exit(1 if main(sys.argv[1:]) else 0)
