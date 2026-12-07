/**
 * Fills a database with realistic sample data so you can poke around.
 *   npm run seed:demo                 (uses DATABASE_URL, or NOOK_DB_DIR / ./data/pglite)
 *   NOOK_DB_DIR=./data/demo npm run seed:demo
 * Refuses to run on a database that already has time entries.
 */
import { getDb } from "../src/lib/db/client";
import { addBlock } from "../src/lib/services/blocks";
import { createOrRefreshInvoice, markInvoicePaid } from "../src/lib/services/invoices";
import { addContact, addInterview, addNetworkingEvent, addResumeVersion, createApplication, moveStage } from "../src/lib/services/jobhunt";
import { addIncome, addTransaction } from "../src/lib/services/money";
import { createTask } from "../src/lib/services/tasks";
import { addEntry } from "../src/lib/services/time";
import { getWorkspaceBySlug, listProjects } from "../src/lib/services/workspaces";
import { addDays, startOfWeek } from "../src/lib/domain/dates";
import { today } from "../src/lib/services/settings";

async function main() {
  const db = await getDb();
  const have = (await db.prepare("SELECT COUNT(*) AS n FROM time_entries").get()) as { n: number };
  if (have.n > 0) {
    console.error("This database already has time entries; refusing to add demo data.");
    process.exit(1);
  }

  const slugs = ["inc", "job2", "contracting", "jobhunt", "personal"];
  const wsMap = new Map(await Promise.all(slugs.map(async (slug) => [slug, (await getWorkspaceBySlug(db, slug))!] as const)));
  const ws = (slug: string) => wsMap.get(slug)!;
  const allProjects = await listProjects(db);
  const proj = (name: string) => allProjects.find((p) => p.name === name)!;
  const t = await today(db);
  const H = 3600;

  // November: roughly the shape of a real month
  const nov = (d: number) => `2026-11-${String(d).padStart(2, "0")}`;
  const oo = proj("One Off Apparel").id;
  const lp = proj("LP Teaching and PD").id;
  const inc = ws("inc").id;
  const days = [2, 3, 4, 5, 9, 10, 11, 12, 16, 17, 18, 19, 23, 24, 25];
  for (const [i, d] of days.entries()) {
    await addEntry(db, { workspaceId: inc, projectId: oo, activity: "Development", workDate: nov(d), durationSec: (3 + (i % 3)) * H, notes: "feature work" });
    if (i % 2 === 0) await addEntry(db, { workspaceId: inc, projectId: oo, activity: "Testing/QA", workDate: nov(d), durationSec: 1.5 * H });
    if (i % 3 === 0) await addEntry(db, { workspaceId: inc, projectId: oo, activity: "Project Management", workDate: nov(d), durationSec: 2 * H });
  }
  await addEntry(db, { workspaceId: inc, projectId: lp, activity: "Misc", workDate: nov(20), durationSec: 5 * H, notes: "teaching prep" });
  await addEntry(db, { workspaceId: inc, projectId: lp, activity: "Misc", tag: "Figma Facilitation", workDate: nov(24), durationSec: 1 * H, rateCentsOverride: 2600 });

  const inv = await createOrRefreshInvoice(db, { workspaceId: inc, month: "2026-11" });
  await markInvoicePaid(db, inv.id, "2026-12-02");

  // This week
  const ws0 = startOfWeek(t);
  await addEntry(db, { workspaceId: inc, projectId: oo, activity: "Development", workDate: ws0, durationSec: 4 * H, notes: "invoice PDF polish" });
  await addEntry(db, { workspaceId: ws("job2").id, activity: "Shift", workDate: addDays(ws0, 1), durationSec: 5 * H });
  await addEntry(db, { workspaceId: ws("contracting").id, activity: "Scoping", workDate: addDays(ws0, 2), durationSec: 2.5 * H, notes: "bakery site walkthrough" });
  await addEntry(db, { workspaceId: ws("jobhunt").id, activity: "Applications", workDate: ws0, durationSec: 2 * H });

  // Money
  await addIncome(db, { workspaceId: ws("job2").id, receivedOn: "2026-11-14", kind: "w2", grossCents: 61600, withheldCents: 7400, note: "paycheck" });
  await addIncome(db, { workspaceId: ws("job2").id, receivedOn: "2026-11-28", kind: "w2", grossCents: 57200, withheldCents: 6800, note: "paycheck" });
  await addIncome(db, { workspaceId: ws("contracting").id, receivedOn: "2026-11-20", kind: "1099", grossCents: 125000, note: "Bakery site, deposit" });
  await addTransaction(db, { occurredOn: "2026-11-05", amountCents: 1450, merchant: "Rowhouse Coffee", category: "Food & coffee", kind: "want" });
  await addTransaction(db, { occurredOn: "2026-11-09", amountCents: 6420, merchant: "Trader Joe's", category: "Groceries", kind: "need" });
  await addTransaction(db, { occurredOn: "2026-11-15", amountCents: 3800, merchant: "Movie night", category: "Fun & outings", kind: "want" });
  await addTransaction(db, { occurredOn: "2026-11-18", amountCents: 1999, merchant: "Figma", category: "Software & tools", kind: "business" });
  await addTransaction(db, { occurredOn: "2026-12-01", amountCents: 2250, merchant: "Septa Key", category: "Transport", kind: "need" });

  // Tasks
  await createTask(db, { workspaceId: inc, projectId: oo, title: "Send November invoice", dueDate: t, priority: 1 });
  await createTask(db, { workspaceId: inc, title: "Review sheet mapping for new tab", dueDate: addDays(t, 2) });
  await createTask(db, { workspaceId: ws("contracting").id, title: "Quote for the bakery site phase 2", dueDate: addDays(t, 3), priority: 1 });
  await createTask(db, { workspaceId: ws("jobhunt").id, title: "Prep stories for Tuesday's interview", dueDate: addDays(t, 1), priority: 1 });
  await createTask(db, { workspaceId: ws("personal").id, title: "Book a CPA chat about quarterly taxes", dueDate: addDays(t, 10), priority: 3 });

  // Job hunt
  const resume = await addResumeVersion(db, { name: "Product + Ops v3", notes: "leads with program management" });
  const pat = await addContact(db, { name: "Pat Rivera", company: "Brightwell", role: "Hiring manager", email: "pat@brightwell.example" });
  const a1 = await createApplication(db, { company: "Brightwell", role: "Program Coordinator", url: "https://example.com/jobs/1", stage: "applied", appliedOn: addDays(t, -9), contactId: pat.id, resumeId: resume.id, source: "referral" }, t);
  const a2 = await createApplication(db, { company: "Civic Lab", role: "Operations Associate", stage: "applied", appliedOn: addDays(t, -2), source: "LinkedIn" }, t);
  await createApplication(db, { company: "North Star Co-op", role: "Project Manager", stage: "saved", source: "Idealist" }, t);
  await moveStage(db, a1.id, "screen", addDays(t, -5));
  await addInterview(db, { applicationId: a1.id, scheduledOn: addDays(t, 4), scheduledTime: "10:30", kind: "Panel interview", prepNotes: "Research Pat's team; prepare the volunteer-scheduling story." }, t);
  void a2;
  await addNetworkingEvent(db, { name: "Philly Tech Week mixer", eventDate: addDays(t, -2), location: "Old City", durationSec: 2 * H, peopleMet: "Sam (Civic Lab)" });
  await addBlock(db, { title: "Networking follow-ups", weekdays: [3], startTime: "16:00", durationMin: 45, workspaceId: ws("jobhunt").id, activity: "Networking" });

  console.warn("Demo data added. Open the app and look around ✨");
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
