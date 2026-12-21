# Rust compiled to WebAssembly, against JavaScript: what the proof of concept measured

Proof of concept for SPEC decision D1, measured on 2026-12-19. To run it again: `./build.sh` (needs Rust with the `wasm32-unknown-unknown` target), then `node bench-node.js`, then `NODE_PATH=<folder holding playwright> node bench-browser.js`. Or open `poc.html` from the file system and press the button.

## Decision

**JavaScript stays. The engine gets the faster algorithm (SPEC E1), written in JavaScript. No Rust and no WebAssembly, either for the engine or for the interface.**

WebAssembly beats JavaScript on some programs:

- long loops of plain arithmetic over large arrays;
- 64-bit integer or SIMD work;
- existing C, C++ or Rust libraries brought to the web.

This engine is not that kind of program. Its time goes into `exp`, `log` and `pow`, and browsers already run their own versions of those as fast native code for JavaScript.

Four measurements decide it. All are for the bench's slowest call, "Suggest operating points" on Plinth 45's output stage.

1. **The same algorithm in WebAssembly is slower than JavaScript in every browser measured.**
   - Chrome: 1790 ms against 622 ms, 2.9 times as long.
   - WebKit (Safari's engine, which every iPhone browser uses): 1816 ms against 538 ms, 3.4 times.
   - Node: 1.8 times.
2. **A better algorithm, kept in JavaScript, gives the gain.** The answers are the same.
   - Chrome: 622 → 33 ms.
   - WebKit: 538 → 35 ms.
   - Chrome with its CPU slowed four times: 2.6 s → 140 ms.
3. **The faster algorithm is still slower in WebAssembly than in JavaScript:** 63 against 33 ms in Chrome, and 63 against 35 ms in WebKit. Lent the browser's own maths functions, it comes within 5 % in Chrome and 17 % in WebKit, but is never ahead.
4. **Native Rust, the ceiling for any WebAssembly, is barely ahead.** No browser can run native code, but it shows the most any WebAssembly could reach. On this machine it does the faster algorithm in 30.6 ms against Chrome's JavaScript at 33.3 ms. On today's algorithm it is slower than Chrome: 851 against 622 ms.

## What was compared

Every arm runs the same sweep, and every arm must reproduce today's engine's numbers (see "Agreement" below).

| Arm | What it is |
|---|---|
| JS, today | `Bench.recommend` in `app/bench.js`, unchanged. |
| JS, written like the Rust | `recommend` in `engine-tight.js`: the same algorithm with plain numbers and preallocated arrays. It separates code style from language. |
| JS, faster algorithm | `recommendFast` in `engine-tight.js`. Illinois root finding (regula falsi with halving) replaces the fixed-count bisections, and the 32-point cosine and sine tables are computed once. |
| WASM | `recommend` in `src/lib.rs`, translated line for line. Rust 1.94.1, opt-level 3, LTO, no dependencies, loaded from base64 so it works from `file://`. |
| WASM, browser's maths | The same module, built to import the browser's `Math.exp`, `log1p`, `pow`, `cos` and `sin` instead of carrying Rust's own. |
| WASM, faster algorithm | `recommend_fast` in `src/lib.rs`, in both builds. |
| Native Rust | The same `src/lib.rs` compiled for this machine (`src/bin/native.rs`), with both algorithms. It is the ceiling for WebAssembly, not something a browser can run. |

The sweeps:

| Sweep | What it is | Points kept |
|---|---|---|
| `p45-output` | Plinth 45, the 45 output stage, as the bench asks for it: a 14 × 14 grid | 181 |
| `p45-driver` | Plinth 45, the C3g driver | 184 |
| `300b-output` | The 300B SE output stage at 1 W | 196 |
| `combo` | Every valve in the library × four plate loads, a 10 × 10 grid each (Node only) | 1840 |

## Results

### Browsers

The page was opened from `file://`. The table gives median milliseconds over three timed rounds after one warm-up. Arms ran in a rotating order, one browser at a time. The browsers were Playwright 1.64.1's headless Chromium 156.0.8078.4 and WebKit 27.2, on an Apple M5 Pro with 15 cores.

| Sweep | Browser | JS today | JS like the Rust | **JS faster** | WASM | WASM, browser's maths | WASM faster | WASM faster, browser's maths |
|---|---|---|---|---|---|---|---|---|
| p45-output | Chrome | 622 | 627 | **33.3** | 1791 | 1014 | 62.7 | 34.9 |
| p45-driver | Chrome | 565 | 569 | **39.5** | 1637 | 943 | 75.4 | 41.3 |
| 300b-output | Chrome | 707 | 737 | **55.5** | 2081 | 1167 | 104.7 | 58.2 |
| p45-output | WebKit | 538 | 534 | **35** | 1816 | 1195 | 63 | 41 |
| p45-driver | WebKit | 483 | 482 | **41** | 1658 | 1122 | 75 | 50 |
| 300b-output | WebKit | 626 | 611 | **58** | 2107 | 1383 | 105 | 69 |
| p45-output | Chrome, CPU slowed 4× | 2617 | – | **140** | 7545 | – | 264 | – |

The slowed CPU is a stand-in for a phone: Chrome's DevTools CPU throttle at rate 4. WebKit's clock reads whole milliseconds.

### Node, with native Rust

Node 22.16.0 (V8 12.4). Median of five rounds (two for `combo`), arms interleaved and rotated. Native Rust ran from the same script with the same sweeps.

| Sweep | JS today | JS like the Rust | **JS faster** | WASM | WASM, browser's maths | WASM faster | WASM faster, browser's maths | Native | Native faster |
|---|---|---|---|---|---|---|---|---|---|
| p45-output | 1039 | 1057 | **61.5** | 1838 | 1805 | 64.8 | 62.9 | 851 | 30.6 |
| p45-driver | 932 | 947 | **71.3** | 1683 | 1638 | 76.2 | 73.0 | 793 | 35.8 |
| 300b-output | 1219 | 1237 | **100.0** | 2132 | 2081 | 105.9 | 101.9 | 981 | 49.5 |
| combo | 11 361 | 11 477 | **754** | 20 201 | 19 733 | 801 | 773 | 9 307 | 377 |

Node's V8 is older than Chrome's: Chrome runs today's JavaScript 1.7 times faster than Node does, but its WebAssembly no faster. That is why the WebAssembly penalty is larger in the browser than in Node.

### Agreement with today's engine

The figure is the worst relative difference over every point and every field (bias, ra, gm, µ, power, swing, distortion at clipping and at the reference level).

| Arm | Worst difference |
|---|---|
| JS written like the Rust; WASM with the browser's maths | 0: identical to the last bit |
| WASM with Rust's maths | at most 7e-9, from last-digit differences in `exp`, `log1p` and `pow` |
| Faster algorithm, every build | at most 3.2e-7 |

The 3.2e-7 comes from today's solver, not the new one. Today's engine halves the clipping swing 24 times and the drive for the reference power 40 times. The same bisection with 52 and 60 halvings is closer to the exact answer, and against it:

| Sweep | Faster algorithm vs finer bisection | Today's engine vs finer bisection |
|---|---|---|
| 45, power | 2.4e-9 | 1.6e-7 |
| 300B, distortion at full drive | 1.2e-9 | 3.2e-7 |

On the C3g's distortion at the reference level, all three differ by about 2.5e-8, on a figure of order 0.01 %.

## Why WebAssembly does not win here

1. **The time goes into maths functions.** A CPU profile of the WebAssembly sweep in Node puts 82 % of the time in three functions: `pow` 44 %, `log1p` 22 % and `exp` 16.5 %. The sweep's own code takes 12 %.
2. **WebAssembly has no instructions for these functions.** It has instructions for add, multiply, divide and square root, but none for `exp`, `log` or `pow`. So the Rust build carries its own versions (Rust's `compiler_builtins`), compiled to WebAssembly. JavaScript calls the browser's built-in versions, which are compiled natively. Each function was timed alone over 2 million independent calls, in nanoseconds a call:

   | Function | Chrome JS | Chrome WASM | Chrome WASM, browser's maths | WebKit JS | WebKit WASM | WebKit WASM, browser's maths | Node JS | Node WASM | Native |
   |---|---|---|---|---|---|---|---|---|---|
   | exp | 3.1 | 3.7 | 3.0 | 1.5 | 2.5 | 5 | 3.0 | 3.9 | 1.6 |
   | log1p | 3.3 | 3.8 | 7.6 | 2.5 | 3 | 6 | 3.7 | 4.2 | 2.3 |
   | pow | 5.6 | 17.5 | 5.5 | 5 | 14.5 | 10 | 16.1 | 17.7 | 4.5 |
   | cos | 4.0 | 5.2 | 4.0 | 2 | 7 | 6 | 5.9 | 6.0 | 2.3 |
   | one plate current | 18.0 | 40.1 | 22.4 | 14.5 | 33 | 26 | 35.0 | 41.6 | 13.9 |

3. **Lending WebAssembly the browser's own functions closes most of the gap in Chrome, but less elsewhere.** In Chrome, `pow` drops to 5.5 ns, and the faster sweep comes within 5 % of JavaScript. In WebKit, crossing from WebAssembly into the browser costs more (`pow` 10 ns). In Node's older V8, `pow` through the import takes 58.6 ns a call. Even at best it only draws level.
4. **Ruled out as causes, by measurement:**
   - V8's baseline WebAssembly compiler: with the optimising compiler only, 1844 ms, as by default (with the baseline compiler only, 2057 ms).
   - Rust's optimisation level: levels 2, 3, s and z all give 1836 to 1859 ms.
   - Unusual arguments: those the sweep passes are all ordinary (for `pow`, a base of 1.1 to 32 for 98 % of calls).
   - Code style: JavaScript written like the Rust runs as fast as today's.
5. **Not pinned down: inside today's bisection sweep, Rust's `pow` costs about 50 ns a call in WebAssembly.** The profile gives 0.8 s over 17 million calls, against 18 ns in the loop of independent calls. The sweep feeds each answer into the next call. Why that costs WebAssembly so much more than JavaScript was not found. It does not change the decision: with the faster algorithm, which the bench adopts either way, WebAssembly comes to about 5 % behind JavaScript in Node and stays behind.

## What WebAssembly would cost the project

| Cost | What it means |
|---|---|
| Size | 46 kB of WebAssembly for the sweep alone (17 kB gzipped). That covers both algorithms and the test exports. As the base64 script `file://` needs, it is 62 kB. `app/bench.js`, the whole engine, is 27 kB (8.6 kB gzipped). |
| Start-up | Decoding the base64 and compiling the module takes 2 ms in Chrome and in WebKit, and 5 ms with the CPU slowed four times. This is no obstacle. |
| `file://` | It works, as `poc.html` shows: classic scripts, the bytes inlined as base64, asynchronous instantiation. Module scripts and fetching a `.wasm` file do not work from `file://`. |
| Toolchain | Anyone changing the engine needs Rust and the `wasm32-unknown-unknown` target. The alternative is a committed generated file that can drift from its source. |
| Two engines | `tools/build.js` fits the tube models with the JavaScript engine at build time (the 300B fit takes 1.9 s in Node). An engine in WebAssembly would need the JavaScript one kept identical beside it, or a second build path for the fits. |
| Debugging | Today the bench's numbers can be stepped through in any browser's developer tools, in the units the records use. In WebAssembly they cannot. |

## What to do instead

1. **Build E1, the faster algorithm, in `app/bench.js`.**
   - Use Illinois root finding for the grid voltage, the load-line point, the clipping swing and the drive for the reference power.
   - Compute the 32-point cosine and sine tables once.
   - Start from `recommendFast` in `engine-tight.js`, which works and has been checked.
   - Accept it against a fine bisection to 1e-7 (measured 2.5e-8 at worst) and against today's engine to 1e-6 (measured 3.2e-7).
2. **Keep the page responsive on slow phones.** With the CPU slowed four times the faster sweep still takes 140 ms, above the spec's 50 ms slice. Slice the sweep (one plate voltage per slice), or run it in a worker built from a Blob, because `file://` refuses worker scripts loaded by URL.
3. **Other engine work measured on the way, for the record.** Neither job needs WebAssembly, and the second could move to build time.

   | Job | Chrome | CPU slowed 4× |
   |---|---|---|
   | Evaluating a whole design | 8 ms | 35 ms |
   | Checking a design page's author numbers against the bench | 26 ms | 108 ms |
4. **Revisit WebAssembly only in two cases.** Measure first with this harness, in both Chrome and WebKit.
   - To reuse native code that already exists: ngspice compiled to WebAssembly, if a general simulator is ever wanted (SPEC D15).
   - For heavy numerics that the faster algorithm cannot bring under the page budget, such as tolerance runs over thousands of chains.

## Limits of this proof

- **One machine:** an Apple M5 Pro. The phone was simulated with Chrome's CPU throttle, not measured on a phone.
- **No Firefox:** its engine is not installed here.
- **Sweep only:** the WebAssembly covers the sweep, not the whole engine. The sweep is the one call that is slow today.
- **Background load:** a load average of 1.4 to 2.1 on 15 cores, from other work on the machine. Arms were interleaved and rotated so that any drift falls on all arms alike. Per-round times varied by at most 1.0 % in Node and Chrome, and by 2.4 % in WebKit, whose clock reads whole milliseconds.
- **Earlier timings superseded:** the timings in SPEC 6.4 under "What was measured while drafting" were a first look, taken before this proof of concept. These results replace them.

## Files

| File | Role |
|---|---|
| `src/lib.rs`, `src/bin/native.rs`, `Cargo.toml`, `Cargo.lock` | The Rust: both algorithms, the per-function maths loops, the native runner. |
| `build.sh` | Builds both WebAssembly modules and the native runner, then writes the base64 scripts. |
| `engine-tight.js` | The JavaScript control arm and the faster algorithm. |
| `wasm-engine.js` | Loads a module from bytes and calls its sweeps. |
| `bench-core.js` | The sweeps, the timing and the agreement check, shared by Node and the page. |
| `bench-node.js`, `bench-browser.js`, `poc.html` | The three ways to run it. |
| `engine.wasm`, `engine-jsmath.wasm`, `engine-wasm.js`, `engine-jsmath-wasm.js` | Generated by `build.sh`. They are committed so that `poc.html` and `bench-node.js` run without Rust; `bench-node.js` also needs the native runner, which `build.sh` makes. |
| `results-node.json`, `results-browser.json` | The runs above. |
