import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

test('the build blocks AVIF metadata and decoding while preserving SVG rasterization', async () => {
  const fromSite = createRequire(new URL('../../site/package.json', import.meta.url));
  const sharp = fromSite('sharp');
  const { default: service } = await import(fromSite.resolve('astro/assets/services/sharp'));
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><circle cx="4" cy="4" r="3"/></svg>');
  const png = await sharp(svg).png().toBuffer();
  const avif = await sharp(svg).avif().toBuffer();
  const transform = () => service.transform(avif, { format: 'png' }, { service: { config: {} } });

  // Prove the input is valid and the installed codec works before blocking it.
  assert.equal((await sharp(avif).metadata()).format, 'heif');
  assert.equal((await transform()).format, 'png');

  await import('../../site/astro.config.mjs');
  const refused = /unsupported image format|blocked/i;
  await assert.rejects(sharp(avif).metadata(), refused);
  await assert.rejects(sharp(avif).png().toBuffer(), refused);
  await assert.rejects(transform(), refused);
  assert.equal((await sharp(png).metadata()).format, 'png');
  assert.deepEqual(await sharp(svg).png().toBuffer(), png);
});
