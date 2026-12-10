// Node 24+: node tools/joint/forefoot/prepare-blender-source.mjs BASE.glb STUDY.glb
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [input, output] = process.argv.slice(2);
assert.ok(input && output && path.resolve(input).toLowerCase() !== path.resolve(output).toLowerCase(),
  'Provide separate source and destination GLB paths');
const decoder = pathToFileURL(path.resolve('site/vendor/addons/meshopt_decoder.module.js')).href;
registerHooks({ resolve(specifier, context, next) {
  if (specifier === 'three/examples/jsm/libs/meshopt_decoder.module.js') return { url: decoder, shortCircuit: true };
  return next(specifier, context);
} });
const { readGlb, writeGlb } = await import('../shoulder/shoulder-s4/lib/glb.mjs');
const { json, views } = await readGlb(input);
writeGlb(output, json, views);
