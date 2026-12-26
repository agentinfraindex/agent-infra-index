import { listed } from '../../../lib/data';
import { pricingComparison, pricingDatasets } from '../../../lib/pricing-comparisons.mjs';

export function getStaticPaths() {
  return pricingDatasets.map(dataset => ({ params: { dataset } }));
}

export function GET({ params }: ReturnType<typeof getStaticPaths>[number]) {
  return Response.json(pricingComparison(params.dataset, listed));
}
