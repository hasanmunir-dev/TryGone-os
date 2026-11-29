import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // Keep visited pages in the browser's router cache for five minutes, so
    // going back to one is instant. Anything that writes calls router.refresh()
    // (or expires a cache tag), which clears it; open project and message pages
    // are updated live; the Refresh button in the header fetches on demand.
    staleTimes: { dynamic: 300 },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
