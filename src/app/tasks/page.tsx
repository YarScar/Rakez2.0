import Link from "next/link";
import { getDb } from "@/lib/db/client";
import { formatShortDate } from "@/lib/domain/dates";
import { ProjectPicker, SubmitButton } from "@/components/client";
import { Card, Empty, PageHead, Pill, Toast } from "@/components/ui";
import { today as todayFor } from "@/lib/services/settings";
import { listTasks, type Task } from "@/lib/services/tasks";
import { listProjects, listWorkspaces } from "@/lib/services/workspaces";
import { one, type Search } from "@/lib/web";
import { addTaskAction, deleteTaskAction, setTaskStatusAction } from "../actions";
import { Sticker, withIcons } from "@/components/Sticker";

export const dynamic = "force-dynamic";
export const metadata = { title: "Tasks" };

const PRIORITY = { 1: "high", 2: "normal", 3: "low" } as const;

export default async function TasksPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const db = await getDb();
  const today = await todayFor(db);
  const workspaces = await listWorkspaces(db);
  const projects = await listProjects(db);
  const filterSlug = one(sp.ws);
  const filter = workspaces.find((w) => w.slug === filterSlug);
  const wsById = new Map(workspaces.map((w) => [w.id, w]));
  const pById = new Map(projects.map((p) => [p.id, p]));
  const all = await listTasks(db, { workspaceId: filter?.id, includeDone: true });
  const lanes: { key: Task["status"]; title: string; tone: "pink" | "sky" | "mint"; items: Task[] }[] = [
    { key: "todo", title: "🌱 To do", tone: "pink", items: all.filter((t) => t.status === "todo") },
    { key: "doing", title: "🔥 Doing", tone: "sky", items: all.filter((t) => t.status === "doing") },
    { key: "done", title: "🎉 Done", tone: "mint", items: all.filter((t) => t.status === "done").sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? "")).slice(0, 8) },
  ];
  const here = filter ? `/tasks?ws=${filter.slug}` : "/tasks";

  return (
    <>
      <Toast ok={one(sp.ok)} error={one(sp.e)} />
      <PageHead title="🌱 Tasks" sub="Everything on your plate, across every hat you wear.">
        <Link className={`btn sm ${!filter ? "pink" : "ghost"}`} href="/tasks">All</Link>
        {workspaces.map((w) => (
          <Link key={w.id} className={`btn sm ${filter?.id === w.id ? "pink" : "ghost"}`} href={`/tasks?ws=${w.slug}`}>{withIcons(w.emoji)} {w.name}</Link>
        ))}
      </PageHead>

      <Card tone="butter" style={{ marginBottom: 24 }}>
        <h2>New task</h2>
        <form action={addTaskAction} className="form">
          <input type="hidden" name="back" value={here} />
          <div className="fields">
            <label className="field" style={{ gridColumn: "span 2" }}><span>What needs doing?</span><input name="title" required maxLength={200} /></label>
            <ProjectPicker workspaces={workspaces} projects={projects} defaultWorkspaceId={filter?.id ?? workspaces[0]?.id} />
            <label className="field"><span>Due</span><input type="date" name="dueDate" /></label>
            <label className="field"><span>Priority</span>
              <select name="priority" defaultValue="2"><option value="1">High</option><option value="2">Normal</option><option value="3">Low</option></select>
            </label>
          </div>
          <label className="field"><span>Notes</span><input name="notes" maxLength={4000} /></label>
          <div><SubmitButton className="btn pink">Add task</SubmitButton></div>
        </form>
      </Card>

      <div className="board">
        {lanes.map((lane) => (
          <div className="lane" key={lane.key} style={{ ["--tone" as string]: `var(--${lane.tone})`, minWidth: 260 }}>
            <h3><span>{withIcons(lane.title)}</span><Pill>{lane.items.length}</Pill></h3>
            {lane.items.length === 0 ? <Empty emoji="🫧">Nothing here.</Empty> : lane.items.map((t) => {
              const w = wsById.get(t.workspaceId);
              const late = t.dueDate !== null && t.dueDate < today && t.status !== "done";
              return (
                <div className="appcard" key={t.id}>
                  <b style={t.status === "done" ? { textDecoration: "line-through", opacity: 0.6 } : undefined}>{t.title}</b>
                  <small>{withIcons(w?.emoji)} {w?.name}{t.projectId ? ` · ${pById.get(t.projectId)?.name ?? ""}` : ""}</small>
                  <div className="row">
                    {t.dueDate && <Pill tone={late ? "danger" : undefined}><Sticker name="calendar" /> {formatShortDate(t.dueDate)}</Pill>}
                    <Pill tone={t.priority === 1 ? "pink" : undefined}>{PRIORITY[t.priority]}</Pill>
                  </div>
                  {t.notes && <small>{t.notes}</small>}
                  <div className="row">
                    {(["todo", "doing", "done"] as const).filter((s) => s !== t.status).map((s) => (
                      <form action={setTaskStatusAction} key={s}>
                        <input type="hidden" name="id" value={t.id} /><input type="hidden" name="status" value={s} /><input type="hidden" name="back" value={here} />
                        <SubmitButton className={`btn sm ${s === "done" ? "mint" : "sky"}`} pendingText="…">{withIcons(s === "todo" ? "↩ to do" : s === "doing" ? "▶ doing" : "✓ done")}</SubmitButton>
                      </form>
                    ))}
                    <form action={deleteTaskAction}>
                      <input type="hidden" name="id" value={t.id} /><input type="hidden" name="back" value={here} />
                      <SubmitButton className="btn sm ghost" pendingText="…"><Sticker name="bin" /><span className="sr-only">Delete</span></SubmitButton>
                    </form>
                  </div>
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </>
  );
}
