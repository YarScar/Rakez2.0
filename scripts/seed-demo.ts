/**
 * Fills a database with realistic sample data so you can poke around.
 *   npm run seed:demo                 (uses NOOK_DB_PATH or ./data/nook.db)
 *   NOOK_DB_PATH=./data/demo.db npm run seed:demo
 * Refuses to run on a database that already has time entries.
 */
import { openDb } from "../src/lib/db/client";
import { addBlock } from "../src/lib/services/blocks";
import { createOrRefreshInvoice, markInvoicePaid } from "../src/lib/services/invoices";
import { addContact, addInterview, addNetworkingEvent, addResumeVersion, createApplication, moveStage } from "../src/lib/services/jobhunt";
import { addIncome, addTransaction } from "../src/lib/services/money";
import { createTask } from "../src/lib/services/tasks";
import { addEntry } from "../src/lib/services/time";
import { getWorkspaceBySlug, listProjects } from "../src/lib/services/workspaces";
import { addDays, startOfWeek } from "../src/lib/domain/dates";
import { today } from "../src/lib/services/settings";

const db = openDb(process.env.NOOK_DB_PATH ?? "./data/nook.db", { seed: true });
const have = db.prepare("SELECT COUNT(*) AS n FROM time_entries").get() as { n: number };
if (have.n > 0) {
  console.error("This database already has time entries; refusing to add demo data.");
  process.exit(1);
}

const ws = (slug: string) => getWorkspaceBySlug(db, slug)!;
const proj = (name: string) => listProjects(db).find((p) => p.name === name)!;
const t = today(db);
const H = 3600;

// November: roughly the shape of a real month
const nov = (d: number) => `2026-11-${String(d).padStart(2, "0")}`;
const oo = proj("One Off Apparel").id;
const lp = proj("LP Teaching and PD").id;
const inc = ws("inc").id;
const days = [2, 3, 4, 5, 9, 10, 11, 12, 16, 17, 18, 19, 23, 24, 25];
days.forEach((d, i) => {
  addEntry(db, { workspaceId: inc, projectId: oo, activity: "Development", workDate: nov(d), durationSec: (3 + (i % 3)) * H, notes: "feature work" });
  if (i % 2 === 0) addEntry(db, { workspaceId: inc, projectId: oo, activity: "Testing/QA", workDate: nov(d), durationSec: 1.5 * H });
  if (i % 3 === 0) addEntry(db, { workspaceId: inc, projectId: oo, activity: "Project Management", workDate: nov(d), durationSec: 2 * H });
});
addEntry(db, { workspaceId: inc, projectId: lp, activity: "Misc", workDate: nov(20), durationSec: 5 * H, notes: "teaching prep" });
addEntry(db, { workspaceId: inc, projectId: lp, activity: "Misc", tag: "Figma Facilitation", workDate: nov(24), durationSec: 1 * H, rateCentsOverride: 2600 });

const inv = createOrRefreshInvoice(db, { workspaceId: inc, month: "2026-11" });
markInvoicePaid(db, inv.id, "2026-12-02");

// This week
const ws0 = startOfWeek(t);
addEntry(db, { workspaceId: inc, projectId: oo, activity: "Development", workDate: ws0, durationSec: 4 * H, notes: "invoice PDF polish" });
addEntry(db, { workspaceId: ws("job2").id, activity: "Shift", workDate: addDays(ws0, 1), durationSec: 5 * H });
addEntry(db, { workspaceId: ws("contracting").id, activity: "Scoping", workDate: addDays(ws0, 2), durationSec: 2.5 * H, notes: "bakery site walkthrough" });
addEntry(db, { workspaceId: ws("jobhunt").id, activity: "Applications", workDate: ws0, durationSec: 2 * H });

// Money
addIncome(db, { workspaceId: ws("job2").id, receivedOn: "2026-11-14", kind: "w2", grossCents: 61600, withheldCents: 7400, note: "paycheck" });
addIncome(db, { workspaceId: ws("job2").id, receivedOn: "2026-11-28", kind: "w2", grossCents: 57200, withheldCents: 6800, note: "paycheck" });
addIncome(db, { workspaceId: ws("contracting").id, receivedOn: "2026-11-20", kind: "1099", grossCents: 125000, note: "Bakery site, deposit" });
addTransaction(db, { occurredOn: "2026-11-05", amountCents: 1450, merchant: "Rowhouse Coffee", category: "Food & coffee", kind: "want" });
addTransaction(db, { occurredOn: "2026-11-09", amountCents: 6420, merchant: "Trader Joe's", category: "Groceries", kind: "need" });
addTransaction(db, { occurredOn: "2026-11-15", amountCents: 3800, merchant: "Movie night", category: "Fun & outings", kind: "want" });
addTransaction(db, { occurredOn: "2026-11-18", amountCents: 1999, merchant: "Figma", category: "Software & tools", kind: "business" });
addTransaction(db, { occurredOn: "2026-12-01", amountCents: 2250, merchant: "Septa Key", category: "Transport", kind: "need" });

// Tasks
createTask(db, { workspaceId: inc, projectId: oo, title: "Send November invoice", dueDate: t, priority: 1 });
createTask(db, { workspaceId: inc, title: "Review sheet mapping for new tab", dueDate: addDays(t, 2) });
createTask(db, { workspaceId: ws("contracting").id, title: "Quote for the bakery site phase 2", dueDate: addDays(t, 3), priority: 1 });
createTask(db, { workspaceId: ws("jobhunt").id, title: "Prep stories for Tuesday's interview", dueDate: addDays(t, 1), priority: 1 });
createTask(db, { workspaceId: ws("personal").id, title: "Book a CPA chat about quarterly taxes", dueDate: addDays(t, 10), priority: 3 });

// Job hunt
const resume = addResumeVersion(db, { name: "Product + Ops v3", notes: "leads with program management" });
const pat = addContact(db, { name: "Pat Rivera", company: "Brightwell", role: "Hiring manager", email: "pat@brightwell.example" });
const a1 = createApplication(db, { company: "Brightwell", role: "Program Coordinator", url: "https://example.com/jobs/1", stage: "applied", appliedOn: addDays(t, -9), contactId: pat.id, resumeId: resume.id, source: "referral" }, t);
const a2 = createApplication(db, { company: "Civic Lab", role: "Operations Associate", stage: "applied", appliedOn: addDays(t, -2), source: "LinkedIn" }, t);
createApplication(db, { company: "North Star Co-op", role: "Project Manager", stage: "saved", source: "Idealist" }, t);
moveStage(db, a1.id, "screen", addDays(t, -5));
addInterview(db, { applicationId: a1.id, scheduledOn: addDays(t, 4), scheduledTime: "10:30", kind: "Panel interview", prepNotes: "Research Pat's team; prepare the volunteer-scheduling story." }, t);
void a2;
addNetworkingEvent(db, { name: "Philly Tech Week mixer", eventDate: addDays(t, -2), location: "Old City", durationSec: 2 * H, peopleMet: "Sam (Civic Lab)" });
addBlock(db, { title: "Networking follow-ups", weekdays: [3], startTime: "16:00", durationMin: 45, workspaceId: ws("jobhunt").id, activity: "Networking" });

console.warn("Demo data added. Open the app and look around ✨");
