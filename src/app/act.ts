import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { friendlyError, withNotice } from "@/lib/web";

/**
 * Run a mutation and send the user back to `path` with a kind notice.
 * redirect() throws, so it must happen outside the try/catch.
 */
export async function act(path: string, fn: () => unknown | Promise<unknown>, ok: string | (() => string)): Promise<never> {
  let notice: { ok?: string; e?: string } = {};
  try {
    await fn();
    notice = { ok: typeof ok === "function" ? ok() : ok };
  } catch (err) {
    notice = { e: friendlyError(err) };
  }
  revalidatePath("/", "layout");
  return redirect(withNotice(path, notice));
}
