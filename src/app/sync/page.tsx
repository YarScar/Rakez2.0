import Link from "next/link";
import { getDb } from "@/lib/db/client";
import { formatLongDate, isIsoDate, monthBounds, monthOf } from "@/lib/domain/dates";
import { formatHMM } from "@/lib/domain/duration";
import { DayToggle, SubmitButton } from "@/components/client";
import { Card, Empty, PageHead, Pill, Toast } from "@/components/ui";
import { getSheetsClient } from "@/lib/integrations/google";
import { getSettings, today as todayFor } from "@/lib/services/settings";
import { countUnmapped, listPushLog, previewPush, type PushPreview } from "@/lib/services/sync";
import { one, type Search } from "@/lib/web";
import { confirmPushAction } from "../actions";
import { Sticker } from "@/components/Sticker";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sheet sync" };

export default async function SyncPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const db = await getDb();
  const settings = await getSettings(db);
  const today = await todayFor(db);
  const fromQ = one(sp.from);
  const toQ = one(sp.to);
  const bounds = monthBounds(monthOf(today));
  const from = fromQ && isIsoDate(fromQ) ? fromQ : bounds.start;
  const to = toQ && isIsoDate(toQ) ? toQ : bounds.end;

  let preview: PushPreview | null = null;
  let problem = "";
  let practice: { tab: string; rows: string[][] }[] = [];
  try {
    const client = await getSheetsClient(db);
    preview = await previewPush(db, client, { from, to });
    if (client.kind === "sandbox") {
      for (const tab of await client.listTabs()) {
        const rows = (await client.readValues(tab)).slice(1).filter((r) => r.length > 0);
        if (rows.length) practice.push({ tab, rows });
      }
    }
  } catch (e) {
    problem = e instanceof Error ? e.message : "Could not reach the sheet.";
    practice = [];
  }

  const byDay = new Map<string, NonNullable<typeof preview>["rows"]>();
  for (const r of preview?.rows ?? []) byDay.set(r.workDate, [...(byDay.get(r.workDate) ?? []), r]);
  const unmapped = await countUnmapped(db);
  const log = await listPushLog(db, 6);
  const here = `/sync?from=${from}&to=${to}`;

  return (
    <>
      <Toast ok={one(sp.ok)} error={one(sp.e)} />
      <PageHead title="📮 Sheet sync" sub="Review exactly what will be added to the Inc hour log. Nothing is written until you confirm.">
        <Pill tone={settings.sheetTarget === "google" ? "pink" : "mint"}>{settings.sheetTarget === "google" ? "LIVE Google sheet" : "Practice sheet (safe)"}</Pill>
      </PageHead>

      {settings.sheetTarget === "sandbox" && (
        <div className="callout" style={{ marginBottom: 20 }}>
          <Sticker name="bear" /> You&apos;re in <b>practice mode</b>: confirming writes to a private copy stored in Nook, not your real Launchpad workbook. When you&apos;re happy,
          switch to the live sheet in <Link href="/settings">Settings</Link>.
        </div>
      )}
      {problem && <div className="toast err" role="alert"><Sticker name="bubbles" /> {problem}</div>}
      {unmapped > 0 && <div className="callout" style={{ marginBottom: 20 }}><Sticker name="puzzle" /> {unmapped} Inc {unmapped === 1 ? "entry isn't" : "entries aren't"} linked to a sheet tab. <Link href="/projects">Map their projects</Link> to include them.</div>}

      <Card tone="butter" style={{ marginBottom: 22 }}>
        <form className="row" action="/sync" method="get">
          <label className="field"><span>From</span><input type="date" name="from" defaultValue={from} /></label>
          <label className="field"><span>To</span><input type="date" name="to" defaultValue={to} /></label>
          <div style={{ alignSelf: "end" }}><button className="btn sm">Show</button></div>
        </form>
      </Card>

      {preview && preview.rows.length === 0 && <Card><Empty emoji="📭">Everything in this range is already in the sheet. Lovely.</Empty></Card>}

      {preview && preview.rows.length > 0 && (
        <form action={confirmPushAction} className="stack">
          <input type="hidden" name="back" value={here} />
          <div className="row between">
            <span><b>{preview.willWrite}</b> new row{preview.willWrite === 1 ? "" : "s"} for <b>{preview.person}</b>{preview.duplicates > 0 ? ` · ${preview.duplicates} already there` : ""}</span>
            <SubmitButton className="btn pink" pendingText="Sending…"><Sticker name="mailbox" /> Send checked days</SubmitButton>
          </div>
          {[...byDay.entries()].map(([day, rows]) => (
            <Card key={day} tone="sky">
              <div className="row between" style={{ marginBottom: 8 }}>
                <DayToggle day={formatLongDate(day)} ids={rows.map((r) => r.entryId)} />
                <b className="num">{formatHMM(rows.reduce((s, r) => s + r.durationSec, 0))}</b>
              </div>
              <div className="table-wrap">
                <table>
                  <thead><tr><th></th><th>Tab · row</th><th>Cells that will be written</th></tr></thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.entryId} className={r.duplicateOfRow ? "dim" : undefined}>
                        <td><input id={`entry-${r.entryId}`} type="checkbox" name="entryId" value={r.entryId} defaultChecked aria-label={`Send ${r.activity} on ${day}`} /></td>
                        <td><b>{r.tab}</b><br /><small>{r.duplicateOfRow ? `already in row ${r.duplicateOfRow}` : `row ${r.rowNumber}`}</small></td>
                        <td className="num">{r.values.join("  ·  ")}{r.duplicateOfRow ? <><br /><small>will just be marked done</small></> : null}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          ))}
        </form>
      )}

      <div className="grid cols-2" style={{ marginTop: 26 }}>
        <Card tone="lav">
          <h2>Recent sends</h2>
          {log.length === 0 ? <p className="muted">Nothing sent yet.</p> : (
            <ul className="list">
              {log.map((l) => (
                <li className="row between" key={l.id}>
                  <span>{new Date(l.createdAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: settings.timezone })}</span>
                  <span><Pill tone={l.target === "google" ? "pink" : "mint"}>{l.target}</Pill> {l.rowCount} row{l.rowCount === 1 ? "" : "s"}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        {practice.length > 0 && (
          <Card tone="mint">
            <h2>Practice sheet peek</h2>
            {practice.map((p) => (
              <details key={p.tab}>
                <summary>{p.tab} ({p.rows.length})</summary>
                <div className="table-wrap" style={{ marginTop: 8 }}>
                  <table><tbody>{p.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody></table>
                </div>
              </details>
            ))}
          </Card>
        )}
      </div>
    </>
  );
}
