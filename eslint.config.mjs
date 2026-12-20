import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // Car photos can be base64 data URLs produced by the admin uploader,
      // which next/image cannot optimize, so plain <img> is intentional here.
      "@next/next/no-img-element": "off",
      // The garage list lives in localStorage. Reading it after mount
      // (and syncing embla-carousel's instance state) intentionally uses an
      // effect because the server has no access to those APIs.
      "react-hooks/set-state-in-effect": "off",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    ".next-test/**",
    // Alternate build output dirs used while verifying production builds.
    ".next-*/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Playwright generated artifacts (HTML report and failure traces).
    "playwright-report/**",
    "test-results/**",
    // Reference copy of the old static site; not part of the Next.js build.
    "legacy-static/**",
  ]),
]);

export default eslintConfig;
