import { getDb } from "@/lib/db/client";
import { formatUSD } from "@/lib/domain/money";
import { SubmitButton } from "@/components/client";
import { Card, Empty, PageHead, Pill, Toast } from "@/components/ui";
import { getSheetsClient } from "@/lib/integrations/google";
import { effectiveRate, listProjects, listWorkspaces } from "@/lib/services/workspaces";
import { one, type Search } from "@/lib/web";
import { createProjectAction, updateProjectAction } from "../actions";
import { withIcons } from "@/components/Sticker";

export const dynamic = "force-dynamic";
export const metadata = { title: "Projects" };

export default async function ProjectsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const db = await getDb();
  const workspaces = (await listWorkspaces(db)).filter((w) => w.kind !== "personal" && w.kind !== "jobhunt");
  const projects = await listProjects(db, { includeDone: true });
  let tabs: string[] = [];
  let tabNote = "";
  try {
    tabs = await (await getSheetsClient(db)).listTabs();
  } catch (e) {
    tabNote = e instanceof Error ? e.message : "Could not read the sheet's tabs.";
  }

  return (
    <>
      <Toast ok={one(sp.ok)} error={one(sp.e)} />
      <PageHead title="🗂️ Projects" sub="Each project can point at a tab in the Inc hour-log sheet so syncing and invoicing just work." />
      {tabNote && <div className="callout" style={{ marginBottom: 18 }}>{tabNote} You can still type a tab name by hand.</div>}
      <datalist id="tabs">{tabs.map((t) => <option key={t} value={t} />)}</datalist>

      <div className="grid cols-2">
        <div className="stack">
          {workspaces.map((w) => {
            const list = projects.filter((p) => p.workspaceId === w.id);
            return (
              <Card key={w.id} tone="sky">
                <h2>{withIcons(w.emoji)} {w.name} <Pill tone="butter">{formatUSD(w.defaultRateCents)}/hr default</Pill></h2>
                {list.length === 0 ? <Empty emoji="🫧">No projects yet.</Empty> : (
                  <ul className="list">
                    {list.map((p) => (
                      <li key={p.id} className="item" style={{ flexWrap: "wrap" }}>
                        <div className="grow">
                          <b>{p.name}</b>
                          <small>{formatUSD(effectiveRate(p, w))}/hr · {p.sheetTab ? `sheet: ${p.sheetTab}` : "no sheet tab"}{p.status !== "active" ? ` · ${p.status}` : ""}</small>
                        </div>
                        <details style={{ width: "100%" }}>
                          <summary className="btn sm ghost">edit</summary>
                          <form action={updateProjectAction} className="form" style={{ marginTop: 10 }}>
                            <input type="hidden" name="id" value={p.id} />
                            <div className="fields">
                              <label className="field"><span>Name on invoice</span><input name="invoiceLabel" defaultValue={p.invoiceLabel} required /></label>
                              <label className="field"><span>Rate $/hr (blank = default)</span><input name="rate" defaultValue={p.rateCents !== null ? (p.rateCents / 100).toFixed(2) : ""} inputMode="decimal" /></label>
                              <label className="field"><span>Sheet tab</span><input name="sheetTab" list="tabs" defaultValue={p.sheetTab ?? ""} /></label>
                              <label className="field"><span>Sheet layout</span>
                                <select name="sheetLayout" defaultValue={p.sheetLayout}><option value="standard">Date · Person · Hours · Activity · Notes</option><option value="with-project">… with a Project column</option></select>
                              </label>
                              <label className="field"><span>Project column value</span><input name="sheetProjectValue" defaultValue={p.sheetProjectValue ?? ""} /></label>
                              <label className="field"><span>Status</span>
                                <select name="status" defaultValue={p.status}><option value="active">Active</option><option value="paused">Paused</option><option value="done">Done</option></select>
                              </label>
                            </div>
                            <div><SubmitButton className="btn sm mint">Save</SubmitButton></div>
                          </form>
                        </details>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            );
          })}
        </div>

        <Card tone="butter">
          <h2>New project</h2>
          <form action={createProjectAction} className="form">
            <div className="fields">
              <label className="field"><span>Workspace</span>
                <select name="workspaceId">{workspaces.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select>
              </label>
              <label className="field"><span>Name</span><input name="name" required maxLength={80} /></label>
              <label className="field"><span>Name on invoice</span><input name="invoiceLabel" maxLength={80} placeholder="same as name" /></label>
              <label className="field"><span>Billing</span>
                <select name="billingType"><option value="hourly">Hourly</option><option value="fixed">Fixed price</option></select>
              </label>
              <label className="field"><span>Rate $/hr (blank = default)</span><input name="rate" inputMode="decimal" /></label>
              <label className="field"><span>Fixed price $</span><input name="fixedPrice" inputMode="decimal" /></label>
            </div>
            <h3>Sheet mapping (optional)</h3>
            <div className="fields">
              <label className="field"><span>Sheet tab</span><input name="sheetTab" list="tabs" /></label>
              <label className="field"><span>Layout</span>
                <select name="sheetLayout"><option value="standard">Date · Person · Hours · Activity · Notes</option><option value="with-project">… with a Project column</option></select>
              </label>
              <label className="field"><span>Project column value</span><input name="sheetProjectValue" /></label>
            </div>
            <div><SubmitButton className="btn pink">Create project</SubmitButton></div>
          </form>
        </Card>
      </div>
    </>
  );
}
