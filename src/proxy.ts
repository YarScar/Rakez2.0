import { NextResponse, type NextRequest } from "next/server";
import { verifySession } from "@/lib/crypto";

/**
 * Optional single-user password gate. Off unless NOOK_PASSWORD_HASH is set, so local use stays friction-free.
 * When on, every page and API route needs a valid signed session cookie, except the login page itself.
 */
export function proxy(req: NextRequest) {
  if (!process.env.NOOK_PASSWORD_HASH) return NextResponse.next();
  const secret = process.env.NOOK_SECRET ?? "";
  const { pathname } = req.nextUrl;
  if (pathname === "/login") return NextResponse.next();

  const token = req.cookies.get("nook_session")?.value;
  const payload = token && secret.length >= 16 ? verifySession(token, secret) : null;
  const exp = payload?.startsWith("owner.") ? Number(payload.slice(6)) : 0;
  if (exp > Math.floor(Date.now() / 1000)) return NextResponse.next();

  if (pathname.startsWith("/api/")) return new NextResponse("Unauthorized", { status: 401 });
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = "";
  return NextResponse.redirect(url);
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
