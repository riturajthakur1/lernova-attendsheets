import type { NextConfig } from "next";

const development = process.env.NODE_ENV !== "production";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  compiler: { removeConsole: !development },
  async redirects() {
    return [
      ...[
        "/admin",
        "/dashboard",
        "/hod",
        "/student/dashboard",
        "/super-admin",
      ].flatMap((base) => [
        {
          source: `${base}/billing`,
          destination: `${base}/settings?tab=billing`,
          permanent: false,
        },
        {
          source: `${base}/profile`,
          destination: `${base}/settings?tab=account`,
          permanent: false,
        },
        {
          source: `${base}/account`,
          destination: `${base}/settings?tab=account`,
          permanent: false,
        },
      ]),
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          ...(!development
            ? [{ key: "Strict-Transport-Security", value: "max-age=31536000" }]
            : []),
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "no-referrer" },
          {
            key: "Permissions-Policy",
            value: "camera=(self), microphone=(), geolocation=()",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
