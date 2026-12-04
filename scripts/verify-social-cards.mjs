import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { socialCards, socialPreview, cardWidth, cardHeight } from '../site/src/lib/social-cards.mjs';

export function verifySocialCards(root) {
  const pages = ['/', '/benchmarks/', ...socialCards.filter(card => card.key.startsWith('benchmarks-')).map(card => `/benchmarks/weeks/${card.key.slice(11)}/`),
    ...socialCards.filter(card => card.key.startsWith('provider-')).map(card => `/p/${card.key.slice(9)}/`),
    ...socialCards.filter(card => card.key.startsWith('alternatives-')).map(card => `/p/${card.key.slice(13)}/alternatives/`),
    '/pricing/', ...socialCards.filter(card => card.key.startsWith('pricing-provider-')).map(card => `/p/${card.key.slice(17)}/pricing/`), '/sandboxes/picker/'];
  for (const page of pages) {
    const html = fs.readFileSync(path.join(root, page, 'index.html'), 'utf8');
    const tags = [...html.matchAll(/<meta\s+[^>]*>/g)].map(([tag]) => Object.fromEntries([...tag.matchAll(/([\w:-]+)="([^"]*)"/g)].map(([, key, value]) => [key, value])));
    const meta = name => {
      const matches = tags.filter(tag => tag.name === name || tag.property === name);
      assert.equal(matches.length, 1, `${page} ${name}: expected one tag`);
      return matches[0].content;
    };
    const preview = socialPreview(page);
    assert.equal(meta('twitter:card'), 'summary_large_image', page);
    assert.equal(meta('og:image'), preview.url, page);
    assert.equal(meta('twitter:image'), preview.url, page);
    assert.equal(meta('og:image:width'), String(cardWidth), page);
    assert.equal(meta('og:image:height'), String(cardHeight), page);
    // The alt text includes quotes only if encoded by the HTML serializer.
    const encodedAlt = preview.alt.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
    assert.equal(meta('og:image:alt'), encodedAlt, page);
    assert.equal(meta('twitter:image:alt'), encodedAlt, page);
    const png = fs.readFileSync(path.join(root, new URL(preview.url).pathname));
    assert.deepEqual(png.subarray(0, 8), Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), page);
    assert.equal(png.readUInt32BE(16), cardWidth, page);
    assert.equal(png.readUInt32BE(20), cardHeight, page);
  }
  return pages.length;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const count = verifySocialCards(path.resolve(process.argv[2] ?? 'site/dist'));
  console.log(`Verified large-card metadata and 1200x630 PNGs on ${count} shared pages.`);
}
