import type { DB } from "@/lib/db/client";
import { nowIso } from "@/lib/db/client";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { endTime, firstOnOrAfter, toRRule, type RecurringBlock } from "@/lib/domain/recurring";
import { getSettings } from "@/lib/services/settings";
import { GoogleSheets, SandboxSheets, type SheetsClient, type TokenProvider } from "./sheets";

export const SCOPES = ["https://www.googleapis.com/auth/spreadsheets", "https://www.googleapis.com/auth/calendar.events"];

export class IntegrationError extends Error {}

export function googleConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.NOOK_SECRET && env.NOOK_SECRET.length >= 16);
}

export function buildAuthUrl(state: string, env: NodeJS.ProcessEnv = process.env): string {
  if (!googleConfigured(env)) throw new IntegrationError("Google is not configured. See the README.");
  const q = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID!,
    redirect_uri: env.GOOGLE_REDIRECT_URI ?? "http://localhost:3000/api/google/callback",
    response_type: "code",
    scope: SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q.toString()}`;
}

interface TokenResponse {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  scope?: string;
}

async function tokenRequest(body: Record<string, string>, fetchImpl: typeof fetch): Promise<TokenResponse> {
  const res = await fetchImpl("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body).toString(),
  });
  if (!res.ok) throw new IntegrationError(`Google token request failed (${res.status})`);
  return (await res.json()) as TokenResponse;
}

export async function completeAuth(db: DB, code: string, env: NodeJS.ProcessEnv = process.env, fetchImpl: typeof fetch = fetch): Promise<void> {
  if (!googleConfigured(env)) throw new IntegrationError("Google is not configured.");
  const t = await tokenRequest(
    {
      code,
      client_id: env.GOOGLE_CLIENT_ID!,
      client_secret: env.GOOGLE_CLIENT_SECRET!,
      redirect_uri: env.GOOGLE_REDIRECT_URI ?? "http://localhost:3000/api/google/callback",
      grant_type: "authorization_code",
    },
    fetchImpl,
  );
  if (!t.refresh_token) throw new IntegrationError("Google did not return a refresh token. Remove Nook from your Google account's connected apps and try again.");
  await db.prepare(
    `INSERT INTO google_tokens (id, refresh_token_enc, scope, connected_at) VALUES (1,?,?,?)
     ON CONFLICT(id) DO UPDATE SET refresh_token_enc = excluded.refresh_token_enc, scope = excluded.scope, connected_at = excluded.connected_at`,
  ).run(encryptSecret(t.refresh_token, env.NOOK_SECRET!), t.scope ?? SCOPES.join(" "), nowIso());
}

export async function isConnected(db: DB): Promise<boolean> {
  return Boolean(await db.prepare("SELECT 1 FROM google_tokens WHERE id = 1").get());
}

export async function disconnect(db: DB): Promise<void> {
  await db.prepare("DELETE FROM google_tokens WHERE id = 1").run();
}

export function tokenProvider(db: DB, env: NodeJS.ProcessEnv = process.env, fetchImpl: typeof fetch = fetch): TokenProvider {
  let cached: { token: string; expiresAt: number } | null = null;
  return async () => {
    if (cached && cached.expiresAt > Date.now() + 30_000) return cached.token;
    const row = (await db.prepare("SELECT refresh_token_enc FROM google_tokens WHERE id = 1").get()) as { refresh_token_enc: string } | undefined;
    if (!row) throw new IntegrationError("Google is not connected.");
    const refresh = decryptSecret(row.refresh_token_enc, env.NOOK_SECRET!);
    const t = await tokenRequest(
      { refresh_token: refresh, client_id: env.GOOGLE_CLIENT_ID!, client_secret: env.GOOGLE_CLIENT_SECRET!, grant_type: "refresh_token" },
      fetchImpl,
    );
    cached = { token: t.access_token, expiresAt: Date.now() + t.expires_in * 1000 };
    return cached.token;
  };
}

/** The sheet the app talks to: the local sandbox unless the owner has explicitly switched to Google. */
export async function getSheetsClient(db: DB): Promise<SheetsClient> {
  const s = await getSettings(db);
  if (s.sheetTarget === "google") {
    if (!googleConfigured()) throw new IntegrationError("Google is not configured, so the real sheet cannot be used.");
    if (!(await isConnected(db))) throw new IntegrationError("Connect your Google account in Settings first.");
    if (!s.sheetId) throw new IntegrationError("Add the Google Sheet ID in Settings first.");
    return new GoogleSheets(s.sheetId, tokenProvider(db));
  }
  return new SandboxSheets(db, async () => {
    const rows = (await db.prepare("SELECT DISTINCT sheet_tab FROM projects WHERE sheet_tab IS NOT NULL ORDER BY sheet_tab").all()) as { sheet_tab: string }[];
    return rows.map((r) => r.sheet_tab);
  });
}

/* ------------------------------- calendar ------------------------------- */

export async function createCalendarEvent(db: DB, block: RecurringBlock, fromDate: string, fetchImpl: typeof fetch = fetch): Promise<string> {
  if (!googleConfigured() || !(await isConnected(db))) throw new IntegrationError("Connect Google first.");
  const tz = (await getSettings(db)).timezone;
  const start = firstOnOrAfter(fromDate, block.weekdays);
  const res = await fetchImpl("https://www.googleapis.com/calendar/v3/calendars/primary/events", {
    method: "POST",
    headers: { Authorization: `Bearer ${await tokenProvider(db)()}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      summary: block.title,
      start: { dateTime: `${start}T${block.startTime}:00`, timeZone: tz },
      end: { dateTime: `${start}T${endTime(block.startTime, block.durationMin)}:00`, timeZone: tz },
      recurrence: [toRRule(block.weekdays)],
      reminders: { useDefault: false, overrides: [{ method: "popup", minutes: 30 }] },
    }),
  });
  if (!res.ok) throw new IntegrationError(`Google Calendar ${res.status}`);
  return ((await res.json()) as { id: string }).id;
}

export async function deleteCalendarEvent(db: DB, eventId: string, fetchImpl: typeof fetch = fetch): Promise<void> {
  const res = await fetchImpl(`https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(eventId)}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${await tokenProvider(db)()}` },
  });
  if (!res.ok && res.status !== 404 && res.status !== 410) throw new IntegrationError(`Google Calendar ${res.status}`);
}
