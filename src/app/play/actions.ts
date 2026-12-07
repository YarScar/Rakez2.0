"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db/client";
import { finishSession, type SessionInput, type SessionResult } from "@/lib/services/play";
import { friendlyError } from "@/lib/web";

export type FinishResponse = { ok: true; result: SessionResult } | { ok: false; error: string };

/** Called by the games when a run ends. Saves it and (if points were earned) draws a cat. */
export async function finishPlayAction(input: SessionInput): Promise<FinishResponse> {
  try {
    const result = await finishSession(await getDb(), input);
    revalidatePath("/play");
    revalidatePath("/");
    return { ok: true, result };
  } catch (err) {
    return { ok: false, error: friendlyError(err) };
  }
}
