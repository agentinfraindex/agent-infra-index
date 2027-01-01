const labels = {
  '/404/': 'Page not found',
  '/benchmarks/': 'Benchmarks',
  '/changes/': 'Changelog',
  '/compare/': 'Compare providers',
  '/discover/': 'Discovery',
  '/discover/weeks/': 'Saved weeks',
  '/docs/': 'Docs',
  '/docs/agents/': 'Agent reference',
  '/find/': 'Find solutions',
  '/free-tier/': 'Free tiers',
  '/jobs/': 'Task guides',
  '/mcp/': 'MCP server',
  '/newsletter/': 'The weekly brief',
  '/pricing/': 'Pricing',
  '/sponsor/': 'Sponsor',
  '/sponsor/thanks/': 'Inquiry received',
  '/submit/': 'Suggest a tool',
  '/submit/thanks/': 'Submission received',
  '/subscribe/': 'Subscribe',
};

const guideCategories = {
  'agent-email-inboxes': 'inbox',
  'browser-agent-blocks': 'browser',
  'sandbox-router': 'sandboxes',
  'sandbox-secrets': 'sandboxes',
  'shared-agent-memory': 'memory',
};

export function breadcrumbTrail(pathname, title, categories, providers) {
  const path = pathname.replace(/\/?$/, '/').replace(/^\/404\.html\/$/, '/404/');
  if (path === '/') return [];

  const [, section, slug, detail] = path.split('/');
  const trail = [{ label: 'Home', href: '/' }];
  let label = labels[path] ?? title.replace(/ \| Agent Infra Index$/, '');

  function addCategory(id) {
    const category = categories[id];
    if (category) trail.push({ label: category.short, href: `/c/${id}/` });
  }

  if (section === 'p' || section === 'c') {
    trail.push({ label: 'Directory', href: '/#directory' });
    if (section === 'c') {
      label = categories[slug]?.title ?? label;
    } else {
      const provider = providers.find(entry => entry.id === slug);
      if (provider) {
        addCategory(provider.category);
        if (detail) {
          trail.push({ label: provider.name, href: `/p/${slug}/` });
          label = { pricing: 'Pricing', alternatives: 'Alternatives', results: 'Results' }[detail] ?? label;
        } else {
          label = provider.name;
        }
      }
    }
  } else if (section === 'guides' && guideCategories[slug]) {
    addCategory(guideCategories[slug]);
  } else if (section === 'sandboxes' && slug) {
    addCategory('sandboxes');
  } else if (section === 'guides' || section === 'mcp') {
    trail.push({ label: labels['/docs/'], href: '/docs/' });
  } else if (section === 'subscribe') {
    trail.push({ label: labels['/newsletter/'], href: '/newsletter/' });
  } else if (slug) {
    const parent = `/${section}/`;
    if (labels[parent]) trail.push({ label: labels[parent], href: parent });
    if (section === 'discover' && slug === 'weeks' && detail) {
      trail.push({ label: labels['/discover/weeks/'], href: '/discover/weeks/' });
      label = detail;
    } else if (section === 'benchmarks' && slug === 'weeks' && detail) {
      label = detail;
    }
  }

  trail.push({ label });
  return trail;
}
