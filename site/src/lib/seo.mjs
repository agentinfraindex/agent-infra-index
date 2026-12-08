export const SITE = 'https://agentinfraindex.com';
export const publisher = {
  '@type': 'Organization', '@id': `${SITE}/#organization`, name: 'Agent Infra Index', url: SITE,
  description: 'Independent research directory of infrastructure for AI agents, with source-linked pricing, setup guidance and dated benchmark evidence.',
  sameAs: ['https://x.com/agentinfraindex'],
  logo: { '@type': 'ImageObject', url: `${SITE}/favicon.svg` },
  contactPoint: { '@type': 'ContactPoint', contactType: 'Research corrections and general inquiries', url: `${SITE}/contact/` },
};
export function canonicalUrl(pathname) {
  return new URL(pathname.split('?')[0].split('#')[0], SITE).href;
}
export function serializeJsonLd(value) { return JSON.stringify(value).replaceAll('<', '\\u003c'); }

const website = { '@type': 'WebSite', '@id': `${SITE}/#website`, name: 'Agent Infra Index', url: SITE };
const pageTypes = {
  '/about/': 'AboutPage', '/contact/': 'ContactPage',
  '/compare/': 'CollectionPage', '/pricing/': 'CollectionPage',
  '/discover/': 'CollectionPage', '/discover/weeks/': 'CollectionPage',
  '/free-tier/': 'CollectionPage',
};

export function pageTitle(title) {
  // Keep meaningful names and subjects intact when only the site suffix is long.
  return title.length > 60 ? title.replace(/ \| Agent Infra Index$/, '') : title;
}

export function pageSchema(path, name, description, fields = {}) {
  if (path === '/') return { '@context': 'https://schema.org', ...website, description, publisher };
  return { '@context': 'https://schema.org', '@type': pageTypes[path] ?? 'WebPage',
    name, description, url: canonicalUrl(path), isPartOf: website, publisher, ...fields };
}

function itemList(items) {
  return { '@type': 'ItemList', itemListElement: items.map(({ name, url }, index) =>
    ({ '@type': 'ListItem', position: index + 1, name, url: canonicalUrl(url) })) };
}

export function pricingSchema(page) {
  const { provider } = page;
  return pageSchema(page.url, page.title, page.description, {
    about: { '@type': 'Service', name: provider.name, url: provider.homepage },
  });
}

export function alternativesSchema(page) {
  return pageSchema(page.url, page.title, page.description, {
    '@type': 'CollectionPage',
    mainEntity: itemList(page.alternatives.map(({ provider }) => ({ name: provider.name, url: `/p/${provider.id}/` }))),
  });
}

export function comparisonSchema(pair) {
  return pageSchema(pair.url, pair.name, pair.description, {
    mainEntity: itemList(pair.batches.map(batch => ({
      name: `${batch.provider.name} · ${batch.data.week}`, url: batch.resultUrl,
    }))),
  });
}
export function collectionSchema(category, title, providers) {
  return { '@context': 'https://schema.org', '@type': 'CollectionPage', name: `${title} compared`, url: `${SITE}/c/${category}/`, publisher,
    mainEntity: { '@type': 'ItemList', itemListElement: providers.map((p, index) => ({ '@type': 'ListItem', position: index + 1, item: { '@type': 'Service', name: p.name, description: p.claims?.description?.value, url: `${SITE}/p/${p.id}/` } })) } };
}
export function providerSchema(provider) {
  return { '@context': 'https://schema.org', '@type': 'WebPage', name: `${provider.name} pricing and agent instructions`, url: `${SITE}/p/${provider.id}/`, publisher,
    mainEntity: { '@type': 'Service', name: provider.name, description: provider.claims?.description?.value, url: provider.homepage }, hasPart: { '@type': 'WebPageElement', name: 'Agent instructions', url: `${SITE}/p/${provider.id}/#agent-instructions` } };
}

export const benchmarkFaq = [
  { question: 'Are these providers ranked?', answer: 'No. Results are listed alphabetically within each workload. Ten samples are a small comparison snapshot; default resources, regions, quotas, and failures can affect the results.' },
  { question: 'Do benchmarks verify pricing or free access?', answer: 'No. Pricing, free access, and agent instructions have separate source dates and review states. Successful benchmark samples do not renew those confirmations.' },
];
export const benchmarkFaqSchema = { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: benchmarkFaq.map(faq => ({ '@type': 'Question', name: faq.question, acceptedAnswer: { '@type': 'Answer', text: faq.answer } })) };

export function jobListSchema(jobs) {
  return { '@context': 'https://schema.org', '@type': 'ItemList',
    itemListElement: jobs.map((job, index) => ({ '@type': 'ListItem', position: index + 1,
      name: job.title, url: SITE + '/jobs/' + job.id + '/' })) };
}

export function breadcrumbSchema(trail, canonical) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: trail.map(({ label, href }, index) => ({
      '@type': 'ListItem', position: index + 1, name: label,
      item: href ? new URL(href, SITE).href : canonical,
    })),
  };
}

export function jobArticleSchema(job) {
  return { '@context': 'https://schema.org', '@graph': [
    { '@type': 'Article', headline: job.title, description: job.description, mainEntityOfPage: SITE + job.url,
      dateModified: job.updated, publisher },
  ] };
}

export function sandboxPickerSchema(data) {
  const url = SITE + data.url;
  return { '@context': 'https://schema.org', '@graph': [
    { '@type': 'CollectionPage', name: data.title, description: data.description, url, dateModified: data.status_as_of_build, publisher,
      mainEntity: { '@type': 'ItemList', numberOfItems: data.rows.length, itemListElement: data.rows.map((row, index) => ({
        '@type': 'ListItem', position: index + 1, item: { '@type': 'Service', name: row.name, description: row.description, url: SITE + row.url },
      })) } },
    { '@type': 'Dataset', name: `${data.title} saved inputs`, description: data.limits, url: SITE + data.source_url.replace(SITE, ''),
      dateModified: data.status_as_of_build, creator: publisher,
      distribution: [{ '@type': 'DataDownload', encodingFormat: 'application/json', contentUrl: data.source_url }] },
  ] };
}
