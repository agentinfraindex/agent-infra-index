import sharp from './image-input-guard.mjs';
import { mascotBytes } from './social-cards.mjs';

export async function renderSocialCard(card) {
  const image = sharp(Buffer.from(card.svg));
  if (card.mascot) {
    const mascot = await sharp(mascotBytes).resize(400, 400).png().toBuffer();
    image.composite([{ input: mascot, left: 770, top: 142 }]);
  }
  return image.png().toBuffer();
}
