import type { NextConfig } from "next";
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";

// Versie van de app (package.json) + welke update er draait (commit en tijdstip van de build), onderin het menu.
const appVersion = (JSON.parse(readFileSync("./package.json", "utf8")) as { version: string }).version;
const buildCommit = (() => {
  if (process.env.VERCEL_GIT_COMMIT_SHA) return process.env.VERCEL_GIT_COMMIT_SHA.slice(0, 7);
  try {
    return execSync("git rev-parse --short HEAD", { stdio: ["ignore", "pipe", "ignore"] })
      .toString()
      .trim();
  } catch {
    return "";
  }
})();
const buildDate = new Intl.DateTimeFormat("nl-NL", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Amsterdam" }).format(new Date());

// Security headers (OWASP). CSP staat bewust strikt; pas aan als er externe bronnen bijkomen.
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  env: { NEXT_PUBLIC_APP_VERSION: appVersion, NEXT_PUBLIC_BUILD_COMMIT: buildCommit, NEXT_PUBLIC_BUILD_DATE: buildDate },
  output: "standalone",
  // Import van registers (Excel → gekoppelde regels) kan groter zijn dan de standaard 1 MB. Op Vercel geldt
  // daarnaast max. 4,5 MB per verzoek; Word-documenten worden daarom in de browser omgezet en in delen verstuurd.
  experimental: { serverActions: { bodySizeLimit: "5mb" } },
  // pptxgenjs (PowerPoint maken in de browser) importeert node:fs/node:https alleen in Node; in de browser negeren.
  webpack(config, { isServer, webpack }) {
    if (!isServer) {
      config.plugins.push(
        new webpack.NormalModuleReplacementPlugin(/^node:(fs|https)$/, (r: { request: string }) => (r.request = r.request.replace(/^node:/, ""))),
      );
      config.resolve.fallback = { ...config.resolve.fallback, fs: false, https: false };
    }
    return config;
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
