//! Proof of concept: the same sweep compiled natively (not WebAssembly), to show what Rust itself does
//! on this machine. Arguments: algorithm (0 = bisection as app/bench.js, 1 = the faster one), repeats,
//! then 18 numbers per sweep, in the order of recommend() in lib.rs
//! (power_law mu ex kg1 kp kvb k n va_v pa_w ia_ma vg_max_neg r rk ref_power steps derate min_bias).
//! Prints: median milliseconds for all sweeps together, candidates, sum of pMax, sum of thdRef.
//! Code licence: MIT.
use std::time::Instant;

fn main() {
    let args: Vec<f64> = std::env::args().skip(1).map(|s| s.parse::<f64>().expect("a number")).collect();
    if args[0] == 2.0 {
        // the maths alone: 2 n mu ex kg1 kp kvb; prints nanoseconds a call for exp, log1p, pow, cos, plate current
        let n = args[1] as u32;
        let mut out = Vec::new();
        for which in 0..5 {
            let mut best = f64::INFINITY;
            for _ in 0..4 {
                let t0 = Instant::now();
                let s = set_engine_poc::math_loop(which, n, args[2], args[3], args[4], args[5], args[6]);
                let ns = t0.elapsed().as_secs_f64() * 1e9 / n as f64;
                assert!(s.is_finite());
                if ns < best {
                    best = ns;
                }
            }
            out.push(format!("{:.2}", best));
        }
        println!("{}", out.join(" "));
        return;
    }
    let fast = args[0] != 0.0;
    let repeats = args[1] as usize;
    let cases: Vec<&[f64]> = args[2..].chunks(18).collect();
    let cap = 16 * 20000;
    let mut buf = vec![0.0f64; cap];
    let mut times = Vec::new();
    let (mut count, mut sum_p, mut sum_thd) = (0usize, 0.0f64, 0.0f64);
    let sweep = if fast { set_engine_poc::recommend_fast } else { set_engine_poc::recommend };
    for rep in 0..=repeats {
        let t0 = Instant::now();
        count = 0;
        sum_p = 0.0;
        sum_thd = 0.0;
        for c in &cases {
            let n = sweep(
                c[0] as u32, c[1], c[2], c[3], c[4], c[5], c[6], c[7], c[8], c[9], c[10], c[11], c[12], c[13], c[14],
                c[15] as u32, c[16], c[17], buf.as_mut_ptr(), cap,
            );
            for i in 0..n {
                sum_p += buf[i * 16 + 9];
                let t = buf[i * 16 + 13];
                if !t.is_nan() {
                    sum_thd += t;
                }
            }
            count += n;
        }
        let ms = t0.elapsed().as_secs_f64() * 1e3;
        if rep > 0 {
            times.push(ms); // the first run warms up
        }
    }
    times.sort_by(|a, b| a.partial_cmp(b).unwrap());
    let m = times.len() / 2;
    let median = if times.len() % 2 == 1 { times[m] } else { 0.5 * (times[m - 1] + times[m]) };
    println!("{} {} {:e} {:e}", median, count, sum_p, sum_thd);
}
