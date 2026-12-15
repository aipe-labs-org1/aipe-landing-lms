import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Don't write AGENTS.md on first `next dev`; doing so restarts the dev server mid-run.
  agentRules: false,
  // Pin the project root (a stray package-lock.json higher up confuses detection).
  turbopack: { root: import.meta.dirname },
  // Lessons and the landing page are read from disk at request/build time.
  outputFileTracingIncludes: {
    "/": ["./landing/**/*"],
    "/learn/**": ["./content/**/*", "./toolkit/**/*"],
    "/admin/**": ["./content/**/*"],
  },
  // One canonical host: www.aipelabs.com → aipelabs.com (same path and query). Login cookies and
  // emailed links use APP_URL (the apex), so a session started on www wouldn't carry over.
  async redirects() {
    return [{ source: "/:path*", has: [{ type: "host", value: "www.aipelabs.com" }], destination: "https://aipelabs.com/:path*", permanent: true }];
  },
};

export default nextConfig;
