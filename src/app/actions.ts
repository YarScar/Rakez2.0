"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db/client";
import { isStage } from "@/lib/domain/jobhunt";
import { createCalendarEvent, deleteCalendarEvent, disconnect, getSheetsClient } from "@/lib/integrations/google";
import { addBlock, deleteBlock, listBlocks, logBlockAsDone, setBlockActive, setCalendarEventId } from "@/lib/services/blocks";
import { createOrRefreshInvoice, deleteDraftInvoice, markInvoicePaid, markInvoiceSent } from "@/lib/services/invoices";
import {
  addContact,
  addInterview,
  addNetworkingEvent,
  addResumeVersion,
  createApplication,
  deleteApplication,
  markFollowedUp,
  moveStage,
  snoozeFollowUp,
  updateApplication,
  updateInterviewNotes,
} from "@/lib/services/jobhunt";
import { addIncome, addTaxPayment, addTransaction, deleteIncome, deleteTaxPayment, deleteTransaction, resetMoney, setBalance, setMonthlyIncome } from "@/lib/services/money";
import { getSettings, today, updateSettings } from "@/lib/services/settings";
import { confirmPush } from "@/lib/services/sync";
import { createTask, deleteTask, setTaskStatus, updateTask, type TaskStatus } from "@/lib/services/tasks";
import { addEntry, deleteEntry, startTimer, stopTimer, updateEntry } from "@/lib/services/time";
import { createProject, updateProject, updateWorkspace } from "@/lib/services/workspaces";
import { UserError, date, duration, friendlyError, idList, int, money, optDate, optInt, optMoney, optStr, str } from "@/lib/web";
import { act } from "./act";

/** Only allow redirects back to a path inside this app. */
function back(fd: FormData, fallback: string): string {
  const v = str(fd, "back");
  return /^\/(?!\/)[\w\-/?=&.%+ ]*$/.test(v) ? v : fallback;
}

/* ------------------------------- tasks ------------------------------- */

export async function addTaskAction(fd: FormData) {
  return act(back(fd, "/tasks"), async () =>
    createTask(await getDb(), {
      workspaceId: int(fd, "workspaceId"),
      projectId: optInt(fd, "projectId"),
      title: str(fd, "title"),
      notes: str(fd, "notes"),
      priority: int(fd, "priority") as 1 | 2 | 3,
      dueDate: optDate(fd, "dueDate"),
    }),
  "Task added 🌱");
}

export async function setTaskStatusAction(fd: FormData) {
  const status = str(fd, "status") as TaskStatus;
  return act(back(fd, "/tasks"), async () => setTaskStatus(await getDb(), int(fd, "id"), status), status === "done" ? "Done! Nice work 🎉" : "Moved");
}

/** Save everything about a task from the edit pop-up (including moving it to another workspace or status). */
export async function updateTaskAction(fd: FormData) {
  const status = str(fd, "status");
  return act(back(fd, "/tasks"), async () => {
    const db = await getDb();
    const id = int(fd, "id");
    const updated = await updateTask(db, id, {
      workspaceId: int(fd, "workspaceId"),
      projectId: optInt(fd, "projectId"),
      title: str(fd, "title"),
      notes: str(fd, "notes"),
      priority: int(fd, "priority") as 1 | 2 | 3,
      dueDate: optDate(fd, "dueDate"),
    });
    if (status && status !== updated.status) await setTaskStatus(db, id, status as TaskStatus);
  }, "Saved ✏️");
}

/** Called when a card is dragged to another column. Returns instead of redirecting so the board doesn't reload. */
export async function moveTaskAction(id: number, status: TaskStatus): Promise<{ ok: boolean; error?: string }> {
  try {
    await setTaskStatus(await getDb(), id, status);
  } catch (err) {
    return { ok: false, error: friendlyError(err) };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function deleteTaskAction(fd: FormData) {
  return act(back(fd, "/tasks"), async () => deleteTask(await getDb(), int(fd, "id")), "Task removed");
}

/* -------------------------------- time -------------------------------- */

export async function startTimerAction(fd: FormData) {
  return act(back(fd, "/"), async () =>
    startTimer(await getDb(), {
      workspaceId: int(fd, "workspaceId"),
      projectId: optInt(fd, "projectId"),
      activity: str(fd, "activity"),
      notes: str(fd, "notes"),
    }),
  "Timer started ⏱️");
}

export async function stopTimerAction(fd: FormData) {
  return act(back(fd, "/"), async () => stopTimer(await getDb()), "Timer stopped, nice session ✨");
}

export async function addEntryAction(fd: FormData) {
  return act(back(fd, "/time"), async () =>
    addEntry(await getDb(), {
      workspaceId: int(fd, "workspaceId"),
      projectId: optInt(fd, "projectId"),
      activity: str(fd, "activity"),
      tag: optStr(fd, "tag"),
      notes: str(fd, "notes"),
      workDate: date(fd, "workDate"),
      durationSec: duration(fd, "duration"),
    }),
  "Time logged ✏️");
}

export async function updateEntryAction(fd: FormData) {
  return act(back(fd, "/time"), async () =>
    updateEntry(await getDb(), int(fd, "id"), {
      activity: str(fd, "activity"),
      tag: optStr(fd, "tag"),
      notes: str(fd, "notes"),
      workDate: date(fd, "workDate"),
      durationSec: duration(fd, "duration"),
    }),
  "Entry updated");
}

export async function deleteEntryAction(fd: FormData) {
  return act(back(fd, "/time"), async () => deleteEntry(await getDb(), int(fd, "id")), "Entry removed");
}

/* ------------------------------ projects ------------------------------ */

export async function createProjectAction(fd: FormData) {
  return act("/projects", async () =>
    createProject(await getDb(), {
      workspaceId: int(fd, "workspaceId"),
      name: str(fd, "name"),
      invoiceLabel: str(fd, "invoiceLabel") || undefined,
      billingType: str(fd, "billingType") === "fixed" ? "fixed" : "hourly",
      rateCents: optMoney(fd, "rate"),
      fixedPriceCents: optMoney(fd, "fixedPrice"),
      sheetTab: optStr(fd, "sheetTab"),
      sheetLayout: str(fd, "sheetLayout") === "with-project" ? "with-project" : "standard",
      sheetProjectValue: optStr(fd, "sheetProjectValue"),
    }),
  "Project created 🗂️");
}

export async function updateProjectAction(fd: FormData) {
  return act("/projects", async () =>
    updateProject(await getDb(), int(fd, "id"), {
      invoiceLabel: str(fd, "invoiceLabel"),
      rateCents: optMoney(fd, "rate"),
      sheetTab: optStr(fd, "sheetTab"),
      sheetLayout: str(fd, "sheetLayout") === "with-project" ? "with-project" : "standard",
      sheetProjectValue: optStr(fd, "sheetProjectValue"),
      status: (["active", "paused", "done"].includes(str(fd, "status")) ? str(fd, "status") : "active") as "active" | "paused" | "done",
    }),
  "Project saved");
}

/* ---------------------------- sheet sync ---------------------------- */

export async function confirmPushAction(fd: FormData) {
  const ids = idList(fd, "entryId");
  const target = back(fd, "/sync");
  return act(target, async () => {
    if (ids.length === 0) throw new UserError("Tick at least one day to send.");
    const db = await getDb();
    const result = await confirmPush(db, await getSheetsClient(db), ids);
    if (result.written === 0 && result.skippedDuplicates === 0) throw new UserError("Nothing new to send.");
    return result;
  }, "Sent to the sheet 📮");
}

/* ------------------------------ invoices ------------------------------ */

export async function createInvoiceAction(fd: FormData) {
  return act("/invoices", async () =>
    createOrRefreshInvoice(await getDb(), { workspaceId: int(fd, "workspaceId"), month: str(fd, "month"), billTo: str(fd, "billTo") || undefined }),
  "Invoice is ready 🧾");
}

export async function markInvoiceSentAction(fd: FormData) {
  return act("/invoices", async () => markInvoiceSent(await getDb(), int(fd, "id")), "Marked as sent");
}

export async function markInvoicePaidAction(fd: FormData) {
  return act("/invoices", async () => markInvoicePaid(await getDb(), int(fd, "id"), optDate(fd, "paidOn") ?? await today(await getDb())), "Paid! Income recorded 💸");
}

export async function deleteInvoiceAction(fd: FormData) {
  return act("/invoices", async () => deleteDraftInvoice(await getDb(), int(fd, "id")), "Draft deleted");
}

/* ------------------------------ money ------------------------------ */

export async function addIncomeAction(fd: FormData) {
  return act(back(fd, "/money"), async () =>
    addIncome(await getDb(), {
      workspaceId: int(fd, "workspaceId"),
      receivedOn: date(fd, "receivedOn"),
      kind: str(fd, "kind") === "w2" ? "w2" : "1099",
      grossCents: money(fd, "gross"),
      withheldCents: optMoney(fd, "withheld") ?? 0,
      federalWithheldCents: optMoney(fd, "federal") ?? 0,
      note: str(fd, "note"),
    }),
  "Income added 💰");
}

export async function saveMonthlyIncomeAction(fd: FormData) {
  return act(
    back(fd, "/money"),
    async () =>
      setMonthlyIncome(await getDb(), {
        workspaceId: int(fd, "workspaceId"),
        month: str(fd, "month"),
        grossCents: money(fd, "gross"),
        withheldCents: optMoney(fd, "withheld") ?? 0,
        federalWithheldCents: optMoney(fd, "federal") ?? 0,
      }),
    "Month saved 💰",
  );
}

export async function deleteIncomeAction(fd: FormData) {
  return act(back(fd, "/money"), async () => deleteIncome(await getDb(), int(fd, "id")), "Removed");
}

export async function addTaxPaymentAction(fd: FormData) {
  return act(back(fd, "/money"), async () => addTaxPayment(await getDb(), { paidOn: date(fd, "paidOn"), amountCents: money(fd, "amount"), note: str(fd, "note") }), "Payment recorded 🧾");
}

export async function deleteTaxPaymentAction(fd: FormData) {
  return act(back(fd, "/money"), async () => deleteTaxPayment(await getDb(), int(fd, "id")), "Removed");
}

export async function addTransactionAction(fd: FormData) {
  const kind = str(fd, "kind");
  return act(back(fd, "/spending"), async () =>
    addTransaction(await getDb(), {
      occurredOn: date(fd, "occurredOn"),
      amountCents: money(fd, "amount"),
      merchant: str(fd, "merchant"),
      category: str(fd, "category"),
      kind: kind === "need" || kind === "business" ? kind : "want",
      note: str(fd, "note"),
    }),
  "Logged 🛍️");
}

export async function deleteTransactionAction(fd: FormData) {
  return act(back(fd, "/spending"), async () => deleteTransaction(await getDb(), int(fd, "id")), "Removed");
}

/* ------------------------------ job hunt ------------------------------ */

const appFields = (fd: FormData) => ({
  company: str(fd, "company"),
  role: str(fd, "role"),
  url: str(fd, "url"),
  location: str(fd, "location"),
  salaryNote: str(fd, "salaryNote"),
  source: str(fd, "source"),
  notes: str(fd, "notes"),
});

export async function createApplicationAction(fd: FormData) {
  const stage = str(fd, "stage") || "saved";
  if (!isStage(stage)) return act("/hunt", async () => { throw new UserError("Unknown stage"); }, "");
  return act("/hunt", async () => createApplication(await getDb(), { ...appFields(fd), stage, resumeId: optInt(fd, "resumeId") }, await today(await getDb())), "Added to your pipeline 🎯");
}

export async function moveStageAction(fd: FormData) {
  const stage = str(fd, "stage");
  return act(back(fd, "/hunt"), async () => {
    if (!isStage(stage)) throw new UserError("Unknown stage");
    const db = await getDb();
    await moveStage(db, int(fd, "id"), stage, await today(db));
  }, "Moved along ➜");
}

export async function updateApplicationAction(fd: FormData) {
  const id = int(fd, "id");
  return act(`/hunt/${id}`, async () =>
    updateApplication(await getDb(), id, {
      ...appFields(fd),
      appliedOn: optDate(fd, "appliedOn"),
      followUpOn: optDate(fd, "followUpOn"),
      contactId: optInt(fd, "contactId"),
      resumeId: optInt(fd, "resumeId"),
      coverLetter: str(fd, "coverLetter"),
    }),
  "Saved");
}

export async function deleteApplicationAction(fd: FormData) {
  return act("/hunt", async () => deleteApplication(await getDb(), int(fd, "id")), "Removed");
}

export async function followedUpAction(fd: FormData) {
  return act(back(fd, "/hunt"), async () => markFollowedUp(await getDb(), int(fd, "id"), await today(await getDb())), "Follow-up logged 📨");
}

export async function snoozeAction(fd: FormData) {
  return act(back(fd, "/hunt"), async () => snoozeFollowUp(await getDb(), int(fd, "id"), date(fd, "until")), "Snoozed 😴");
}

export async function addInterviewAction(fd: FormData) {
  const appId = int(fd, "applicationId");
  return act(`/hunt/${appId}`, async () =>
    addInterview(await getDb(), { applicationId: appId, scheduledOn: date(fd, "scheduledOn"), scheduledTime: optStr(fd, "scheduledTime"), kind: str(fd, "kind") || "Interview", prepNotes: str(fd, "prepNotes") }, await today(await getDb())),
  "Interview scheduled 🗓️");
}

export async function updateInterviewNotesAction(fd: FormData) {
  const appId = int(fd, "applicationId");
  return act(`/hunt/${appId}`, async () => updateInterviewNotes(await getDb(), int(fd, "id"), { prepNotes: str(fd, "prepNotes"), debrief: str(fd, "debrief") }), "Notes saved");
}

export async function addContactAction(fd: FormData) {
  return act(back(fd, "/hunt"), async () =>
    addContact(await getDb(), { name: str(fd, "name"), company: str(fd, "company"), role: str(fd, "role"), email: str(fd, "email"), linkedin: str(fd, "linkedin"), notes: str(fd, "notes") }),
  "Contact saved 🤝");
}

export async function addResumeAction(fd: FormData) {
  return act(back(fd, "/hunt"), async () => addResumeVersion(await getDb(), { name: str(fd, "name"), notes: str(fd, "notes") }), "Resume version added 📄");
}

export async function addNetworkingAction(fd: FormData) {
  return act("/hunt", async () =>
    addNetworkingEvent(await getDb(), {
      name: str(fd, "name"),
      eventDate: date(fd, "eventDate"),
      location: str(fd, "location"),
      durationSec: str(fd, "duration") ? duration(fd, "duration") : 0,
      peopleMet: str(fd, "peopleMet"),
      notes: str(fd, "notes"),
    }),
  "Event logged 🥂");
}

export async function logBlockDoneAction(fd: FormData) {
  return act(back(fd, "/"), async () => logBlockAsDone(await getDb(), int(fd, "id"), date(fd, "date")), "Logged! Look at you go 🌟");
}

export async function addBlockAction(fd: FormData) {
  const days = fd.getAll("weekday").map(Number);
  return act("/hunt", async () =>
    addBlock(await getDb(), { title: str(fd, "title"), weekdays: days, startTime: str(fd, "startTime"), durationMin: Math.round(duration(fd, "duration") / 60), workspaceId: int(fd, "workspaceId"), activity: str(fd, "activity") }),
  "Block added 🗓️");
}

export async function toggleBlockAction(fd: FormData) {
  return act("/hunt", async () => setBlockActive(await getDb(), int(fd, "id"), str(fd, "active") === "1"), "Updated");
}

export async function deleteBlockAction(fd: FormData) {
  return act("/hunt", async () => {
    const db = await getDb();
    const b = (await listBlocks(db)).find((x) => x.id === int(fd, "id"));
    if (b?.calendarEventId) await deleteCalendarEvent(db, b.calendarEventId).catch(() => undefined);
    await deleteBlock(db, int(fd, "id"));
  }, "Block removed");
}

export async function syncBlockToGoogleAction(fd: FormData) {
  return act("/hunt", async () => {
    const db = await getDb();
    const b = (await listBlocks(db)).find((x) => x.id === int(fd, "id"));
    if (!b) throw new UserError("Block not found");
    if (b.calendarEventId) throw new UserError("Already on your Google Calendar.");
    await setCalendarEventId(db, b.id, await createCalendarEvent(db, b, await today(db)));
  }, "Added to Google Calendar 📆");
}

/* ------------------------------ settings ------------------------------ */

const BALANCE_FIELDS = ["tax", "regular", "spending"] as const;

export async function saveBalanceAction(fd: FormData) {
  const field = BALANCE_FIELDS.find((f) => f === str(fd, "field"));
  if (!field) throw new UserError("Unknown card");
  // The typed number is what you have right now. Blank leaves it alone.
  const typed = optMoney(fd, "amount");
  return act(
    back(fd, "/money"),
    async () => {
      if (typed === null) return;
      const db = await getDb();
      await setBalance(db, field, typed, await today(db));
    },
    "Saved 🐷",
  );
}

export async function resetMoneyAction(fd: FormData) {
  if (str(fd, "confirm") !== "RESET") throw new UserError('Type RESET to confirm');
  return act(
    "/settings",
    async () => {
      const db = await getDb();
      await resetMoney(db, await today(db));
    },
    "Money reset to $0 🐷",
  );
}

export async function saveSettingsAction(fd: FormData) {
  return act("/settings", async () =>
    updateSettings(await getDb(), {
      personName: str(fd, "personName"),
      timezone: str(fd, "timezone"),
      billTo: str(fd, "billTo"),
      businessName: str(fd, "businessName"),
      paymentTerms: str(fd, "paymentTerms"),
      invoiceFooter: str(fd, "invoiceFooter"),
      savingsMin: Number(str(fd, "savingsMin")) / 100,
      savingsMax: Number(str(fd, "savingsMax")) / 100,
      taxFloor: Number(str(fd, "taxFloor")) / 100,
      weeklyApplicationsGoal: int(fd, "weeklyApplicationsGoal"),
      weeklyJobhuntHoursGoal: Number(str(fd, "weeklyJobhuntHoursGoal")),
      roundMinutes: int(fd, "roundMinutes"),
      sheetTarget: str(fd, "sheetTarget") === "google" ? "google" : "sandbox",
      sheetId: str(fd, "sheetId"),
    }),
  "Settings saved ⚙️");
}

export async function saveWorkspaceAction(fd: FormData) {
  return act("/settings", async () => updateWorkspace(await getDb(), int(fd, "id"), { name: str(fd, "name"), defaultRateCents: money(fd, "rate") }), "Workspace saved");
}

export async function disconnectGoogleAction() {
  return act("/settings", async () => {
    const db = await getDb();
    await disconnect(db);
    if ((await getSettings(db)).sheetTarget === "google") await updateSettings(db, { sheetTarget: "sandbox" });
  }, "Google disconnected. Back to the safe sandbox sheet.");
}
