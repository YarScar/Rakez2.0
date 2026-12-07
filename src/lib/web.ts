import { ZodError } from "zod";
import { parseDuration } from "@/lib/domain/duration";
import { toCents } from "@/lib/domain/money";
import { isIsoDate } from "@/lib/domain/dates";
import { PushSafetyError } from "@/lib/domain/sheets";
import { IntegrationError } from "@/lib/integrations/google";
import { InvoiceError } from "@/lib/services/invoices";
import { DuplicateTransactionError } from "@/lib/services/money";
import { LockedEntryError } from "@/lib/services/time";

/** Helpers shared by pages and server actions: form parsing, friendly errors, query-string notices. */

export type Search = Record<string, string | string[] | undefined>;

export function one(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

export function str(fd: FormData, key: string): string {
  const v = fd.get(key);
  return typeof v === "string" ? v.trim() : "";
}

export function optStr(fd: FormData, key: string): string | null {
  const v = str(fd, key);
  return v === "" ? null : v;
}

export function int(fd: FormData, key: string): number {
  const n = Number(str(fd, key));
  if (!Number.isInteger(n)) throw new UserError(`"${key}" needs a whole number`);
  return n;
}

export function optInt(fd: FormData, key: string): number | null {
  const v = str(fd, key);
  return v === "" ? null : int(fd, key);
}

export function idList(fd: FormData, key: string): number[] {
  return fd
    .getAll(key)
    .map((v) => Number(v))
    .filter((n) => Number.isInteger(n) && n > 0);
}

export function money(fd: FormData, key: string): number {
  const v = str(fd, key);
  if (v === "") throw new UserError("Enter an amount");
  try {
    return toCents(v);
  } catch {
    throw new UserError("That does not look like an amount of money");
  }
}

export function optMoney(fd: FormData, key: string): number | null {
  return str(fd, key) === "" ? null : money(fd, key);
}

export function duration(fd: FormData, key: string): number {
  const sec = parseDuration(str(fd, key));
  if (sec === null) throw new UserError('Try a duration like "1:30", "1.5" or "90m"');
  return sec;
}

export function date(fd: FormData, key: string): string {
  const v = str(fd, key);
  if (!isIsoDate(v)) throw new UserError("Pick a valid date");
  return v;
}

export function optDate(fd: FormData, key: string): string | null {
  return str(fd, key) === "" ? null : date(fd, key);
}

/** An error whose message is safe and kind enough to show as-is. */
export class UserError extends Error {}

const SAFE_ERRORS = [LockedEntryError, InvoiceError, PushSafetyError, IntegrationError, DuplicateTransactionError, UserError];

export function friendlyError(err: unknown): string {
  if (err instanceof ZodError) return err.issues[0]?.message ?? "Please check the form";
  if (err instanceof Error) {
    if (SAFE_ERRORS.some((E) => err instanceof E)) return err.message;
    if (/UNIQUE constraint failed/.test(err.message)) return "That already exists";
    if (/FOREIGN KEY constraint failed/.test(err.message)) return "That is still in use by something else";
    if (/not found/i.test(err.message) && err.message.length < 60) return err.message;
    if (/different workspace/i.test(err.message)) return err.message;
    if (/refusing to overwrite/i.test(err.message)) return "Someone just added a row to the sheet. Preview again so nothing gets overwritten.";
  }
  console.error(err);
  return "Something went wrong. Nothing was changed.";
}

export function withNotice(path: string, notice: { ok?: string; e?: string }): string {
  const url = new URL(path, "http://nook.local");
  if (notice.ok) url.searchParams.set("ok", notice.ok);
  if (notice.e) url.searchParams.set("e", notice.e);
  return url.pathname + url.search;
}
