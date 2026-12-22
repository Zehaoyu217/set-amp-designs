#!/usr/bin/env node
/* SET amp designs: the part of three.js the 3D bench uses, as one classic script (app/vendor/three.js, global THREE).
   The pages work from file://, where a module cannot be imported, and a phone should not load what nothing calls: so
   the names below are taken from vendor/three-0.187.0 and everything they do not need is left out.
     ESBUILD=/path/to/esbuild node tools/bundle_three.js
   Run it only when three.js or this list changes; the result is in the repository. esbuild 0.25 made it. MIT. */
'use strict';
const { execFileSync } = require('child_process'), fs = require('fs'), path = require('path'), os = require('os');
const ROOT = path.resolve(__dirname, '..'), V = '0.187.0';
const NAMES = ['WebGLRenderer', 'Scene', 'Group', 'Mesh', 'InstancedMesh', 'Sprite', 'PerspectiveCamera', 'DirectionalLight', 'HemisphereLight', 'PointLight', 'PMREMGenerator',
  'BufferGeometry', 'BufferAttribute', 'Float32BufferAttribute', 'BoxGeometry', 'CylinderGeometry', 'SphereGeometry', 'LatheGeometry', 'TorusGeometry', 'PlaneGeometry', 'CircleGeometry', 'RingGeometry', 'ExtrudeGeometry', 'ShapeGeometry',
  'Shape', 'Path', 'MeshStandardMaterial', 'MeshBasicMaterial', 'SpriteMaterial', 'ShadowMaterial', 'CanvasTexture', 'Color', 'Vector2', 'Vector3', 'Quaternion', 'Matrix4', 'Euler', 'Raycaster', 'Plane', 'Box3',
  'SRGBColorSpace', 'LinearSRGBColorSpace', 'ACESFilmicToneMapping', 'PCFShadowMap', 'DoubleSide', 'BackSide', 'FrontSide', 'AdditiveBlending', 'CustomBlending', 'AddEquation', 'OneFactor', 'OneMinusSrcAlphaFactor', 'RepeatWrapping', 'ClampToEdgeWrapping', 'DynamicDrawUsage'];
const bin = process.env.ESBUILD; if (!bin) { console.error('Set ESBUILD to an esbuild binary.'); process.exit(1); }
const tmp = path.join(os.tmpdir(), 'three-entry-' + process.pid + '.js'), out = path.join(ROOT, 'app/vendor/three.js');
fs.writeFileSync(tmp, 'export { ' + NAMES.join(', ') + " } from '" + path.join(ROOT, 'vendor/three-' + V, 'three.module.js') + "';\n");
fs.mkdirSync(path.dirname(out), { recursive: true });
execFileSync(bin, [tmp, '--bundle', '--minify', '--format=iife', '--global-name=THREE', '--target=es2020', '--legal-comments=none', '--outfile=' + out], { stdio: 'inherit' });
const text = fs.readFileSync(out, 'utf8').replace(/<\/script/g, '<\\/script');
fs.writeFileSync(out, `/* three.js r${V.split('.')[1]} (threejs.org), the part the 3D bench uses, made by tools/bundle_three.js.\n   Copyright 2010-2026 three.js authors. MIT licence: vendor/three-${V}/LICENSE. */\n` + text);
console.log('app/vendor/three.js', (fs.statSync(out).size / 1024).toFixed(0) + ' KB');
