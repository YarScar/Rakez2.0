import { describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret, hashPassword, signSession, verifyPassword, verifySession } from "@/lib/crypto";
import { blocksToIcs, escapeText, fold } from "@/lib/domain/ics";
import { GoogleSheets } from "@/lib/integrations/sheets";
import { buildAuthUrl, completeAuth, googleConfigured, isConnected, tokenProvider } from "@/lib/integrations/google";
import { testDb } from "./helpers";

const SECRET = "0123456789abcdef0123456789abcdef";

describe("secrets at rest", () => {
  it("round-trips and uses a fresh IV each time", () => {
    const a = encryptSecret("refresh-token", SECRET);
    const b = encryptSecret("refresh-token", SECRET);
    expect(a).not.toBe(b);
    expect(decryptSecret(a, SECRET)).toBe("refresh-token");
    expect(a).not.toContain("refresh-token");
  });
  it("fails closed on the wrong key or tampering", () => {
    const t = encryptSecret("x", SECRET);
    expect(() => decryptSecret(t, "another-secret-another-secret")).toThrow();
    expect(() => decryptSecret(t.slice(0, -2) + "AA", SECRET)).toThrow();
    expect(() => decryptSecret("garbage", SECRET)).toThrow();
  });
  it("refuses weak secrets", () => {
    expect(() => encryptSecret("x", "short")).toThrow();
  });
});

describe("password gate", () => {
  it("verifies passwords with scrypt", () => {
    const h = hashPassword("correct horse");
    expect(verifyPassword("correct horse", h)).toBe(true);
    expect(verifyPassword("wrong", h)).toBe(false);
    expect(verifyPassword("x", "not-a-hash")).toBe(false);
  });
  it("signs and verifies session cookies", () => {
    const t = signSession("owner.1700000000", SECRET);
    expect(verifySession(t, SECRET)).toBe("owner.1700000000");
    expect(verifySession(t, "different-secret-different")).toBeNull();
    expect(verifySession("owner.1700000000.AAAA", SECRET)).toBeNull();
    expect(verifySession("nodots", SECRET)).toBeNull();
  });
});

describe("ics export", () => {
  it("escapes and folds per RFC 5545", () => {
    expect(escapeText("a,b;c\\d\ne")).toBe("a\\,b\\;c\\\\d\\ne");
    const folded = fold("X".repeat(200));
    for (const line of folded.split("\r\n")) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
  });
  it("emits a weekly Mon/Fri event with a 30-minute alarm", () => {
    const ics = blocksToIcs([{ id: 1, title: "Job applications", weekdays: [1, 5], startTime: "10:00", durationMin: 120 }], { timeZone: "America/New_York", from: "2026-12-03" });
    expect(ics).toContain("BEGIN:VCALENDAR");
    expect(ics).toContain("DTSTART;TZID=America/New_York:20261204T100000");
    expect(ics).toContain("DTEND;TZID=America/New_York:20261204T120000");
    expect(ics).toContain("RRULE:FREQ=WEEKLY;BYDAY=MO,FR");
    expect(ics).toContain("TRIGGER:-PT30M");
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
  });
});

describe("google sheets client", () => {
  const ID = "1IME_dMlV4uSTOk_U622ApQl6eFfPNMYneE_9zGpDNQE";

  it("rejects malformed spreadsheet ids (no URL injection)", () => {
    expect(() => new GoogleSheets("../../evil", async () => "t")).toThrow();
  });

  it("writes only the given cells with batchUpdate and never uses append", async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    const fake = (async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      return new Response("{}", { status: 200 });
    }) as unknown as typeof fetch;
    await new GoogleSheets(ID, async () => "tok", fake).writeRanges([{ range: "'Tab'!A5:E5", values: ["1", "2", "3", "4", "5"] }]);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toContain("/values:batchUpdate");
    expect(calls[0]!.url).not.toContain(":append");
    const body = JSON.parse(String(calls[0]!.init!.body)) as { valueInputOption: string; data: { range: string }[] };
    expect(body.valueInputOption).toBe("USER_ENTERED");
    expect(body.data[0]!.range).toBe("'Tab'!A5:E5");
    expect((calls[0]!.init!.headers as Record<string, string>).Authorization).toBe("Bearer tok");
  });

  it("surfaces API failures without leaking tokens", async () => {
    const fake = (async () => new Response("denied", { status: 403 })) as unknown as typeof fetch;
    await expect(new GoogleSheets(ID, async () => "secret-token", fake).readValues("Tab")).rejects.toThrow(/403/);
    await expect(new GoogleSheets(ID, async () => "secret-token", fake).readValues("Tab")).rejects.not.toThrow(/secret-token/);
  });

  it("reads A:F with formatted values", async () => {
    let url = "";
    const fake = (async (u: string) => {
      url = u;
      return new Response(JSON.stringify({ values: [["Date"]] }), { status: 200 });
    }) as unknown as typeof fetch;
    expect(await new GoogleSheets(ID, async () => "t", fake).readValues("My Tab")).toEqual([["Date"]]);
    expect(decodeURIComponent(url)).toContain("'My Tab'!A:F");
    expect(url).toContain("FORMATTED_VALUE");
  });
});

describe("google oauth", () => {
  const env = { GOOGLE_CLIENT_ID: "cid", GOOGLE_CLIENT_SECRET: "csecret", NOOK_SECRET: SECRET, GOOGLE_REDIRECT_URI: "http://localhost:3000/api/google/callback" } as unknown as NodeJS.ProcessEnv;

  it("is off until configured", () => {
    expect(googleConfigured({} as NodeJS.ProcessEnv)).toBe(false);
    expect(googleConfigured(env)).toBe(true);
    expect(() => buildAuthUrl("s", {} as NodeJS.ProcessEnv)).toThrow();
  });

  it("asks for offline access with only the scopes it needs", () => {
    const u = new URL(buildAuthUrl("state-123", env));
    expect(u.searchParams.get("access_type")).toBe("offline");
    expect(u.searchParams.get("state")).toBe("state-123");
    expect(u.searchParams.get("scope")).toBe("https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/calendar.events");
  });

  it("stores the refresh token encrypted and refreshes access tokens from it", async () => {
    const db = await testDb();
    const fake = (async (_url: string, init?: RequestInit) => {
      const body = String(init?.body);
      if (body.includes("authorization_code")) return new Response(JSON.stringify({ access_token: "a1", expires_in: 3600, refresh_token: "r1" }), { status: 200 });
      expect(body).toContain("refresh_token=r1");
      return new Response(JSON.stringify({ access_token: "a2", expires_in: 3600 }), { status: 200 });
    }) as unknown as typeof fetch;
    await completeAuth(db, "code", env, fake);
    expect(await isConnected(db)).toBe(true);
    const stored = (await db.prepare("SELECT refresh_token_enc FROM google_tokens").get()) as { refresh_token_enc: string };
    expect(stored.refresh_token_enc).not.toBe("r1"); // a 2-character token can appear by chance inside random ciphertext, so compare whole values
    expect(stored.refresh_token_enc).toMatch(/^v1\./);
    expect(await tokenProvider(db, env, fake)()).toBe("a2");
  });

  it("explains when Google withholds a refresh token", async () => {
    const db = await testDb();
    const fake = (async () => new Response(JSON.stringify({ access_token: "a", expires_in: 1 }), { status: 200 })) as unknown as typeof fetch;
    await expect(completeAuth(db, "code", env, fake)).rejects.toThrow(/refresh token/);
  });
});
