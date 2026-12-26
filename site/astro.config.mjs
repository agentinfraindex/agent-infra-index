import { createRequire, findPackageJSON } from "node:module";
import { defineConfig } from "astro/config";
import { sharpCjs } from "./src/lib/image-input-guard.mjs";

// Astro imports Sharp lazily. Both importers must resolve the same package
// for ESM, and the same guarded instance for CommonJS.
const service = createRequire(import.meta.url).resolve("astro/assets/services/sharp");
const siteSharp = findPackageJSON("sharp", import.meta.url);
if (!siteSharp || findPackageJSON("sharp", service) !== siteSharp ||
    createRequire(service)("sharp") !== sharpCjs) {
  throw new Error("Astro and the site must share the guarded Sharp installation.");
}

export default defineConfig({
  site: "https://agentinfraindex.com",
  // Preserve inline whitespace for the Markdown export instead of JSX trimming.
  compressHTML: false,
  devToolbar: { enabled: false },
});
