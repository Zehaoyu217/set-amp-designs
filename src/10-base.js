// ---------------------------------------------------------------- base: data, renderer, light, textures, materials
const T = THREE;
const MODEL = JSON.parse(document.getElementById('model').textContent);
const $ = (s) => document.querySelector(s);
const PI = Math.PI, DEG = PI / 180;
const errors = window.__errors;
const consoleError = console.error;
console.error = function () { errors.push(Array.prototype.join.call(arguments, ' ')); consoleError.apply(console, arguments); };
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const easeInOut = (t) => { t = clamp(t, 0, 1); return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function hash(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

const canvas = $('#gl');
let renderer;
try {
  renderer = new T.WebGLRenderer({ canvas, antialias: true });
} catch (e) {
  const f = $('#fail'); f.style.display = 'flex'; f.textContent = 'This viewer needs WebGL, and this browser could not start it.';
  throw e;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = T.SRGBColorSpace;
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFShadowMap;
renderer.localClippingEnabled = true;

const BG = '#17181b';
const scene = new T.Scene();
scene.background = new T.Color(BG);
scene.fog = new T.Fog(BG, 2200, 6000);
const camera = new T.PerspectiveCamera(30, 1, 10, 14000);

// studio light: a small room of soft panels, baked into an environment map
(function () {
  const s = new T.Scene();
  s.add(new T.Mesh(new T.BoxGeometry(12, 12, 12), new T.MeshBasicMaterial({ color: 0x3c3f45, side: T.BackSide })));
  const panel = (w, h, pos, k, col) => {
    const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(col).multiplyScalar(k), side: T.DoubleSide }));
    m.position.set(pos[0], pos[1], pos[2]); m.lookAt(0, 0, 0); s.add(m);
  };
  panel(5, 4, [-4, 4.5, 3.5], 5, '#fff3e4');      // key, upper left
  panel(3, 5, [5.5, 1.5, 1], 1.6, '#dfe6ff');     // fill, right
  panel(7, 2, [0, 5.5, -3], 2.2, '#ffffff');      // rim, rear top
  panel(10, 5, [0, 2.6, 5.8], 1.5, '#ffffff');
  panel(8, 8, [0, 5.9, 0], .9, '#ffffff');        // soft ceiling    // low front strip
  const pm = new T.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(s, 0.03).texture;
  scene.environmentIntensity = .75;
  pm.dispose();
})();

const keyLight = new T.DirectionalLight(0xfff1df, 1.15);
keyLight.position.set(-520, 900, 620);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(2048, 2048);
Object.assign(keyLight.shadow.camera, { left: -760, right: 760, top: 760, bottom: -760, near: 100, far: 2600 });
keyLight.shadow.bias = -0.0006; keyLight.shadow.normalBias = 0.7; keyLight.shadow.radius = 5;
scene.add(keyLight, keyLight.target);
const fillLight = new T.DirectionalLight(0xcdd7ff, 0.25);
fillLight.position.set(700, 320, 260);
scene.add(fillLight);
const backLight = new T.DirectionalLight(0xffffff, 0.3);            // so the rear panels are readable
backLight.position.set(300, 420, -700);
scene.add(backLight);
scene.add(new T.HemisphereLight(0xffffff, 0x1b1c20, 0.18));

// ---------------------------------------------------------------- procedural textures (no image files)
function canvasOf(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function tex(c, srgb, repeat) {
  const t = new T.CanvasTexture(c);
  if (srgb) t.colorSpace = T.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(repeat, repeat); }
  t.anisotropy = 8;
  return t;
}
function latticeNoise(seed, px, py) {            // value noise that tiles after px by py cells
  const r = rng(seed), g = new Float32Array(px * py);
  for (let i = 0; i < g.length; i++) g[i] = r();
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const x0 = ((xi % px) + px) % px, x1 = (x0 + 1) % px, y0 = ((yi % py) + py) % py, y1 = (y0 + 1) % py;
    return lerp(lerp(g[x0 + y0 * px], g[x1 + y0 * px], sx), lerp(g[x0 + y1 * px], g[x1 + y1 * px], sx), sy);
  };
}
const STONE_TILE = 320, CRINKLE_TILE = 36;       // texture tile sizes in mm
function stoneTexture() {
  const N = 512, c = canvasOf(N, N), ctx = c.getContext('2d'), img = ctx.createImageData(N, N), d = img.data;
  const base = new T.Color(MODEL.materials.stone.color), dark = new T.Color('#454542'), light = new T.Color(MODEL.materials.stone.edge_light || '#ecebe6');
  const n1 = latticeNoise(11, 6, 11), n2 = latticeNoise(23, 13, 22), n3 = latticeNoise(37, 27, 44), n4 = latticeNoise(41, 64, 64), r = rng(5);
  const b8 = (v) => Math.round(clamp(v, 0, 1) * 255);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N;
    const n = n1(u * 6, v * 11) * .45 + n2(u * 13, v * 22) * .33 + n3(u * 27, v * 44) * .22;
    const blotch = smooth((n - .47) / .1) * .86;
    const grain = (n4(u * 64, v * 64) - .5) * .07;
    let cr = lerp(base.r, dark.r, blotch) + grain, cg = lerp(base.g, dark.g, blotch) + grain, cb = lerp(base.b, dark.b, blotch) + grain;
    const s = r();
    if (s < .014) { cr = lerp(cr, light.r, .8); cg = lerp(cg, light.g, .8); cb = lerp(cb, light.b, .8); }
    else if (s < .02) { cr *= .6; cg *= .6; cb *= .6; }
    const i = (x + y * N) * 4; d[i] = b8(cr); d[i + 1] = b8(cg); d[i + 2] = b8(cb); d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return tex(c, false, 1 / STONE_TILE);            // colours above are already in working (linear) space
}
function crinkleTexture() {
  const N = 256, c = canvasOf(N, N), ctx = c.getContext('2d'), img = ctx.createImageData(N, N), d = img.data;
  const n1 = latticeNoise(3, 44, 44), n2 = latticeNoise(9, 90, 90);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const v = Math.round((n1(x / N * 44, y / N * 44) * .65 + n2(x / N * 90, y / N * 90) * .35) * 255), i = (x + y * N) * 4;
    d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return tex(c, false, 1 / CRINKLE_TILE);
}
function meshAlphaTexture() {                      // punched-mesh pattern so the filament shows through the 45's plate
  const N = 64, c = canvasOf(N, N), ctx = c.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, N, N);
  ctx.fillStyle = '#000'; ctx.beginPath(); ctx.arc(N / 2, N / 2, N * .34, 0, 2 * PI); ctx.fill();
  return tex(c, false, 1 / 2.6);
}
function radialTexture(stops, N) {
  N = N || 256; const c = canvasOf(N, N), ctx = c.getContext('2d'), g = ctx.createRadialGradient(N / 2, N / 2, 0, N / 2, N / 2, N / 2);
  stops.forEach((s) => g.addColorStop(s[0], s[1])); ctx.fillStyle = g; ctx.fillRect(0, 0, N, N);
  return tex(c, true);
}
const TEX = { stone: stoneTexture(), crinkle: crinkleTexture(), mesh: meshAlphaTexture() };

// ---------------------------------------------------------------- materials, built from MODEL.materials
const clipPlanes = [];                              // shared by every model material; filled by the section cut
const xrayMats = [];
const matCache = new Map();
function finish(m, layer, name) {
  m.clippingPlanes = clipPlanes; m.clipShadows = true; m.side = T.DoubleSide;
  if (layer === 'exterior' && name !== 'glass') { m.userData.base = { opacity: m.opacity, transparent: m.transparent }; xrayMats.push(m); }
  return m;
}
function mat(name, layer, unique) {
  const key = name + '|' + layer + '|' + (unique || '');
  if (matCache.has(key)) return matCache.get(key);
  const d = MODEL.materials[name] || {};
  let m;
  if (name === 'stone') m = new T.MeshStandardMaterial({ color: 0xffffff, map: TEX.stone, roughness: d.roughness, metalness: d.metalness });
  else if (name === 'glass') m = new T.MeshPhysicalMaterial({ color: d.color, transmission: d.transmission, roughness: d.roughness, ior: d.ior, thickness: d.thickness, metalness: 0, envMapIntensity: 1.4, specularIntensity: 1 });
  else if (d.emissive) m = new T.MeshStandardMaterial({ color: d.color, emissive: d.emissive, emissiveIntensity: d.emissive_intensity_off || 0, roughness: .25, metalness: 0 });
  else {
    m = new T.MeshStandardMaterial({ color: d.color || '#777777', roughness: d.roughness == null ? .6 : d.roughness, metalness: d.metalness || 0 });
    if (/crinkle/.test(name)) { m.bumpMap = TEX.crinkle; m.bumpScale = 1.6; }
  }
  matCache.set(key, finish(m, layer, name));
  return m;
}
function plainMat(color, roughness, metalness, layer, extra) {   // for colours that sit inside a compound material entry
  const key = 'plain|' + color + '|' + roughness + '|' + metalness + '|' + layer + '|' + JSON.stringify(extra || {});
  if (matCache.has(key)) return matCache.get(key);
  const m = finish(new T.MeshStandardMaterial(Object.assign({ color, roughness, metalness }, extra || {})), layer, 'plain');
  matCache.set(key, m);
  return m;
}
