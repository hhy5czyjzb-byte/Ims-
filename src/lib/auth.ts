import type { NextAuthOptions } from "next-auth";
import { getServerSession } from "next-auth";
import AzureADProvider from "next-auth/providers/azure-ad";
import CredentialsProvider from "next-auth/providers/credentials";
import type { JWT } from "next-auth/jwt";
import type { Role } from "@prisma/client";
import { redirect } from "next/navigation";
import { cache } from "react";
import { prisma } from "@/lib/db";
import { adminLogin, authMode, azureConfigured, env, localMode, MIN_PASSWORD_LENGTH, passwordConfigured } from "@/lib/env";
import { checkAdminCredentials, isLockedOut, LOCK_MINUTES } from "@/lib/password-login";
import { getLocalSessionUser } from "@/lib/local-user";
import { checkMemberGroups } from "@/lib/graph";
import { logAudit } from "@/lib/audit";
import { can, hiddenModulesFor, roleFromGroups, type Permission } from "@/lib/rbac";
import { moduleForPath, pathVisible } from "@/lib/rbac-config";
import { applyRbacSettings } from "@/lib/rbac-data";
import { ROLE_LABEL } from "@/lib/labels";
import { UserError } from "@/lib/action-result";
import { verifyPassword } from "@/lib/passwords";
import { PREVIEW_BLOCKED_MESSAGE, previewRole, ROLE_PREVIEW_COOKIE } from "@/lib/role-preview";

/**
 * Gedelegeerde Graph-rechten:
 * - User.Read: profiel
 * - GroupMember.Read.All: groepslidmaatschap controleren (rol)
 * - Sites.Read.All: SharePoint-documentbibliotheek lezen (met de rechten van de gebruiker)
 */
const GRAPH_SCOPES = "openid profile email offline_access User.Read GroupMember.Read.All Sites.Read.All";

type EntraProfile = { oid?: string; tid?: string; email?: string; preferred_username?: string; name?: string; groups?: string[] };

async function refreshAccessToken(token: JWT): Promise<JWT> {
  try {
    const res = await fetch(`https://login.microsoftonline.com/${env.azure.tenantId}/oauth2/v2.0/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: env.azure.clientId,
        client_secret: env.azure.clientSecret,
        grant_type: "refresh_token",
        refresh_token: token.refreshToken ?? "",
        scope: GRAPH_SCOPES,
      }),
    });
    const data = await res.json();
    if (!res.ok) throw data;
    return {
      ...token,
      accessToken: data.access_token,
      accessTokenExpires: Date.now() + data.expires_in * 1000,
      refreshToken: data.refresh_token ?? token.refreshToken,
      error: undefined,
    };
  } catch (err) {
    console.error("[auth] token vernieuwen mislukt", err);
    return { ...token, error: "RefreshTokenError" };
  }
}

/** Rol uit Entra ID-groepen: groepsclaim in het token, anders via Graph. */
async function resolveEntraRole(profile: EntraProfile | undefined, accessToken: string | undefined): Promise<Role | null> {
  const groupIds = [env.groups.qhse, env.groups.directie, env.groups.middenkader, env.groups.auditor].filter(Boolean) as string[];
  let groups = profile?.groups;
  if (!groups && accessToken) {
    // Groepsclaim ontbreekt (bijv. 'group overage'): vraag lidmaatschap op via Graph.
    groups = await checkMemberGroups(accessToken, groupIds).catch(() => []);
  }
  return roleFromGroups(groups, env.groups);
}

const providers: NextAuthOptions["providers"] = [];

if (azureConfigured) {
  providers.push(
    AzureADProvider({
      clientId: env.azure.clientId,
      clientSecret: env.azure.clientSecret,
      // Single-tenant: alleen accounts uit de Rouwmaat-tenant.
      tenantId: env.azure.tenantId,
      authorization: { params: { scope: GRAPH_SCOPES } },
    }),
  );
}

if (authMode === "password") {
  providers.push(
    CredentialsProvider({
      id: "credentials",
      name: "E-mail en wachtwoord",
      credentials: { email: { label: "E-mail", type: "email" }, password: { label: "Wachtwoord", type: "password" } },
      async authorize(credentials) {
        const email = String(credentials?.email ?? "")
          .trim()
          .toLowerCase()
          .slice(0, 200);
        // Slot na te veel mislukte pogingen (bijgehouden in het logboek, werkt ook met meerdere serverinstanties).
        const failures = await prisma.auditLog.count({
          where: { entityType: "LoginAttempt", userEmail: email, createdAt: { gte: new Date(Date.now() - LOCK_MINUTES * 60_000) } },
        });
        if (isLockedOut(failures)) return null;
        const password = String(credentials?.password ?? "");
        // 1. De beheerder uit de instellingen (ADMIN_EMAIL/ADMIN_PASSWORD).
        if (passwordConfigured && checkAdminCredentials({ email, password }, adminLogin, MIN_PASSWORD_LENGTH))
          return { id: email, email, name: adminLogin.name };
        // 2. Een gebruiker uit Stamgegevens met een eigen wachtwoord (uitnodiging, of vast wachtwoord zoals de auditor).
        const dbUser = email
          ? await prisma.user.findFirst({ where: { email: { equals: email, mode: "insensitive" }, active: true, passwordHash: { not: null } } })
          : null;
        // Ook zonder gebruiker rekenen, zodat de tijd niet verraadt of het e-mailadres bestaat.
        const ok = await verifyPassword(password, dbUser?.passwordHash);
        if (dbUser && ok) return { id: dbUser.id, email: dbUser.email, name: dbUser.name };
        await logAudit({ user: { email }, action: "LOGIN", entityType: "LoginAttempt", summary: "Inloggen mislukt (onjuist e-mailadres of wachtwoord)" });
        return null;
      },
    }),
  );
}

export const authOptions: NextAuthOptions = {
  providers,
  session: { strategy: "jwt", maxAge: 8 * 60 * 60 }, // werkdag
  pages: { signIn: "/login", error: "/login" },
  callbacks: {
    async signIn({ account, profile }) {
      if (account?.provider !== "azure-ad") return true;
      const p = profile as EntraProfile | undefined;
      // Alleen Rouwmaat-accounts.
      if (!p?.tid || p.tid !== env.azure.tenantId) return "/login?error=tenant";
      // Alleen leden van een IMS-groep in Entra ID.
      const role = await resolveEntraRole(p, account.access_token);
      if (!role) return "/login?error=norole";
      return true;
    },

    async jwt({ token, account, profile, user }) {
      // Eerste login
      if (account && user) {
        let role: Role | null = null;
        let dbUserId: string;

        if (account.provider === "azure-ad") {
          const p = (profile ?? {}) as EntraProfile;
          role = await resolveEntraRole(p, account.access_token);
          if (!role) throw new Error("NoRole"); // wordt al in signIn afgevangen

          const email = (p.email ?? p.preferred_username ?? user.email ?? "").toLowerCase();
          const oid = p.oid ?? user.id;
          // Iemand die QHSE al bij Stamgegevens heeft toegevoegd (zonder Microsoft-id): bij de eerste login op e-mail koppelen,
          // zodat acties, eigenaarschap en functie behouden blijven (anders botst het unieke e-mailadres).
          if (email && !(await prisma.user.findUnique({ where: { entraObjectId: oid }, select: { id: true } }))) {
            const manual = await prisma.user.findFirst({ where: { email: { equals: email, mode: "insensitive" }, entraObjectId: null }, select: { id: true } });
            if (manual) await prisma.user.update({ where: { id: manual.id }, data: { entraObjectId: oid } });
          }
          const dbUser = await prisma.user.upsert({
            where: { entraObjectId: oid },
            update: { name: p.name ?? user.name ?? email, email, role, lastLoginAt: new Date(), active: true },
            create: { entraObjectId: oid, name: p.name ?? user.name ?? email, email, role, lastLoginAt: new Date() },
          });
          dbUserId = dbUser.id;
          token.accessToken = account.access_token;
          token.refreshToken = account.refresh_token;
          token.accessTokenExpires = account.expires_at ? account.expires_at * 1000 : Date.now() + 3600_000;
        } else if (account.provider === "credentials" && authMode === "password" && user.id === (user.email ?? "").toLowerCase()) {
          // Beheerder uit de instellingen (wachtwoordmodus): rol QHSE.
          role = "QHSE";
          const email = (user.email ?? "").toLowerCase();
          const dbUser = await prisma.user.upsert({
            where: { email },
            update: { name: user.name ?? email, role, lastLoginAt: new Date(), active: true },
            create: { name: user.name ?? email, email, role, lastLoginAt: new Date() },
          });
          dbUserId = dbUser.id;
          token.pwv = -1;
        } else if (account.provider === "credentials" && authMode === "password") {
          // Gebruiker met een eigen wachtwoord: rol uit Stamgegevens.
          const dbUser = await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
          role = dbUser.role;
          dbUserId = dbUser.id;
          token.pwv = dbUser.passwordSetAt?.getTime() ?? 0;
        } else {
          throw new Error("Onbekende inlogmethode");
        }

        token.userId = dbUserId;
        token.role = role;
        // Een nieuw ingelogde gebruiker begint nooit in een voorbeeld van een andere rol.
        try {
          const { cookies } = await import("next/headers");
          (await cookies()).delete(ROLE_PREVIEW_COOKIE);
        } catch {
          // Buiten een verzoek (kan niet voorkomen bij inloggen): niets te doen.
        }
        await logAudit({
          user: { id: dbUserId, email: token.email },
          action: "LOGIN",
          entityType: "User",
          entityId: dbUserId,
          summary: `Ingelogd via ${account.provider}`,
        });
        return token;
      }

      // Graph-token vernieuwen indien verlopen
      if (token.refreshToken && token.accessTokenExpires && Date.now() > token.accessTokenExpires - 60_000) {
        return refreshAccessToken(token);
      }
      return token;
    },

    async session({ session, token }) {
      session.user = {
        id: token.userId ?? "",
        name: token.name ?? "",
        email: token.email ?? "",
        role: token.role ?? "MIDDENKADER",
        pwv: token.pwv,
      };
      if (token.error) session.error = token.error;
      return session;
    },
  },
};

/**
 * `role` = de basisrol (vaste regels zoals alleen lezen); `customRoleId` = een eigen rol uit Stamgegevens → Rollen en
 * rechten, die voor de rechten voorgaat (zie `roleKeyOf`); `roleLabel` = de naam om te tonen.
 */
export type SessionUser = {
  id: string;
  name: string;
  email: string;
  role: Role;
  customRoleId: string | null;
  roleLabel: string;
  /** QHSE bekijkt het IMS als deze rol ("Bekijk als rol", alleen lezen); `role`/`customRoleId` zijn dan die van de rol. */
  previewing: boolean;
};
type BaseUser = Pick<SessionUser, "id" | "name" | "email" | "role">;

/** Eigen rol van een gebruiker (één keer per verzoek). */
const customRoleOf = cache((id: string) =>
  prisma.user.findUnique({ where: { id }, select: { customRole: { select: { id: true, name: true } } } }).then((u) => u?.customRole ?? null),
);

/** De rol waarmee QHSE meekijkt ("Bekijk als rol"), of null. */
async function rolePreviewFor(realRole: Role) {
  if (realRole !== "QHSE") return null;
  const { cookies } = await import("next/headers");
  const value = (await cookies()).get(ROLE_PREVIEW_COOKIE)?.value;
  if (!value) return null;
  const { roles } = await applyRbacSettings();
  return previewRole(realRole, value, roles);
}

async function withCustomRole(user: BaseUser): Promise<SessionUser> {
  const preview = await rolePreviewFor(user.role).catch(() => null);
  if (preview) return { ...user, role: preview.role, customRoleId: preview.customRoleId, roleLabel: preview.label, previewing: true };
  const custom = user.role === "QHSE" ? null : await customRoleOf(user.id).catch(() => null);
  return { ...user, customRoleId: custom?.id ?? null, roleLabel: custom?.name ?? ROLE_LABEL[user.role], previewing: false };
}

/**
 * Huidige gebruiker in een servercomponent/-actie; stuurt door naar login als niet ingelogd. Laat ook de rollen en
 * rechten uit Stamgegevens gelden en stuurt naar "Geen toegang" als de rol dit onderdeel niet mag zien.
 */
export async function requireUser(): Promise<SessionUser> {
  await applyRbacSettings();
  const user = await withCustomRole(await resolveUser());
  const { headers } = await import("next/headers");
  // "Bekijk als rol" is alleen lezen: elke server-actie (POST met Next-Action) krijgt een nette melding boven het formulier.
  if (user.previewing && (await headers()).has("next-action")) throw new UserError(PREVIEW_BLOCKED_MESSAGE);
  const hidden = hiddenModulesFor(user);
  if (hidden.length) {
    const path = (await headers()).get("x-ims-path");
    if (path && !pathVisible(hidden, path)) redirect(`/geen-toegang?onderdeel=${moduleForPath(path)?.key ?? ""}`);
  }
  return user;
}

async function resolveUser(): Promise<BaseUser> {
  // Lokale modus (fase 1): geen inlog; de middleware staat alleen verzoeken via localhost toe.
  if (localMode) return getLocalSessionUser();
  const session = await getServerSession(authOptions);
  if (!session?.user?.id || !session.user.role) redirect("/login");
  if (authMode === "password") {
    // Wachtwoordmodus: rol, naam en actief altijd uit Stamgegevens, zodat een wijziging direct geldt. Niet actief, of
    // wachtwoord gewijzigd/ingetrokken na het inloggen = opnieuw inloggen.
    const db = await currentDbUser(session.user.id);
    if (!db || !db.active) redirect("/login?error=inactive");
    if (session.user.pwv !== undefined && session.user.pwv !== -1 && session.user.pwv !== (db.passwordSetAt?.getTime() ?? 0)) redirect("/login?error=changed");
    return { id: db.id, name: db.name, email: db.email, role: session.user.pwv === -1 ? "QHSE" : db.role };
  }
  return { id: session.user.id, name: session.user.name, email: session.user.email, role: session.user.role };
}

/** Rol (met eigen rol) van de huidige gebruiker zonder door te sturen (null als niet ingelogd), bijv. voor knoppen in de paginakop. */
export async function currentRole(): Promise<{ role: Role; customRoleId: string | null } | null> {
  try {
    await applyRbacSettings();
    let base: { id: string; role: Role } | null;
    if (localMode) base = await getLocalSessionUser();
    else {
      const session = await getServerSession(authOptions);
      if (!session?.user?.id || !session.user.role) return null;
      if (authMode === "password" && session.user.pwv !== -1) base = (await currentDbUser(session.user.id)) ?? null;
      else base = { id: session.user.id, role: session.user.pwv === -1 ? "QHSE" : session.user.role };
    }
    if (!base) return null;
    const preview = await rolePreviewFor(base.role).catch(() => null);
    if (preview) return { role: preview.role, customRoleId: preview.customRoleId };
    const custom = base.role === "QHSE" ? null : await customRoleOf(base.id);
    return { role: base.role, customRoleId: custom?.id ?? null };
  } catch {
    return null;
  }
}

/** Eén keer per verzoek de gebruiker uit de database lezen. */
const currentDbUser = cache((id: string) =>
  prisma.user.findUnique({ where: { id }, select: { id: true, name: true, email: true, role: true, active: true, passwordSetAt: true } }),
);

/** Vereis een recht; anders een foutmelding (wordt door error.tsx getoond). */
export async function requirePermission(permission: Permission): Promise<SessionUser> {
  const user = await requireUser();
  if (!can(user, permission)) {
    throw new UserError("Je hebt geen rechten voor deze handeling.");
  }
  return user;
}

/**
 * Voor pagina's (niet voor server-acties): zonder recht naar een nette "geen toegang"-pagina
 * in plaats van een foutmelding (500).
 */
export async function requirePagePermission(permission: Permission): Promise<SessionUser> {
  const user = await requireUser();
  if (!can(user, permission)) redirect("/geen-toegang");
  return user;
}

/** Graph-token van de huidige gebruiker (server-side, verlaat de server nooit). */
export async function getGraphAccessToken(): Promise<string | null> {
  if (localMode) return null;
  const { cookies, headers } = await import("next/headers");
  const { getToken } = await import("next-auth/jwt");
  const cookieStore = await cookies();
  const headerStore = await headers();
  const token = await getToken({
    req: { cookies: Object.fromEntries(cookieStore.getAll().map((c) => [c.name, c.value])), headers: Object.fromEntries(headerStore.entries()) } as never,
    secret: process.env.NEXTAUTH_SECRET,
  });
  if (!token?.accessToken || token.error) return null;
  if (token.accessTokenExpires && Date.now() > token.accessTokenExpires) return null;
  return token.accessToken;
}
