import type { Provider } from './types';

interface PlacementWindow {
  payment_confirmed: boolean;
  starts_at: string;
  ends_at: string;
}

interface FeaturedPlacement extends PlacementWindow {
  id: string;
  provider_id: string;
  category: string;
}

type DateInput = Date | string | number;

// Paid placements are separate from directory/benchmark ordering.
export function placementActive(placement: PlacementWindow, now: DateInput = new Date()) {
  const time = new Date(now).getTime();
  return placement.payment_confirmed === true && time >= Date.parse(placement.starts_at) && time < Date.parse(placement.ends_at);
}
function timestamp(value: unknown) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().replace('.000Z', 'Z') === value.replace('.000Z', 'Z');
}
export function validatePlacements(placements: FeaturedPlacement[], providers: readonly Pick<Provider, 'id' | 'category'>[]) {
  if (!Array.isArray(placements)) throw new Error('Featured placements must be an array');
  const ids = new Set<string>();
  for (const placement of placements) {
    const provider = providers.find(p => p.id === placement.provider_id);
    if (!provider || provider.category !== placement.category || !/^[a-z0-9][a-z0-9-]*$/.test(placement.id) || ids.has(placement.id)) throw new Error(`Invalid featured identity/category: ${placement.id}`);
    ids.add(placement.id);
    if (placement.payment_confirmed !== true || !timestamp(placement.starts_at) || !timestamp(placement.ends_at) || Date.parse(placement.ends_at) <= Date.parse(placement.starts_at)) throw new Error(`Invalid paid placement window: ${placement.id}`);
    for (const other of placements) if (other !== placement && other.category === placement.category && Date.parse(other.starts_at) < Date.parse(placement.ends_at) && Date.parse(placement.starts_at) < Date.parse(other.ends_at)) throw new Error(`Overlapping featured bookings in ${placement.category}`);
  }
  return placements;
}
export function pendingOrActive(placements: readonly FeaturedPlacement[], now: DateInput = new Date()) {
  return placements.filter(p => Date.parse(p.ends_at) > new Date(now).getTime());
}
export function providerPlacements(placements: readonly FeaturedPlacement[], providerId: string, category: string, now: DateInput = new Date()) {
  return pendingOrActive(placements, now).filter(p => p.provider_id === providerId && p.category === category);
}
