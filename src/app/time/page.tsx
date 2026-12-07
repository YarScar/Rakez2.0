import Link from "next/link";
import { getDb } from "@/lib/db/client";
import { addDays, endOfWeek, formatLongDate, isIsoDate, monthBounds, monthLabel, monthOf, startOfWeek, formatShortDate } from "@/lib/domain/dates";
import { formatHMM } from "@/lib/domain/duration";
import { CopyButton, ProjectPicker, SubmitButton } from "@/components/client";
import { Card, Empty, PageHead, Pill, Toast } from "@/components/ui";
import { getSettings, today as todayFor } from "@/lib/services/settings";
import { ACTIVITIES, JOBHUNT_ACTIVITIES, copyPasteBlock, listEntries, secondsByActivity, secondsByProject, secondsByWorkspace } from "@/lib/services/time";
import { listProjects, listWorkspaces } from "@/lib/services/workspaces";
import { one, type Search } from "@/lib/web";
import { addEntryAction, deleteEntryAction, updateEntryAction } from "../actions";
import { Sticker, withIcons } from "@/components/Sticker";

export const dynamic = "force-dynamic";
export const metadata = { title: "Time" };

export default async function TimePage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const db = await getDb();
  const today = await todayFor(db);
  const range = one(sp.range) === "month" ? "month" : "week";
  const anchorRaw = one(sp.d);
  const anchor = anchorRaw && isIsoDate(anchorRaw) ? anchorRaw : today;
  const from = range === "week" ? startOfWeek(anchor) : monthBounds(monthOf(anchor)).start;
  const to = range === "week" ? endOfWeek(anchor) : monthBounds(monthOf(anchor)).end;
  const prev = addDays(from, -1);
  const next = addDays(to, 1);
  const title = range === "week" ? `${formatShortDate(from)} – ${formatShortDate(to)}` : monthLabel(monthOf(anchor));
  const q = (d: string) => `/time?range=${range}&d=${d}`;

  const workspaces = await listWorkspaces(db);
  const projects = await listProjects(db);
  const wsById = new Map(workspaces.map((w) => [w.id, w]));
  const entries = await listEntries(db, { from, to });
  const totalSec = entries.reduce((s, e) => s + e.durationSec, 0);
  const byWs = (await secondsByWorkspace(db, from, to)).filter((r) => r.seconds > 0);
  const byProject = await secondsByProject(db, from, to);
  const byActivity = await secondsByActivity(db, from, to);
  const job2 = workspaces.find((w) => w.kind === "job2");
  const block = job2 ? await copyPasteBlock(db, job2.id, from, to) : "";
  const settings = await getSettings(db);

  const grouped = new Map<string, typeof entries>();
  for (const e of entries) grouped.set(e.workDate, [...(grouped.get(e.workDate) ?? []), e]);
  const here = `/time?range=${range}&d=${anchor}`;

  return (
    <>
      <Toast ok={one(sp.ok)} error={one(sp.e)} />
      <PageHead title="⏱️ Time" sub={`${title} · ${formatHMM(totalSec)} logged`}>
        <Link className="btn sm" href={q(prev)}><Sticker name="back" /><span className="sr-only">Previous</span></Link>
        <Link className={`btn sm ${range === "week" ? "pink" : "ghost"}`} href={`/time?range=week&d=${anchor}`}>Week</Link>
        <Link className={`btn sm ${range === "month" ? "pink" : "ghost"}`} href={`/time?range=month&d=${anchor}`}>Month</Link>
        <Link className="btn sm" href={q(next)}><Sticker name="arrow" /><span className="sr-only">Next</span></Link>
      </PageHead>

      <div className="grid side-by">
        <div className="stack">
          <Card tone="butter">
            <h2>Log time</h2>
            <form action={addEntryAction} className="form">
              <input type="hidden" name="back" value={here} />
              <div className="fields">
                <ProjectPicker workspaces={workspaces} projects={projects} defaultWorkspaceId={workspaces[0]?.id} />
                <label className="field"><span>Activity</span><input name="activity" list="act-list" required defaultValue="Development" /></label>
                <label className="field"><span>Date</span><input type="date" name="workDate" defaultValue={today} required /></label>
                <label className="field"><span>How long?</span><input name="duration" placeholder="1:30 or 1.5 or 90m" required /></label>
              </div>
              <div className="fields">
                <label className="field"><span>Notes</span><input name="notes" maxLength={1000} placeholder="what did you do?" /></label>
                <label className="field"><span>Invoice tag (optional)</span><input name="tag" maxLength={60} placeholder="e.g. Figma Facilitation" /></label>
              </div>
              <datalist id="act-list">{[...ACTIVITIES, ...JOBHUNT_ACTIVITIES].map((a) => <option key={a} value={a} />)}</datalist>
              <div><SubmitButton className="btn pink">Save entry</SubmitButton></div>
            </form>
          </Card>

          {entries.length === 0 ? (
            <Card><Empty emoji="🕰️">No time logged in this range yet.</Empty></Card>
          ) : (
            [...grouped.entries()].map(([day, list]) => (
              <div key={day}>
                <div className="day-head"><span>{formatLongDate(day)}</span><span className="num">{formatHMM(list.reduce((s, e) => s + e.durationSec, 0))}</span></div>
                <ul className="list">
                  {list.map((e) => {
                    const w = wsById.get(e.workspaceId);
                    const locked = Boolean(e.sheetPushedAt);
                    return (
                      <li className="item" key={e.id} style={{ flexWrap: "wrap" }}>
                        <span className="dot" style={{ background: w?.color }} title={w?.name} />
                        <div className="grow">
                          <b>{e.activity}{e.tag ? ` – ${e.tag}` : ""}</b>
                          <small>{withIcons(w?.emoji)} {e.projectName ?? w?.name}{e.notes ? ` · ${e.notes}` : ""}</small>
                        </div>
                        {locked && <Pill tone="mint">in sheet</Pill>}
                        {e.invoiceId !== null && <Pill tone="peach">invoiced</Pill>}
                        <b className="num">{formatHMM(e.durationSec)}</b>
                        {!locked && (
                          <details>
                            <summary className="btn sm ghost">edit</summary>
                            <form action={updateEntryAction} className="form" style={{ marginTop: 10, minWidth: 260 }}>
                              <input type="hidden" name="id" value={e.id} />
                              <input type="hidden" name="back" value={here} />
                              <div className="fields">
                                <label className="field"><span>Activity</span><input name="activity" defaultValue={e.activity} required /></label>
                                <label className="field"><span>Date</span><input type="date" name="workDate" defaultValue={e.workDate} required /></label>
                                <label className="field"><span>How long?</span><input name="duration" defaultValue={formatHMM(e.durationSec)} required /></label>
                              </div>
                              <label className="field"><span>Notes</span><input name="notes" defaultValue={e.notes} maxLength={1000} /></label>
                              <label className="field"><span>Invoice tag</span><input name="tag" defaultValue={e.tag ?? ""} maxLength={60} /></label>
                              <div className="row"><SubmitButton className="btn sm mint">Save</SubmitButton></div>
                            </form>
                            <form action={deleteEntryAction} style={{ marginTop: 8 }}>
                              <input type="hidden" name="id" value={e.id} />
                              <input type="hidden" name="back" value={here} />
                              <SubmitButton className="btn sm danger">Delete</SubmitButton>
                            </form>
                          </details>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))
          )}
        </div>

        <div className="stack">
          <Card tone="sky">
            <h2>Where it went</h2>
            {totalSec === 0 ? <p className="muted">Nothing yet.</p> : (
              <div className="stack">
                {byWs.map((r) => (
                  <div key={r.key}>
                    <div className="row between"><b>{withIcons(wsById.get(Number(r.key))?.emoji)} {r.label}</b><span className="num">{formatHMM(r.seconds)}</span></div>
                    <div className="bar"><i style={{ width: `${(r.seconds / totalSec) * 100}%`, background: wsById.get(Number(r.key))?.color }} /></div>
                  </div>
                ))}
              </div>
            )}
          </Card>
          <Card tone="lav">
            <h2>By project</h2>
            <ul className="list">
              {byProject.map((r) => (<li className="row between" key={String(r.key)}><span>{r.label}</span><b className="num">{formatHMM(r.seconds)}</b></li>))}
              {byProject.length === 0 && <li className="muted">—</li>}
            </ul>
          </Card>
          <Card tone="peach">
            <h2>By activity</h2>
            <ul className="list">
              {byActivity.map((r) => (<li className="row between" key={String(r.key)}><span>{r.label}</span><b className="num">{formatHMM(r.seconds)}</b></li>))}
              {byActivity.length === 0 && <li className="muted">—</li>}
            </ul>
          </Card>
          {job2 && (
            <Card tone="pink">
              <h2>{job2.name}: copy &amp; paste</h2>
              <p className="muted tiny">Tab-separated: date, hours, category, notes. Paste straight into your sheet (as {settings.personName}).</p>
              {block ? (
                <>
                  <textarea readOnly rows={5} value={block} aria-label="Rows to paste" style={{ fontFamily: "ui-monospace, monospace", fontSize: ".85rem" }} />
                  <div style={{ marginTop: 8 }}><CopyButton text={block} label="Copy rows" /></div>
                </>
              ) : (<p className="muted">No hours for this job in this range.</p>)}
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
