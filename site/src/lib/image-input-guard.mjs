import { createRequire } from 'node:module';
import sharp from 'sharp';

// Sharp exposes distinct ESM and CommonJS entry points. Block AVIF, HEIC
// and HEIF input, including metadata reads, through both.
export const sharpCjs = createRequire(import.meta.url)('sharp');
for (const instance of [sharp, sharpCjs]) {
  instance.block({ operation: ['VipsForeignLoadHeif'] });
}

export default sharp;
