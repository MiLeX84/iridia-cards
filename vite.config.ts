import { readFileSync } from "node:fs";
import { defineConfig, type Plugin } from "vite";

const isProd = !!process.env.CI || process.env.BUILD_MODE === "production";

const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf-8")) as {
  version: string;
};

// The licence asks that this notice travels with the file. At the end, so the source map stays right.
const NOTICE = `
/*! Iridia ${pkg.version} | MIT | (c) 2026 Robin Ridler (ECharts Raw Card), (c) 2026 MiLeX84 and Iridia contributors
 *  Includes Apache ECharts (Apache-2.0), ZRender, Lit (BSD-3-Clause), tslib (0BSD) and three.js (MIT).
 *  https://github.com/MiLeX84/iridia-cards/blob/main/THIRD_PARTY_NOTICES.md */
`;

const notice: Plugin = {
  name: "notice",
  generateBundle(_, bundle) {
    for (const f of Object.values(bundle)) if (f.type === "chunk") f.code += NOTICE;
  },
};

/** `vite build --mode house` builds the 3D part, which iridia-house loads when it is needed. */
export default defineConfig(({ mode }) => ({
  plugins: [notice],
  define: {
    "process.env.NODE_ENV": JSON.stringify("production"),
    "process.env": {},
    // single source of truth for the console banner version
    __CARD_VERSION__: JSON.stringify(pkg.version),
  },
  // ─────────────────────────────────────────────
  // Dev server
  // ─────────────────────────────────────────────
  server: {
    host: true,
    port: 5173,
    cors: true,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET,OPTIONS",
      "Access-Control-Allow-Headers": "*",
    },
  },

  // ─────────────────────────────────────────────
  // Build for Home Assistant
  // ─────────────────────────────────────────────
  build: {
    // HA + modern browsers are fine with this
    target: "es2022",

    // Source maps always built. Release builds use "hidden": the .map is produced
    // (attached to the GitHub release) but the .js has no sourceMappingURL, so
    // browsers don't request a file HACS never installs (upstream issue #1).
    sourcemap: isProd ? "hidden" : true,

    // Minify in production (CI / BUILD_MODE=production), skip for local dev debugging
    minify: isProd ? "esbuild" : false,

    // HA prefers single-file JS
    cssCodeSplit: false,

    // Not Vite's library mode: that leaves the white space in, which doubles the file.
    rollupOptions: {
      input: mode === "house" ? "src/house/scene.ts" : "src/index.ts",
      preserveEntrySignatures: mode === "house" ? "strict" : false,
      output: {
        format: "es",
        entryFileNames: mode === "house" ? "iridia-house.js" : "iridia-cards.js",
        // Home Assistant loads one file, and one more on pages with the 3D house.
        inlineDynamicImports: true,
      },
    },

    outDir: "dist",
    emptyOutDir: mode !== "house",
  },

  // ─────────────────────────────────────────────
  // esbuild settings — keep function/class names in dev for readable stack traces
  // ─────────────────────────────────────────────
  esbuild: {
    keepNames: !isProd,
  },
}));
