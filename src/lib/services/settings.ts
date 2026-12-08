import { z } from "zod";
import type { DB } from "@/lib/db/client";
import { todayIn } from "@/lib/domain/dates";

export interface AppSettings {
  personName: string;
  timezone: string;
  billTo: string;
  businessName: string;
  paymentTerms: string;
  invoiceFooter: string;
  savingsMin: number;
  savingsMax: number;
  savingsPlan: number;
  /** Never suggest setting aside less than this share of self-employed income (0.25 = 25%). */
  taxFloor: number;
    /** Day the starting balances below were entered; income and spending after it moves the balances. "" = not set up yet. */
  balanceStartDate: string;
  balanceStartTaxCents: number;
  /** Regular savings = total savings minus the tax money. */
  balanceStartRegularCents: number;
  balanceStartSpendingCents: number;
  weeklyApplicationsGoal: number;
  weeklyJobhuntHoursGoal: number;
  sheetTarget: "sandbox" | "google";
  sheetId: string;
  roundMinutes: number;
}

const KEYS = {
  personName: "person_name",
  timezone: "timezone",
  billTo: "bill_to",
  businessName: "business_name",
  paymentTerms: "payment_terms",
  invoiceFooter: "invoice_footer",
  savingsMin: "savings_min",
  savingsMax: "savings_max",
  savingsPlan: "savings_plan",
  taxFloor: "tax_floor",
  balanceStartDate: "balance_start_date",
  balanceStartTaxCents: "balance_start_tax_cents",
  balanceStartRegularCents: "balance_start_regular_cents",
  balanceStartSpendingCents: "balance_start_spending_cents",
  weeklyApplicationsGoal: "weekly_applications_goal",
  weeklyJobhuntHoursGoal: "weekly_jobhunt_hours_goal",
  sheetTarget: "sheet_target",
  sheetId: "sheet_id",
  roundMinutes: "round_minutes",
} as const satisfies Record<keyof AppSettings, string>;

async function raw(db: DB): Promise<Map<string, string>> {
  const rows = (await db.prepare("SELECT key, value FROM settings").all()) as { key: string; value: string }[];
  return new Map(rows.map((r) => [r.key, r.value]));
}

export async function getSettings(db: DB): Promise<AppSettings> {
  const m = await raw(db);
  const str = (k: keyof AppSettings, fallback = "") => m.get(KEYS[k]) ?? fallback;
  const num = (k: keyof AppSettings, fallback: number) => {
    const n = Number(m.get(KEYS[k]));
    return Number.isFinite(n) ? n : fallback;
  };
  return {
    personName: str("personName", "Me"),
    timezone: str("timezone", "America/New_York"),
    billTo: str("billTo"),
    businessName: str("businessName"),
    paymentTerms: str("paymentTerms"),
    invoiceFooter: str("invoiceFooter", "Thank you for your business!"),
    savingsMin: num("savingsMin", 0.7),
    savingsMax: num("savingsMax", 0.8),
    savingsPlan: num("savingsPlan", 0.75),
    taxFloor: num("taxFloor", 0.25),
    balanceStartDate: str("balanceStartDate"),
    balanceStartTaxCents: num("balanceStartTaxCents", 0),
    balanceStartRegularCents: num("balanceStartRegularCents", 0),
    balanceStartSpendingCents: num("balanceStartSpendingCents", 0),
    weeklyApplicationsGoal: num("weeklyApplicationsGoal", 5),
    weeklyJobhuntHoursGoal: num("weeklyJobhuntHoursGoal", 4),
    sheetTarget: str("sheetTarget", "sandbox") === "google" ? "google" : "sandbox",
    sheetId: str("sheetId"),
    roundMinutes: num("roundMinutes", 0),
  };
}

export const settingsSchema = z
  .object({
    personName: z.string().trim().min(1).max(60),
    timezone: z.string().refine((tz) => {
      try {
        new Intl.DateTimeFormat("en-US", { timeZone: tz });
        return true;
      } catch {
        return false;
      }
    }, "Unknown time zone"),
    billTo: z.string().trim().max(500),
    businessName: z.string().trim().max(120),
    paymentTerms: z.string().trim().max(300),
    invoiceFooter: z.string().trim().max(200),
    savingsMin: z.number().min(0).max(1),
    savingsMax: z.number().min(0).max(1),
    savingsPlan: z.number().min(0).max(1),
    taxFloor: z.number().min(0).max(0.6),
    balanceStartDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).or(z.literal("")),
    balanceStartTaxCents: z.number().int().min(-100_000_000_00).max(100_000_000_00),
    balanceStartRegularCents: z.number().int().min(-100_000_000_00).max(100_000_000_00),
    balanceStartSpendingCents: z.number().int().min(-100_000_000_00).max(100_000_000_00),
    weeklyApplicationsGoal: z.number().int().min(0).max(200),
    weeklyJobhuntHoursGoal: z.number().min(0).max(80),
    sheetTarget: z.enum(["sandbox", "google"]),
    sheetId: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9_-]{20,100}$/, "That does not look like a Google Sheet ID")
      .or(z.literal("")),
    roundMinutes: z.number().int().refine((n) => [0, 5, 6, 10, 15, 30].includes(n), "Pick 0, 5, 6, 10, 15 or 30"),
  })
  .partial()
  .refine((v) => v.savingsMin === undefined || v.savingsMax === undefined || v.savingsMin <= v.savingsMax, {
    message: "Savings minimum must not exceed the maximum",
  });

export type SettingsPatch = z.infer<typeof settingsSchema>;

export async function updateSettings(db: DB, patch: unknown): Promise<AppSettings> {
  const parsed = settingsSchema.parse(patch);
  const up = db.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value");
  await db.transaction(async () => {
    for (const [k, v] of Object.entries(parsed)) {
      if (v === undefined) continue;
      await up.run(KEYS[k as keyof AppSettings], String(v));
    }
  })();
  const s = await getSettings(db);
  if (s.savingsPlan < s.savingsMin || s.savingsPlan > s.savingsMax) {
    // keep the planning point inside the range
    const mid = Math.round(((s.savingsMin + s.savingsMax) / 2) * 100) / 100;
    await up.run(KEYS.savingsPlan, String(mid));
  }
  return await getSettings(db);
}

export async function today(db: DB, now: Date = new Date()): Promise<string> {
  return todayIn((await getSettings(db)).timezone, now);
}
