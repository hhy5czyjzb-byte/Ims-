import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { withAuth, type NextRequestWithAuth } from "next-auth/middleware";
import { isLocalHost, localMode } from "@/lib/env";

/** Verder naar de pagina, met het pad als kop x-ims-path (voor de eigen paginateksten in de paginakop). */
function nextWithPath(req: NextRequest) {
  const headers = new Headers(req.headers);
  headers.set("x-ims-path", req.nextUrl.pathname);
  return NextResponse.next({ request: { headers } });
}

/**
 * Pagina's zonder login: inloggen en een (nieuw) wachtwoord instellen via een eenmalige link, en de wekelijkse
 * herinneringsmail (Vercel Cron; die route controleert zelf het geheim CRON_SECRET).
 */
const PUBLIC_PATHS = new Set(["/login", "/wachtwoord-instellen", "/wachtwoord-vergeten", "/api/herinneringen"]);

const authMiddleware = withAuth(
  function readOnlyGuard(req) {
    // Auditor = alleen lezen: elke server-actie (opslaan, wijzigen, verwijderen) wordt geweigerd, ook als een knop
    // per ongeluk zichtbaar is. Server-acties zijn POST-verzoeken met de kop Next-Action.
    if (req.nextauth.token?.role === "AUDITOR" && req.method === "POST" && req.headers.has("next-action")) {
      return new NextResponse("Als auditor kun je alleen bekijken, niets wijzigen.", { status: 403, headers: { "content-type": "text/plain; charset=utf-8" } });
    }
    return nextWithPath(req);
  },
  { pages: { signIn: "/login" } },
);

/**
 * - Lokale modus (fase 1): geen inlog, maar alleen bereikbaar via localhost.
 * - Microsoft 365-modus: alles achter login, behalve de loginpagina.
 */
export default function middleware(req: NextRequest, event: NextFetchEvent) {
  if (localMode) {
    if (!isLocalHost(req.headers.get("host"))) {
      return new NextResponse(
        "De lokale modus (zonder inloggen) is alleen bereikbaar via localhost. Online: zet AUTH_MODE op 'password' (tijdelijke login met ADMIN_EMAIL en ADMIN_PASSWORD) of 'entra' (Microsoft 365) en publiceer opnieuw.",
        {
          status: 403,
          headers: { "content-type": "text/plain; charset=utf-8" },
        },
      );
    }
    if (req.nextUrl.pathname === "/login") return NextResponse.redirect(new URL("/", req.url));
    return nextWithPath(req);
  }
  if (PUBLIC_PATHS.has(req.nextUrl.pathname)) return NextResponse.next();
  return authMiddleware(req as NextRequestWithAuth, event);
}

export const config = {
  matcher: ["/((?!api/auth|_next/static|_next/image|brand|favicon.ico).*)"],
  // Node.js-runtime: leest de instellingen (.env) tijdens het draaien, niet bij het bouwen.
  runtime: "nodejs",
};
