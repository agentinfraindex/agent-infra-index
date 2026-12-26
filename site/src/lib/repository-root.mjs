import { findPackageJSON } from 'node:module';
import { pathToFileURL } from 'node:url';

// Source modules and prerender chunks share the site package, at different depths.
const sitePackage = findPackageJSON('./', import.meta.url);
if (!sitePackage) throw new Error('Cannot locate the site package.');
export const repositoryRoot = new URL('../', pathToFileURL(sitePackage));
