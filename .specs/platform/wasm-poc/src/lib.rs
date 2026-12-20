//! Proof of concept: the operating-point sweep of app/bench.js (candidateAt and recommend, with
//! everything they call), translated line for line into Rust and compiled to WebAssembly.
//! No dependencies and no generated glue: plain exported functions over f64 values; the results of a
//! sweep go into a buffer the caller allocates in the module's memory.
//! Code licence: MIT.

const TAU: f64 = 2.0 * std::f64::consts::PI;
const FIELDS: usize = 16; // values written per candidate, in this order:
// va, ia, vg, pa, paPct, ra, gm, mu, gain, pMax, swing, thdMax, h2Max, thdRef, h2Ref, vgSwing
// (thdRef and h2Ref are NaN where the JS engine has null)

// The maths functions. WebAssembly has instructions for sqrt but not for exp, log or pow, so a plain
// build carries software versions of them (Rust's libm). With the "jsmath" feature the module imports the
// browser's own Math functions instead, to measure what that costs.
#[cfg(all(feature = "jsmath", target_arch = "wasm32"))]
mod mathf {
    #[link(wasm_import_module = "env")]
    extern "C" {
        fn js_exp(x: f64) -> f64;
        fn js_log1p(x: f64) -> f64;
        fn js_pow(x: f64, y: f64) -> f64;
        fn js_cos(x: f64) -> f64;
        fn js_sin(x: f64) -> f64;
    }
    #[inline(always)]
    pub fn exp(x: f64) -> f64 { unsafe { js_exp(x) } }
    #[inline(always)]
    pub fn ln_1p(x: f64) -> f64 { unsafe { js_log1p(x) } }
    #[inline(always)]
    pub fn powf(x: f64, y: f64) -> f64 { unsafe { js_pow(x, y) } }
    #[inline(always)]
    pub fn cos(x: f64) -> f64 { unsafe { js_cos(x) } }
    #[inline(always)]
    pub fn sin(x: f64) -> f64 { unsafe { js_sin(x) } }
}
#[cfg(not(all(feature = "jsmath", target_arch = "wasm32")))]
mod mathf {
    #[inline(always)]
    pub fn exp(x: f64) -> f64 { x.exp() }
    #[inline(always)]
    pub fn ln_1p(x: f64) -> f64 { x.ln_1p() }
    #[inline(always)]
    pub fn powf(x: f64, y: f64) -> f64 { x.powf(y) }
    #[inline(always)]
    pub fn cos(x: f64) -> f64 { x.cos() }
    #[inline(always)]
    pub fn sin(x: f64) -> f64 { x.sin() }
}

#[derive(Clone, Copy)]
struct Tube {
    power_law: bool,
    mu: f64,
    ex: f64,
    kg1: f64,
    kp: f64,
    kvb: f64,
    k: f64,
    n: f64,
}

#[derive(Clone, Copy)]
struct Op {
    va: f64,
    vg: f64,
    ia: f64,
}

struct Drive {
    p: f64,
    thd: f64,
    h2: f64,
    imin: f64,
}

#[inline(always)]
fn softplus(t: f64) -> f64 {
    if t > 40.0 {
        t
    } else if t < -40.0 {
        mathf::exp(t)
    } else {
        mathf::ln_1p(mathf::exp(t))
    }
}

#[inline(always)]
fn plate_current(p: &Tube, va: f64, vg: f64) -> f64 {
    if !(va > 0.0) {
        return 0.0;
    }
    if p.power_law {
        let x = vg + va / p.mu;
        return if x > 0.0 { p.k * mathf::powf(x, p.n) } else { 0.0 };
    }
    let e1 = va / p.kp * softplus(p.kp * (1.0 / p.mu + vg / (p.kvb + va * va).sqrt()));
    if e1 > 0.0 {
        2.0 * mathf::powf(e1, p.ex) / p.kg1
    } else {
        0.0
    }
}

struct Slopes {
    gm: f64,
    ra: f64,
    mu: f64,
}

fn slopes(p: &Tube, va: f64, vg: f64) -> Slopes {
    let hg = 0.005 * vg.abs().max(1.0);
    let ha = 0.002 * va.max(10.0);
    let gm = (plate_current(p, va, vg + hg) - plate_current(p, va, vg - hg)) / (2.0 * hg);
    let ga = (plate_current(p, va + ha, vg) - plate_current(p, va - ha, vg)) / (2.0 * ha);
    let ra = if ga > 0.0 { 1.0 / ga } else { f64::INFINITY };
    Slopes { gm, ra, mu: gm * ra }
}

fn grid_for(p: &Tube, va: f64, ia: f64) -> Option<f64> {
    if !(ia > 0.0) || plate_current(p, va, 0.0) < ia {
        return None;
    }
    let mut lo = -(5.0f64.max(va));
    let mut hi = 0.0;
    let mut k = 0;
    // JS: while (plateCurrent(p, va, lo) > ia && k++ < 60) lo *= 2;
    while plate_current(p, va, lo) > ia {
        let go = k < 60;
        k += 1;
        if !go {
            break;
        }
        lo *= 2.0;
    }
    for _ in 0..90 {
        let m = 0.5 * (lo + hi);
        if plate_current(p, va, m) > ia {
            hi = m;
        } else {
            lo = m;
        }
    }
    Some(0.5 * (lo + hi))
}

#[inline(always)]
fn load_line_point(p: &Tube, op: &Op, r: f64, rk: f64, v: f64) -> f64 {
    let rt = r + rk;
    let mut lo = 0.0;
    let mut hi = op.ia + op.va / rt;
    for _ in 0..64 {
        let m = 0.5 * (lo + hi);
        let d = m - op.ia;
        if plate_current(p, op.va - d * rt, op.vg + v - d * rk) > m {
            lo = m;
        } else {
            hi = m;
        }
    }
    0.5 * (lo + hi)
}

fn stage_drive(p: &Tube, op: &Op, r: f64, rk: f64, vpk: f64, n: usize) -> Drive {
    let mut x = [0.0f64; 64];
    let mut imin = f64::INFINITY;
    let mut imax = f64::NEG_INFINITY;
    for k in 0..n {
        let v = load_line_point(p, op, r, rk, vpk * mathf::cos(TAU * k as f64 / n as f64));
        x[k] = v;
        if v < imin {
            imin = v;
        }
        if v > imax {
            imax = v;
        }
    }
    let _ = imax;
    // spectrum up to the 9th harmonic, as distortion() in app/bench.js
    let mut a = [0.0f64; 10];
    for m in 0..10 {
        let (mut c, mut s) = (0.0, 0.0);
        for k in 0..n {
            let ang = TAU * m as f64 * k as f64 / n as f64;
            c += x[k] * mathf::cos(ang);
            s += x[k] * mathf::sin(ang);
        }
        a[m] = if m == 0 { c / n as f64 } else { 2.0 * (c * c + s * s).sqrt() / n as f64 };
    }
    let f = a[1];
    let mut sq = 0.0;
    for m in 2..10 {
        sq += a[m] * a[m];
    }
    Drive {
        p: f * f * r / 2.0,
        thd: if f > 0.0 { sq.sqrt() / f } else { 0.0 },
        h2: if f > 0.0 { a[2] / f } else { 0.0 },
        imin,
    }
}

fn drive_for_power(p: &Tube, op: &Op, r: f64, rk: f64, target: f64, vmax: f64, n: usize) -> f64 {
    let (mut lo, mut hi) = (0.0, vmax);
    for _ in 0..40 {
        let m = 0.5 * (lo + hi);
        if stage_drive(p, op, r, rk, m, n).p < target {
            lo = m;
        } else {
            hi = m;
        }
    }
    0.5 * (lo + hi)
}

struct Opts {
    r: f64,
    rk: f64,
    ref_power: f64, // NaN: none
    pa_w: f64,
}

fn candidate_at(p: &Tube, va: f64, ia: f64, o: &Opts, out: &mut [f64]) -> bool {
    let vg = match grid_for(p, va, ia) {
        Some(v) => v,
        None => return false,
    };
    let op = Op { va, vg, ia };
    let s = slopes(p, va, vg);
    let mut v_clip = vg.abs();
    let mut full = stage_drive(p, &op, o.r, o.rk, v_clip, 32);
    if !(full.imin > 0.05 * ia) {
        let (mut lo, mut hi) = (0.0, v_clip);
        for _ in 0..24 {
            let m = 0.5 * (lo + hi);
            if stage_drive(p, &op, o.r, o.rk, m, 32).imin > 0.05 * ia {
                lo = m;
            } else {
                hi = m;
            }
        }
        v_clip = lo;
        full = stage_drive(p, &op, o.r, o.rk, v_clip, 32);
    }
    let (thd_ref, h2_ref) = if !o.ref_power.is_nan() && o.ref_power < full.p {
        let d = drive_for_power(p, &op, o.r, o.rk, o.ref_power, v_clip, 32);
        let rf = stage_drive(p, &op, o.r, o.rk, d, 32);
        (rf.thd, rf.h2)
    } else {
        (f64::NAN, f64::NAN)
    };
    let vals = [
        va,
        ia,
        vg,
        va * ia,
        va * ia / o.pa_w,
        s.ra,
        s.gm,
        s.mu,
        s.mu * o.r / (o.r + s.ra + (s.mu + 1.0) * o.rk),
        full.p,
        (2.0 * full.p * o.r).sqrt(),
        full.thd,
        full.h2,
        thd_ref,
        h2_ref,
        v_clip,
    ];
    out[..FIELDS].copy_from_slice(&vals);
    true
}

/// Memory for the caller: n f64 values, never freed (the page keeps one buffer).
#[no_mangle]
pub extern "C" fn alloc_f64(n: usize) -> *mut f64 {
    let mut v = vec![0.0f64; n];
    let ptr = v.as_mut_ptr();
    std::mem::forget(v);
    ptr
}

/// The sweep of recommend() in app/bench.js. Limits as in the tube record (va_v, pa_w, ia_mA,
/// vg_max_neg; 0 where the record has none). ref_power NaN for none. Writes FIELDS values per
/// candidate into out (capacity cap values) and returns the number of candidates.
#[no_mangle]
pub extern "C" fn recommend(
    power_law: u32,
    mu: f64,
    ex: f64,
    kg1: f64,
    kp: f64,
    kvb: f64,
    k: f64,
    n: f64,
    va_v: f64,
    pa_w: f64,
    ia_ma: f64,
    vg_max_neg: f64,
    r: f64,
    rk: f64,
    ref_power: f64,
    steps: u32,
    derate: f64,
    min_bias: f64,
    out: *mut f64,
    cap: usize,
) -> usize {
    let p = Tube { power_law: power_law != 0, mu, ex, kg1, kp, kvb, k, n };
    let pa_w = if pa_w > 0.0 { pa_w } else { 1.0 };
    let o = Opts { r, rk, ref_power, pa_w };
    let out = unsafe { std::slice::from_raw_parts_mut(out, cap) };
    let pa_max = pa_w * derate;
    let va_max = if va_v > 0.0 { va_v } else { 400.0 };
    let ia_max = if ia_ma > 0.0 { ia_ma / 1e3 } else { 1e9 / 1e3 };
    let va_min = va_max * 0.35;
    let nv = steps as usize;
    let mut count = 0;
    for a in 0..=nv {
        let va = va_min + (va_max - va_min) * a as f64 / nv as f64;
        let i_top = ia_max.min(pa_max / va);
        let i_bot = i_top * 0.3;
        for b in 0..=nv {
            let ia = i_bot + (i_top - i_bot) * b as f64 / nv as f64;
            let vg = match grid_for(&p, va, ia) {
                Some(v) => v,
                None => continue,
            };
            if vg > -min_bias {
                continue;
            }
            if vg_max_neg > 0.0 && -vg > vg_max_neg {
                continue;
            }
            if (count + 1) * FIELDS > cap {
                return count;
            }
            if candidate_at(&p, va, ia, &o, &mut out[count * FIELDS..]) {
                count += 1;
            }
        }
    }
    count
}

// ---------------------------------------------------------------- the faster algorithm, in Rust as well
// recommendFast() in engine-tight.js, translated line for line: Illinois (regula falsi) root finding in
// place of fixed-count bisection, and the 32-point cosine and sine tables computed once per sweep.

const N32: usize = 32;

struct Tables {
    cos32: [f64; N32],
    cm: [f64; 10 * N32],
    sm: [f64; 10 * N32],
}

fn tables() -> Tables {
    let mut t = Tables { cos32: [0.0; N32], cm: [0.0; 10 * N32], sm: [0.0; 10 * N32] };
    for k in 0..N32 {
        t.cos32[k] = mathf::cos(TAU * k as f64 / N32 as f64);
    }
    for m in 0..10 {
        for k in 0..N32 {
            let a = TAU * m as f64 * k as f64 / N32 as f64;
            t.cm[m * N32 + k] = mathf::cos(a);
            t.sm[m * N32 + k] = mathf::sin(a);
        }
    }
    t
}

/// Root of f between a and b, where fa and fb have opposite signs.
#[inline(always)]
fn illinois<F: FnMut(f64) -> f64>(mut f: F, mut a: f64, mut b: f64, mut fa: f64, mut fb: f64, tol: f64) -> f64 {
    let mut side = 0i32;
    let mut x = a;
    for _ in 0..200 {
        x = (a * fb - b * fa) / (fb - fa);
        let fx = f(x);
        if fx == 0.0 {
            return x;
        }
        if (fx > 0.0) == (fb > 0.0) {
            b = x;
            fb = fx;
            if side == -1 {
                fa *= 0.5;
            }
            side = -1;
        } else {
            a = x;
            fa = fx;
            if side == 1 {
                fb *= 0.5;
            }
            side = 1;
        }
        if (b - a).abs() <= tol {
            return x;
        }
    }
    x
}

fn grid_for_f(p: &Tube, va: f64, ia: f64) -> Option<f64> {
    if !(ia > 0.0) || plate_current(p, va, 0.0) < ia {
        return None;
    }
    let mut lo = -(5.0f64.max(va));
    let mut k = 0;
    while plate_current(p, va, lo) > ia {
        let go = k < 60;
        k += 1;
        if !go {
            break;
        }
        lo *= 2.0;
    }
    let (flo, f0) = (plate_current(p, va, lo) - ia, plate_current(p, va, 0.0) - ia);
    Some(illinois(|g| plate_current(p, va, g) - ia, lo, 0.0, flo, f0, 1e-13 * -lo))
}

#[inline(always)]
fn llp_f(p: &Tube, op: &Op, r: f64, rk: f64, v: f64) -> f64 {
    let rt = r + rk;
    let hi = op.ia + op.va / rt;
    let f0 = plate_current(p, op.va + op.ia * rt, op.vg + v + op.ia * rk);
    if !(f0 > 0.0) {
        return 0.0;
    }
    illinois(
        |i| {
            let d = i - op.ia;
            plate_current(p, op.va - d * rt, op.vg + v - d * rk) - i
        },
        0.0,
        hi,
        f0,
        -hi,
        1e-14 * hi,
    )
}

fn drive_f(p: &Tube, op: &Op, r: f64, rk: f64, vpk: f64, t: &Tables) -> Drive {
    let mut x = [0.0f64; N32];
    let mut imin = f64::INFINITY;
    for k in 0..N32 {
        let v = llp_f(p, op, r, rk, vpk * t.cos32[k]);
        x[k] = v;
        if v < imin {
            imin = v;
        }
    }
    let mut a = [0.0f64; 10];
    for m in 0..10 {
        let (mut c, mut s) = (0.0, 0.0);
        let o = m * N32;
        for k in 0..N32 {
            c += x[k] * t.cm[o + k];
            s += x[k] * t.sm[o + k];
        }
        a[m] = if m == 0 { c / N32 as f64 } else { 2.0 * (c * c + s * s).sqrt() / N32 as f64 };
    }
    let f = a[1];
    let mut sq = 0.0;
    for m in 2..10 {
        sq += a[m] * a[m];
    }
    Drive {
        p: f * f * r / 2.0,
        thd: if f > 0.0 { sq.sqrt() / f } else { 0.0 },
        h2: if f > 0.0 { a[2] / f } else { 0.0 },
        imin,
    }
}

fn candidate_f(p: &Tube, va: f64, ia: f64, o: &Opts, t: &Tables, out: &mut [f64]) -> bool {
    let vg = match grid_for_f(p, va, ia) {
        Some(v) => v,
        None => return false,
    };
    let op = Op { va, vg, ia };
    let s = slopes(p, va, vg);
    let mut v_clip = vg.abs();
    let mut full = drive_f(p, &op, o.r, o.rk, v_clip, t);
    if !(full.imin > 0.05 * ia) {
        // the swing where the current falls to 5 % of the bias current
        let g_top = full.imin - 0.05 * ia;
        v_clip = illinois(|vp| drive_f(p, &op, o.r, o.rk, vp, t).imin - 0.05 * ia, 0.0, v_clip, 0.95 * ia, g_top, 1e-9 * v_clip);
        full = drive_f(p, &op, o.r, o.rk, v_clip, t);
    }
    let (thd_ref, h2_ref) = if !o.ref_power.is_nan() && o.ref_power < full.p {
        // the drive that gives ref_power: the square root of power is close to linear in the drive
        let rt = o.ref_power.sqrt();
        let v_ref = illinois(|vp| drive_f(p, &op, o.r, o.rk, vp, t).p.sqrt() - rt, 0.0, v_clip, -rt, full.p.sqrt() - rt, 1e-12 * v_clip);
        let rf = drive_f(p, &op, o.r, o.rk, v_ref, t);
        (rf.thd, rf.h2)
    } else {
        (f64::NAN, f64::NAN)
    };
    let vals = [
        va,
        ia,
        vg,
        va * ia,
        va * ia / o.pa_w,
        s.ra,
        s.gm,
        s.mu,
        s.mu * o.r / (o.r + s.ra + (s.mu + 1.0) * o.rk),
        full.p,
        (2.0 * full.p * o.r).sqrt(),
        full.thd,
        full.h2,
        thd_ref,
        h2_ref,
        v_clip,
    ];
    out[..FIELDS].copy_from_slice(&vals);
    true
}

/// recommend() with the faster algorithm: same arguments, same output layout.
#[no_mangle]
pub extern "C" fn recommend_fast(
    power_law: u32,
    mu: f64,
    ex: f64,
    kg1: f64,
    kp: f64,
    kvb: f64,
    k: f64,
    n: f64,
    va_v: f64,
    pa_w: f64,
    ia_ma: f64,
    vg_max_neg: f64,
    r: f64,
    rk: f64,
    ref_power: f64,
    steps: u32,
    derate: f64,
    min_bias: f64,
    out: *mut f64,
    cap: usize,
) -> usize {
    let p = Tube { power_law: power_law != 0, mu, ex, kg1, kp, kvb, k, n };
    let pa_w = if pa_w > 0.0 { pa_w } else { 1.0 };
    let o = Opts { r, rk, ref_power, pa_w };
    let t = tables();
    let out = unsafe { std::slice::from_raw_parts_mut(out, cap) };
    let pa_max = pa_w * derate;
    let va_max = if va_v > 0.0 { va_v } else { 400.0 };
    let ia_max = if ia_ma > 0.0 { ia_ma / 1e3 } else { 1e9 / 1e3 };
    let va_min = va_max * 0.35;
    let nv = steps as usize;
    let mut count = 0;
    for a in 0..=nv {
        let va = va_min + (va_max - va_min) * a as f64 / nv as f64;
        let i_top = ia_max.min(pa_max / va);
        let i_bot = i_top * 0.3;
        for b in 0..=nv {
            let ia = i_bot + (i_top - i_bot) * b as f64 / nv as f64;
            let vg = match grid_for_f(&p, va, ia) {
                Some(v) => v,
                None => continue,
            };
            if vg > -min_bias {
                continue;
            }
            if vg_max_neg > 0.0 && -vg > vg_max_neg {
                continue;
            }
            if (count + 1) * FIELDS > cap {
                return count;
            }
            if candidate_f(&p, va, ia, &o, &t, &mut out[count * FIELDS..]) {
                count += 1;
            }
        }
    }
    count
}

/// The maths alone: n calls of one function over the range of arguments the sweep uses, summed, so the cost
/// of each function can be set against JavaScript's (bench-core.js runs the same loops in JavaScript).
/// which: 0 exp, 1 log1p, 2 pow, 3 cos, 4 one Koren plate current (Koren parameters as given).
#[no_mangle]
pub extern "C" fn math_loop(which: u32, n: u32, mu: f64, ex: f64, kg1: f64, kp: f64, kvb: f64) -> f64 {
    let p = Tube { power_law: false, mu, ex, kg1, kp, kvb, k: 0.0, n: 1.5 };
    let mut s = 0.0;
    for i in 0..n {
        let u = (i % 1000) as f64 * 1e-3;
        s += match which {
            0 => mathf::exp(-20.0 + 25.0 * u),
            1 => mathf::ln_1p(150.0 * u),
            2 => mathf::powf(0.05 + 50.0 * u, 1.4),
            3 => mathf::cos(57.0 * u),
            _ => plate_current(&p, 450.0 * u, -120.0 * ((i % 997) as f64 * 1e-3)),
        };
    }
    s
}

/// One Koren plate current, exported to measure what a single call across the JS/WASM boundary costs.
#[no_mangle]
pub extern "C" fn plate_current_koren(mu: f64, ex: f64, kg1: f64, kp: f64, kvb: f64, va: f64, vg: f64) -> f64 {
    let p = Tube { power_law: false, mu, ex, kg1, kp, kvb, k: 0.0, n: 1.5 };
    plate_current(&p, va, vg)
}
