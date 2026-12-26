import { socialCards, cardSlug } from '../../../lib/social-cards.mjs';
import { renderSocialCard } from '../../../lib/social-card-image.mjs';

export function getStaticPaths() {
  return socialCards.map(card => ({ params: { card: cardSlug(card) }, props: { card } }));
}

export async function GET({ props }: ReturnType<typeof getStaticPaths>[number]) {
  const png = await renderSocialCard(props.card);
  return new Response(new Uint8Array(png), { headers: { 'Content-Type': 'image/png' } });
}
