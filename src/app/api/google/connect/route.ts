import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { buildAuthUrl, googleConfigured } from "@/lib/integrations/google";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const origin = new URL(req.url).origin;
  if (!googleConfigured()) return NextResponse.redirect(new URL("/settings?e=Google%20is%20not%20configured%20yet", origin));
  const state = randomBytes(24).toString("base64url");
  (await cookies()).set("nook_oauth_state", state, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/api/google", maxAge: 600 });
  return NextResponse.redirect(buildAuthUrl(state));
}
