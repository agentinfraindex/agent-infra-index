import sharp from 'sharp';

// Block AVIF, HEIC and HEIF input, including metadata reads, before rendering.
sharp.block({ operation: ['VipsForeignLoadHeif'] });

export default sharp;
