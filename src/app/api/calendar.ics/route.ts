import { getDb } from "@/lib/db/client";
import { blocksToIcs } from "@/lib/domain/ics";
import { listBlocks } from "@/lib/services/blocks";
import { getSettings, today } from "@/lib/services/settings";

export const dynamic = "force-dynamic";

export async function GET() {
  const db = await getDb();
  const blocks = await listBlocks(db, { activeOnly: true });
  const ics = blocksToIcs(blocks, { timeZone: (await getSettings(db)).timezone, from: await today(db), calName: "Nook · job hunt blocks" });
  return new Response(ics, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'attachment; filename="nook-blocks.ics"',
      "Cache-Control": "no-store",
    },
  });
}
