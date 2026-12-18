// Runs after the Markdown export and the HTML checks, so only the deployed
// HTML pages carry utm_source=agentinfraindex on outbound third-party links.
import fs from 'node:fs';
import path from 'node:path';
import { addOutboundUtmToHtml } from '../site/src/lib/outbound-utm.mjs';

const dist = path.resolve(process.argv[2] ?? 'site/dist');
let files = 0, changed = 0, touched = 0;
const walk = dir => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (entry.isFile() && entry.name.endsWith('.html')) {
      files++;
      const before = fs.readFileSync(full, 'utf8');
      const result = addOutboundUtmToHtml(before);
      if (result.html !== before) { fs.writeFileSync(full, result.html); touched++; }
      changed += result.changed;
    }
  }
};
walk(dist);
console.log(`Outbound utm_source: ${changed} links updated in ${touched} of ${files} HTML files.`);
