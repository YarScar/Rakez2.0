import { timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db/client";
import { completeAuth } from "@/lib/integrations/google";

export const dynamic = "force-dynamic";

function same(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const back = (msg: { ok?: string; e?: string }) => {
    const u = new URL("/settings", url.origin);
    if (msg.ok) u.searchParams.set("ok", msg.ok);
    if (msg.e) u.searchParams.set("e", msg.e);
    return NextResponse.redirect(u);
  };
  const jar = await cookies();
  const expected = jar.get("nook_oauth_state")?.value ?? "";
  jar.delete("nook_oauth_state");
  const state = url.searchParams.get("state") ?? "";
  const code = url.searchParams.get("code");
  if (url.searchParams.get("error")) return back({ e: "Google sign-in was cancelled." });
  if (!expected || !same(state, expected) || !code) return back({ e: "That sign-in link was not valid. Please try again." });
  try {
    await completeAuth(await getDb(), code);
    return back({ ok: "Google connected ✨" });
  } catch (err) {
    console.error(err);
    return back({ e: err instanceof Error && err.message.length < 200 ? err.message : "Could not connect Google." });
  }
}
