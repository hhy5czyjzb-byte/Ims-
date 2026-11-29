import type { Role } from "@prisma/client";
import "next-auth";
import "next-auth/jwt";

declare module "next-auth" {
  interface Session {
    user: { id: string; name: string; email: string; role: Role; pwv?: number };
    error?: "RefreshTokenError";
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    userId?: string;
    role?: Role;
    /** Wachtwoordversie (passwordSetAt in ms) bij het inloggen; wijkt die af, dan is het wachtwoord gewijzigd of ingetrokken. -1 = beheerder uit de instellingen. */
    pwv?: number;
    accessToken?: string;
    refreshToken?: string;
    accessTokenExpires?: number;
    error?: "RefreshTokenError";
  }
}
