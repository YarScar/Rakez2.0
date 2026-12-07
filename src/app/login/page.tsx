import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { Mascot } from "@/components/Mascot";
import { SubmitButton } from "@/components/client";
import { Card, Toast } from "@/components/ui";
import { signSession, verifyPassword } from "@/lib/crypto";
import { one, type Search } from "@/lib/web";

export const dynamic = "force-dynamic";
export const metadata = { title: "Welcome back" };

const attempts = new Map<string, { n: number; first: number }>();

async function loginAction(fd: FormData) {
  "use server";
  const hash = process.env.NOOK_PASSWORD_HASH;
  const secret = process.env.NOOK_SECRET ?? "";
  if (!hash || secret.length < 16) redirect("/");

  // Tiny in-memory throttle: 5 tries per 5 minutes. Single-user app, single process.
  const now = Date.now();
  const rec = attempts.get("owner");
  if (rec && now - rec.first < 300_000 && rec.n >= 5) redirect("/login?e=Too%20many%20tries.%20Take%20a%20breath%20and%20try%20again%20in%20a%20few%20minutes.");
  if (!rec || now - rec.first >= 300_000) attempts.set("owner", { n: 0, first: now });

  const pw = typeof fd.get("password") === "string" ? (fd.get("password") as string) : "";
  if (!verifyPassword(pw, hash)) {
    attempts.get("owner")!.n += 1;
    redirect("/login?e=That%20password%20did%20not%20match");
  }
  attempts.delete("owner");
  const exp = Math.floor(now / 1000) + 60 * 60 * 24 * 30;
  (await cookies()).set("nook_session", signSession(`owner.${exp}`, secret), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  redirect("/");
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  return (
    <div style={{ maxWidth: 420, margin: "10vh auto 0" }}>
      <div style={{ textAlign: "center", marginBottom: 20 }}>
        <Mascot mood="happy" className="mascot" />
        <h1>Welcome back</h1>
      </div>
      <Toast error={one(sp.e)} />
      <Card tone="pink">
        <form action={loginAction} className="form">
          <label className="field"><span>Password</span><input type="password" name="password" autoComplete="current-password" required autoFocus /></label>
          <SubmitButton className="btn pink" pendingText="Checking…">Open my nook</SubmitButton>
        </form>
      </Card>
    </div>
  );
}
