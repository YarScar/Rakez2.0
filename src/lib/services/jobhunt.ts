import { z } from "zod";
import type { DB } from "@/lib/db/client";
import { nowIso } from "@/lib/db/client";
import { endOfWeek, isIsoDate, startOfWeek } from "@/lib/domain/dates";
import { ACTIVE_STAGES, STAGES, isFollowUpDue, suggestedFollowUp, type Stage } from "@/lib/domain/jobhunt";
import { getSettings } from "./settings";
import { addEntry } from "./time";
import { getWorkspaceBySlug } from "./workspaces";

const isoDate = z.string().refine(isIsoDate, "Use a valid date");
const text = (max: number) => z.string().trim().max(max).default("");
const optionalId = z.number().int().positive().nullable().default(null);

/* ----------------------------- applications ----------------------------- */

export interface Application {
  id: number;
  company: string;
  role: string;
  url: string;
  stage: Stage;
  appliedOn: string | null;
  followUpOn: string | null;
  contactId: number | null;
  resumeId: number | null;
  location: string;
  salaryNote: string;
  source: string;
  notes: string;
  coverLetter: string;
  createdAt: string;
  updatedAt: string;
}

type AppRow = {
  id: number;
  company: string;
  role: string;
  url: string;
  stage: Stage;
  applied_on: string | null;
  follow_up_on: string | null;
  contact_id: number | null;
  resume_id: number | null;
  location: string;
  salary_note: string;
  source: string;
  notes: string;
  cover_letter: string;
  created_at: string;
  updated_at: string;
};

const toApp = (r: AppRow): Application => ({
  id: r.id,
  company: r.company,
  role: r.role,
  url: r.url,
  stage: r.stage,
  appliedOn: r.applied_on,
  followUpOn: r.follow_up_on,
  contactId: r.contact_id,
  resumeId: r.resume_id,
  location: r.location,
  salaryNote: r.salary_note,
  source: r.source,
  notes: r.notes,
  coverLetter: r.cover_letter,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

const urlField = z
  .string()
  .trim()
  .max(500)
  .default("")
  .refine((u) => u === "" || /^https?:\/\//i.test(u), "Links must start with http:// or https://");

export const applicationSchema = z.object({
  company: z.string().trim().min(1, "Which company?").max(120),
  role: z.string().trim().min(1, "Which role?").max(160),
  url: urlField,
  stage: z.enum(STAGES).default("saved"),
  appliedOn: isoDate.nullable().default(null),
  followUpOn: isoDate.nullable().default(null),
  contactId: optionalId,
  resumeId: optionalId,
  location: text(120),
  salaryNote: text(120),
  source: text(80),
  notes: text(4000),
  coverLetter: text(10_000),
});

export async function getApplication(db: DB, id: number): Promise<Application | null> {
  const r = (await db.prepare("SELECT * FROM applications WHERE id = ?").get(id)) as AppRow | undefined;
  return r ? toApp(r) : null;
}

async function logEvent(db: DB, applicationId: number, on: string, kind: string, note = ""): Promise<void> {
  await db.prepare("INSERT INTO application_events (application_id, occurred_on, kind, note) VALUES (?,?,?,?)").run(applicationId, on, kind, note);
}

export async function createApplication(db: DB, input: unknown, today: string): Promise<Application> {
  const a = applicationSchema.parse(input);
  const appliedOn = a.stage === "saved" ? a.appliedOn : (a.appliedOn ?? today);
  const followUp = a.followUpOn ?? (a.stage === "saved" ? null : suggestedFollowUp(a.stage, appliedOn ?? today));
  const now = nowIso();
  const id = await db.transaction(async () => {
    const info = await db
      .prepare(
        `INSERT INTO applications (company, role, url, stage, applied_on, follow_up_on, contact_id, resume_id, location, salary_note, source, notes, cover_letter, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      )
      .run(a.company, a.role, a.url, a.stage, appliedOn, followUp, a.contactId, a.resumeId, a.location, a.salaryNote, a.source, a.notes, a.coverLetter, now, now);
    const newId = Number(info.lastInsertRowid);
    await logEvent(db, newId, today, "created", a.stage);
    return newId;
  })();
  return (await getApplication(db, id))!;
}

export const applicationPatchSchema = applicationSchema.partial();

export async function updateApplication(db: DB, id: number, patch: unknown): Promise<Application> {
  const p = applicationPatchSchema.parse(patch);
  const map: Record<string, string> = {
    company: "company",
    role: "role",
    url: "url",
    appliedOn: "applied_on",
    followUpOn: "follow_up_on",
    contactId: "contact_id",
    resumeId: "resume_id",
    location: "location",
    salaryNote: "salary_note",
    source: "source",
    notes: "notes",
    coverLetter: "cover_letter",
  };
  const cols: string[] = [];
  const args: unknown[] = [];
  for (const [k, v] of Object.entries(p)) {
    if (v === undefined || k === "stage") continue;
    cols.push(`${map[k]!} = ?`);
    args.push(v);
  }
  if (cols.length) {
    cols.push("updated_at = ?");
    args.push(nowIso());
    await db.prepare(`UPDATE applications SET ${cols.join(", ")} WHERE id = ?`).run(...args, id);
  }
  const a = await getApplication(db, id);
  if (!a) throw new Error("Application not found");
  return a;
}

export async function moveStage(db: DB, id: number, stage: Stage, today: string): Promise<Application> {
  if (!STAGES.includes(stage)) throw new Error("Unknown stage");
  const a = await getApplication(db, id);
  if (!a) throw new Error("Application not found");
  if (a.stage === stage) return a;
  const appliedOn = a.appliedOn ?? (stage === "saved" ? null : today);
  const followUp = suggestedFollowUp(stage, today);
  await db.transaction(async () => {
    await db.prepare("UPDATE applications SET stage = ?, applied_on = ?, follow_up_on = ?, updated_at = ? WHERE id = ?").run(stage, appliedOn, followUp, nowIso(), id);
    await logEvent(db, id, today, "stage", `${a.stage} → ${stage}`);
  })();
  return (await getApplication(db, id))!;
}

export async function snoozeFollowUp(db: DB, id: number, newDate: string): Promise<void> {
  if (!isIsoDate(newDate)) throw new Error("Bad date");
  await db.prepare("UPDATE applications SET follow_up_on = ?, updated_at = ? WHERE id = ?").run(newDate, nowIso(), id);
}

export async function markFollowedUp(db: DB, id: number, today: string): Promise<void> {
  await db.transaction(async () => {
    await db.prepare("UPDATE applications SET follow_up_on = NULL, updated_at = ? WHERE id = ?").run(nowIso(), id);
    await logEvent(db, id, today, "follow-up", "Followed up");
  })();
}

export async function deleteApplication(db: DB, id: number): Promise<void> {
  await db.prepare("DELETE FROM applications WHERE id = ?").run(id);
}

export async function listApplications(db: DB, opts: { activeOnly?: boolean } = {}): Promise<Application[]> {
  const where = opts.activeOnly ? `WHERE stage IN (${ACTIVE_STAGES.map(() => "?").join(",")})` : "";
  const sql = `SELECT * FROM applications ${where} ORDER BY updated_at DESC, id DESC`;
  return ((await db.prepare(sql).all(...(opts.activeOnly ? ACTIVE_STAGES : []))) as AppRow[]).map(toApp);
}

export async function followUpsDue(db: DB, today: string): Promise<Application[]> {
  return (await listApplications(db, { activeOnly: true }))
    .filter((a) => isFollowUpDue({ id: a.id, stage: a.stage, followUpOn: a.followUpOn }, today))
    .sort((a, b) => (a.followUpOn ?? "").localeCompare(b.followUpOn ?? ""));
}

export async function listEvents(db: DB, applicationId: number): Promise<{ occurredOn: string; kind: string; note: string }[]> {
  return (
    (await db.prepare("SELECT occurred_on, kind, note FROM application_events WHERE application_id = ? ORDER BY id DESC").all(applicationId)) as {
      occurred_on: string;
      kind: string;
      note: string;
    }[]
  ).map((r) => ({ occurredOn: r.occurred_on, kind: r.kind, note: r.note }));
}

export async function stageCounts(db: DB): Promise<Record<Stage, number>> {
  const out = Object.fromEntries(STAGES.map((s) => [s, 0])) as Record<Stage, number>;
  for (const r of (await db.prepare("SELECT stage, COUNT(*) AS n FROM applications GROUP BY stage").all()) as { stage: Stage; n: number }[]) out[r.stage] = r.n;
  return out;
}

/* ------------------------------- contacts ------------------------------- */

export interface Contact {
  id: number;
  name: string;
  company: string;
  role: string;
  email: string;
  linkedin: string;
  notes: string;
  lastContactedOn: string | null;
}

export const contactSchema = z.object({
  name: z.string().trim().min(1, "Name?").max(100),
  company: text(100),
  role: text(100),
  email: z.string().trim().max(200).default("").refine((e) => e === "" || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e), "That email looks off"),
  linkedin: urlField,
  notes: text(2000),
  lastContactedOn: isoDate.nullable().default(null),
});

type ContactRow = {
  id: number;
  name: string;
  company: string;
  role: string;
  email: string;
  linkedin: string;
  notes: string;
  last_contacted_on: string | null;
};

const toContact = (r: ContactRow): Contact => ({
  id: r.id,
  name: r.name,
  company: r.company,
  role: r.role,
  email: r.email,
  linkedin: r.linkedin,
  notes: r.notes,
  lastContactedOn: r.last_contacted_on,
});

export async function addContact(db: DB, input: unknown): Promise<Contact> {
  const c = contactSchema.parse(input);
  const info = await db
    .prepare("INSERT INTO contacts (name, company, role, email, linkedin, notes, last_contacted_on, created_at) VALUES (?,?,?,?,?,?,?,?)")
    .run(c.name, c.company, c.role, c.email, c.linkedin, c.notes, c.lastContactedOn, nowIso());
  return toContact((await db.prepare("SELECT * FROM contacts WHERE id = ?").get(Number(info.lastInsertRowid))) as ContactRow);
}

export async function listContacts(db: DB): Promise<Contact[]> {
  return ((await db.prepare("SELECT * FROM contacts ORDER BY name COLLATE NOCASE").all()) as ContactRow[]).map(toContact);
}

export async function deleteContact(db: DB, id: number): Promise<void> {
  await db.prepare("DELETE FROM contacts WHERE id = ?").run(id);
}

/* ------------------------------ resume versions ------------------------------ */

export interface ResumeVersion {
  id: number;
  name: string;
  notes: string;
}

export async function addResumeVersion(db: DB, input: unknown): Promise<ResumeVersion> {
  const r = z.object({ name: z.string().trim().min(1).max(80), notes: text(500) }).parse(input);
  const info = await db.prepare("INSERT INTO resume_versions (name, notes, created_at) VALUES (?,?,?)").run(r.name, r.notes, nowIso());
  return { id: Number(info.lastInsertRowid), name: r.name, notes: r.notes };
}

export async function listResumeVersions(db: DB): Promise<ResumeVersion[]> {
  return (await db.prepare("SELECT id, name, notes FROM resume_versions ORDER BY name COLLATE NOCASE").all()) as ResumeVersion[];
}

/* -------------------------------- interviews -------------------------------- */

export interface Interview {
  id: number;
  applicationId: number;
  scheduledOn: string;
  scheduledTime: string | null;
  kind: string;
  prepNotes: string;
  debrief: string;
  company?: string;
  role?: string;
}

export const interviewSchema = z.object({
  applicationId: z.number().int().positive(),
  scheduledOn: isoDate,
  scheduledTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM").nullable().default(null),
  kind: z.string().trim().min(1).max(60).default("Interview"),
  prepNotes: text(8000),
  debrief: text(8000),
});

type InterviewRow = {
  id: number;
  application_id: number;
  scheduled_on: string;
  scheduled_time: string | null;
  kind: string;
  prep_notes: string;
  debrief: string;
  company?: string;
  role?: string;
};

const toInterview = (r: InterviewRow): Interview => ({
  id: r.id,
  applicationId: r.application_id,
  scheduledOn: r.scheduled_on,
  scheduledTime: r.scheduled_time,
  kind: r.kind,
  prepNotes: r.prep_notes,
  debrief: r.debrief,
  company: r.company,
  role: r.role,
});

export async function addInterview(db: DB, input: unknown, today: string): Promise<Interview> {
  const i = interviewSchema.parse(input);
  await db.transaction(async () => {
    await db.prepare("INSERT INTO interviews (application_id, scheduled_on, scheduled_time, kind, prep_notes, debrief, created_at) VALUES (?,?,?,?,?,?,?)").run(
      i.applicationId,
      i.scheduledOn,
      i.scheduledTime,
      i.kind,
      i.prepNotes,
      i.debrief,
      nowIso(),
    );
    const app = await getApplication(db, i.applicationId);
    if (app && ["saved", "applied", "screen"].includes(app.stage)) await moveStage(db, i.applicationId, "interview", today);
  })();
  const row = (await db.prepare("SELECT * FROM interviews WHERE application_id = ? ORDER BY id DESC LIMIT 1").get(i.applicationId)) as InterviewRow;
  return toInterview(row);
}

export async function updateInterviewNotes(db: DB, id: number, patch: { prepNotes?: string; debrief?: string }): Promise<void> {
  const p = z.object({ prepNotes: z.string().max(8000).optional(), debrief: z.string().max(8000).optional() }).parse(patch);
  if (p.prepNotes !== undefined) await db.prepare("UPDATE interviews SET prep_notes = ? WHERE id = ?").run(p.prepNotes, id);
  if (p.debrief !== undefined) await db.prepare("UPDATE interviews SET debrief = ? WHERE id = ?").run(p.debrief, id);
}

export async function listInterviews(db: DB, opts: { from?: string } = {}): Promise<Interview[]> {
  const sql = `SELECT i.*, a.company, a.role FROM interviews i JOIN applications a ON a.id = i.application_id
    ${opts.from ? "WHERE i.scheduled_on >= ?" : ""} ORDER BY i.scheduled_on, i.scheduled_time`;
  return ((await db.prepare(sql).all(...(opts.from ? [opts.from] : []))) as InterviewRow[]).map(toInterview);
}

/* ------------------------------ networking events ------------------------------ */

export interface NetworkingEvent {
  id: number;
  name: string;
  eventDate: string;
  location: string;
  durationSec: number;
  peopleMet: string;
  notes: string;
}

export const networkingSchema = z.object({
  name: z.string().trim().min(1, "Event name?").max(160),
  eventDate: isoDate,
  location: text(160),
  durationSec: z.number().int().min(0).max(24 * 3600).default(0),
  peopleMet: text(1000),
  notes: text(3000),
});

/** Logging an event also records its hours as job-hunt time, so the weekly totals stay honest. */
export async function addNetworkingEvent(db: DB, input: unknown): Promise<NetworkingEvent> {
  const n = networkingSchema.parse(input);
  const ws = await getWorkspaceBySlug(db, "jobhunt");
  if (!ws) throw new Error("Job hunt workspace is missing");
  return db.transaction(async () => {
    let entryId: number | null = null;
    if (n.durationSec > 0) {
      entryId = (await addEntry(db, {
        workspaceId: ws.id,
        activity: "Networking",
        notes: n.name,
        workDate: n.eventDate,
        durationSec: n.durationSec,
      })).id;
    }
    const info = await db
      .prepare("INSERT INTO networking_events (name, event_date, location, duration_sec, people_met, notes, time_entry_id, created_at) VALUES (?,?,?,?,?,?,?,?)")
      .run(n.name, n.eventDate, n.location, n.durationSec, n.peopleMet, n.notes, entryId, nowIso());
    return { id: Number(info.lastInsertRowid), name: n.name, eventDate: n.eventDate, location: n.location, durationSec: n.durationSec, peopleMet: n.peopleMet, notes: n.notes };
  })();
}

export async function listNetworkingEvents(db: DB, limit = 20): Promise<NetworkingEvent[]> {
  return (
    (await db.prepare("SELECT * FROM networking_events ORDER BY event_date DESC, id DESC LIMIT ?").all(limit)) as {
      id: number;
      name: string;
      event_date: string;
      location: string;
      duration_sec: number;
      people_met: string;
      notes: string;
    }[]
  ).map((r) => ({ id: r.id, name: r.name, eventDate: r.event_date, location: r.location, durationSec: r.duration_sec, peopleMet: r.people_met, notes: r.notes }));
}

/* --------------------------------- weekly stats --------------------------------- */

export interface WeeklyStats {
  weekStart: string;
  weekEnd: string;
  applicationsSent: number;
  applicationsGoal: number;
  hoursSec: number;
  hoursGoalSec: number;
  networkingEvents: number;
  interviewsUpcoming: number;
}

export async function weeklyStats(db: DB, today: string): Promise<WeeklyStats> {
  const weekStart = startOfWeek(today);
  const weekEnd = endOfWeek(today);
  const s = await getSettings(db);
  const ws = await getWorkspaceBySlug(db, "jobhunt");
  const one = async (sql: string, ...args: unknown[]) => (((await db.prepare(sql).get(...args)) as { v: number | null }).v ?? 0);
  return {
    weekStart,
    weekEnd,
    applicationsSent: await one("SELECT COUNT(*) AS v FROM applications WHERE applied_on BETWEEN ? AND ? AND stage != 'saved'", weekStart, weekEnd),
    applicationsGoal: s.weeklyApplicationsGoal,
    hoursSec: ws
      ? await one("SELECT SUM(duration_sec) AS v FROM time_entries WHERE workspace_id = ? AND is_running = 0 AND work_date BETWEEN ? AND ?", ws.id, weekStart, weekEnd)
      : 0,
    hoursGoalSec: Math.round(s.weeklyJobhuntHoursGoal * 3600),
    networkingEvents: await one("SELECT COUNT(*) AS v FROM networking_events WHERE event_date BETWEEN ? AND ?", weekStart, weekEnd),
    interviewsUpcoming: await one("SELECT COUNT(*) AS v FROM interviews WHERE scheduled_on >= ?", today),
  };
}
