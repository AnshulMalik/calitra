import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

// Tailwind runs through PostCSS (postcss.config.mjs). The scaffolded turbopack
// "*.css" loader rule broke CSS hot reload and CSS modules, so it was removed.
const nextConfig: NextConfig = {};

export default withNextIntl(nextConfig);
