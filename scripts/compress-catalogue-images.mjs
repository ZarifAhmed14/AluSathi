// Lossless copies only: no resizing, colour changes, or edits to stored lot photos.
import assert from 'node:assert/strict';
import { readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const folder = new URL('../public/marketplace/demo-lots/', import.meta.url);
const checkOnly = process.argv.includes('--check');
let count = 0;
for (const name of (await readdir(folder)).filter(name => /^potato-0[2-5]-v2\.png$/.test(name)).sort()) {
  const source = fileURLToPath(new URL(name, folder));
  const output = source.replace(/\.png$/, '.webp');
  const metadata = await sharp(source).metadata();
  assert.equal(metadata.space, 'srgb');
  assert.equal(metadata.hasProfile, false, 'Profiled images need a separate colour-preservation check');
  if (!checkOnly) await sharp(source).keepMetadata().webp({ lossless: true, effort: 6 }).toFile(output);
  const original = await sharp(source).raw().toBuffer({ resolveWithObject: true });
  const packed = await sharp(output).raw().toBuffer({ resolveWithObject: true });
  assert.deepEqual(packed.info, original.info, name);
  assert(original.data.equals(packed.data), `${name}: decoded pixels must be identical`);
  count++;
}
assert.equal(count, 4, 'All four catalogue covers must be checked');
console.log('PASS: four catalogue covers retain exact dimensions and decoded RGB pixels. Original PNG URLs remain available.');
