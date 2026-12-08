import Link from "next/link";
import { getDb } from "@/lib/db/client";
import { ProjectPicker, SubmitButton } from "@/components/client";
import { TaskBoard } from "@/components/TaskBoard";
import { Card, PageHead, Toast } from "@/components/ui";
import { today as todayFor } from "@/lib/services/settings";
import { listTasks } from "@/lib/services/tasks";
import { listProjects, listWorkspaces } from "@/lib/services/workspaces";
import { one, type Search } from "@/lib/web";
import { addTaskAction } from "../actions";
import { withIcons } from "@/components/Sticker";

export const dynamic = "force-dynamic";
export const metadata = { title: "Tasks" };

export default async function TasksPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const db = await getDb();
  const today = await todayFor(db);
  const workspaces = await listWorkspaces(db);
  const projects = await listProjects(db);
  const filterSlug = one(sp.ws);
  const filter = workspaces.find((w) => w.slug === filterSlug);
  const all = await listTasks(db, { workspaceId: filter?.id, includeDone: true });
  const here = filter ? `/tasks?ws=${filter.slug}` : "/tasks";

  return (
    <>
      <Toast ok={one(sp.ok)} error={one(sp.e)} />
      <PageHead title="🌱 Tasks" sub="Everything on your plate, across every hat you wear. Drag a card to move it, click one to edit.">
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

      <TaskBoard key={JSON.stringify(all)} tasks={all} workspaces={workspaces} projects={projects} today={today} here={here} />
    </>
  );
}
