import type { NextConfig } from "next";
import { execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { APP_VERSION_FILE, displayVersion, type VersionFile } from "./src/lib/app-version";

// Versie van de app + welke update er draait (commit en tijdstip van de build), onderin het menu en op de loginpagina.
// Het volgnummer (1.1, 1.2, …) schrijft scripts/app-version.ts tijdens de build; lokaal "1.0" uit package.json.
const pkg = JSON.parse(readFileSync("./package.json", "utf8")) as { version: string; imsReleased?: boolean };
const versionFile = (() => {
  try {
    return existsSync(APP_VERSION_FILE) ? (JSON.parse(readFileSync(APP_VERSION_FILE, "utf8")) as VersionFile) : null;
  } catch {
    return null;
  }
})();
const appVersion = displayVersion(versionFile, pkg.version);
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
  env: {
    NEXT_PUBLIC_APP_VERSION: appVersion,
    NEXT_PUBLIC_APP_RELEASED: pkg.imsReleased ? "true" : "false",
    NEXT_PUBLIC_BUILD_COMMIT: buildCommit,
    NEXT_PUBLIC_BUILD_DATE: buildDate,
  },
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
