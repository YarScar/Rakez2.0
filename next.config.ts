import type { NextConfig } from "next";

const config: NextConfig = {
  // Lets a build run in its own folder (NOOK_DIST_DIR=.next-check) without disturbing a running dev server.
  distDir: process.env.NOOK_DIST_DIR || ".next",
  turbopack: { root: process.cwd() },
  serverExternalPackages: ["pg", "@electric-sql/pglite"],
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default config;
