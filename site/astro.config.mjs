import { createRequire } from "node:module";
import { defineConfig } from "astro/config";
import sharp from "./src/lib/image-input-guard.mjs";

// Astro loads Sharp lazily. Stop if its service can load an unguarded copy.
const service = createRequire(import.meta.url).resolve("astro/assets/services/sharp");
if (createRequire(service)("sharp") !== sharp) {
  throw new Error("Astro and the site must share the guarded Sharp instance.");
}

export default defineConfig({
  site: "https://agentinfraindex.com",
  devToolbar: { enabled: false },
});
