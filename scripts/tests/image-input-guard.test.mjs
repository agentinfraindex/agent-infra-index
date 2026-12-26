import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire, findPackageJSON } from 'node:module';
import { pathToFileURL } from 'node:url';

test('the build blocks AVIF input through both Sharp entry points and Astro', async () => {
  const site = new URL('../../site/package.json', import.meta.url);
  const fromSite = createRequire(site);
  const servicePath = fromSite.resolve('astro/assets/services/sharp');
  const { default: service } = await import(servicePath);
  const manifest = findPackageJSON('sharp', servicePath);
  assert.ok(manifest);
  assert.equal(manifest, findPackageJSON('sharp', site));
  const entry = fromSite(manifest).exports['.'].import.default;
  const { default: esm } = await import(new URL(entry, pathToFileURL(manifest)));
  const cjs = createRequire(servicePath)('sharp');
  assert.notEqual(esm, cjs);
  assert.equal(cjs, fromSite('sharp'));

  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><circle cx="4" cy="4" r="3"/></svg>');
  const png = await esm(svg).png().toBuffer();
  const avif = await esm(svg).avif().toBuffer();
  const warnings = [];
  const transform = () => service.transform(avif, { src: 'test.avif', format: 'png' },
    { service: { config: {} } }, { warn: message => warnings.push(message) });

  // Prove that both codecs and the service work before loading the build guard.
  for (const sharp of [esm, cjs]) {
    assert.equal((await sharp(avif).metadata()).format, 'heif');
    await sharp(avif).png().toBuffer();
  }
  assert.equal((await transform()).format, 'png');

  await import('../../site/astro.config.mjs');
  const refused = /unsupported image format|blocked/i;
  for (const sharp of [esm, cjs]) {
    await assert.rejects(sharp(avif).metadata(), refused);
    await assert.rejects(sharp(avif).png().toBuffer(), refused);
    assert.equal((await sharp(png).metadata()).format, 'png');
    assert.deepEqual(await sharp(svg).png().toBuffer(), png);
  }

  const guarded = await import('../../site/src/lib/image-input-guard.mjs');
  assert.equal(guarded.default, esm);
  assert.equal(guarded.sharpCjs, cjs);

  // Astro 7 catches decode failures and passes the original bytes through.
  const result = await transform();
  assert.equal(warnings.length, 1);
  assert.equal(result.format, 'heif');
  assert.deepEqual(result.data, avif);
});
