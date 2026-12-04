import taxonomy from '../../../data/coverage/categories.json' with { type: 'json' };
import { SITE } from './seo.mjs';

export const categories = taxonomy.categories.filter(category => category.state === 'active').map(category => category.id);
const string = (maxLength, extra = {}) => ({ type: 'string', minLength: 1, maxLength, ...extra });
const url = string(500, { format: 'uri', pattern: '^https?://', description: 'Public HTTP or HTTPS URL without credentials.' });

export const submissionSchema = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  $id: SITE + '/data/submission-schema.json',
  title: 'Provider submission',
  type: 'object',
  additionalProperties: false,
  required: ['name', 'website', 'docs_url', 'category', 'pricing_url', 'email', 'submitter_role'],
  properties: {
    name: string(120),
    website: url,
    docs_url: url,
    category: { type: 'string', enum: categories },
    pricing_url: url,
    email: string(254, { format: 'email', description: 'Contact at the same registrable domain as the vendor website (including its subdomains).' }),
    submitter_role: { type: 'string', enum: ['vendor_representative', 'authorized_by_user'] },
    benchmark_note: string(2000, { description: 'Include to request free benchmarking. Describe a relevant workload.' }),
    provider_id: string(120, { pattern: '^[a-z0-9]+(-[a-z0-9]+)*$', description: 'For corrections, include the stable ID from the existing provider listing.' }),
    notes: string(2000, { description: 'For a correction, describe the change and cite a public source.' }),
  },
};
