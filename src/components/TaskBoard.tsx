"use client";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { formatShortDate } from "@/lib/domain/dates";
import type { Task, TaskStatus } from "@/lib/services/tasks";
import type { Project, Workspace } from "@/lib/services/workspaces";
import { deleteTaskAction, moveTaskAction, setTaskStatusAction, updateTaskAction } from "@/app/actions";
import { Empty, Pill, type Tone } from "./ui";
import { Sticker, withIcons } from "./Sticker";
import { SubmitButton, ThemedSelect } from "./client";

const PRIORITY = { 1: "high", 2: "normal", 3: "low" } as const;
const LANES: { key: TaskStatus; title: string; tone: Tone }[] = [
  { key: "todo", title: "🌱 To do", tone: "pink" },
  { key: "doing", title: "🔥 Doing", tone: "sky" },
  { key: "done", title: "🎉 Done", tone: "mint" },
];
const STATUS_OPTIONS = [
  { value: "todo", label: "To do" },
  { value: "doing", label: "Doing" },
  { value: "done", label: "Done" },
];
const DRAG_START_PX = 6;

interface DragState {
  id: number;
  el: HTMLElement;
  startX: number;
  startY: number;
  startScroll: number;
  lastX: number;
  lastY: number;
  from: TaskStatus;
  active: boolean;
}

/**
 * The task board. Cards peel off like velcro when dragged and stick down in whichever column you let go over;
 * a click (no drag) opens the card to edit. Buttons on the card still work, and Enter on a focused card edits it.
 */
export function TaskBoard({
  tasks,
  workspaces,
  projects,
  today,
  here,
}: {
  tasks: Task[];
  workspaces: Workspace[];
  projects: Project[];
  today: string;
  here: string;
}) {
  // Optimistic moves, shown until the page comes back with the saved state (the parent re-keys this component then).
  const [moved, setMoved] = useState<Record<number, TaskStatus>>({});
  const [dragId, setDragId] = useState<number | null>(null);
  const [overLane, setOverLane] = useState<TaskStatus | null>(null);
  const [stuckId, setStuckId] = useState<number | null>(null);
  const [editing, setEditing] = useState<Task | null>(null);
  const [problem, setProblem] = useState("");
  const drag = useRef<DragState | null>(null);
  const suppressClick = useRef(false);

  const wsById = new Map(workspaces.map((w) => [w.id, w]));
  const pById = new Map(projects.map((p) => [p.id, p]));
  const statusOf = (t: Task) => moved[t.id] ?? t.status;

  function laneItems(key: TaskStatus): Task[] {
    const items = tasks.filter((t) => statusOf(t) === key);
    if (key !== "done") return items;
    return items.sort((a, b) => (b.completedAt ?? "9999").localeCompare(a.completedAt ?? "9999")).slice(0, 8);
  }

  function laneAt(x: number, y: number): TaskStatus | null {
    const hit = document.elementFromPoint(x, y)?.closest("[data-lane]");
    const key = hit?.getAttribute("data-lane");
    return key === "todo" || key === "doing" || key === "done" ? key : null;
  }

  function place(d: DragState) {
    const dx = d.lastX - d.startX;
    const dy = d.lastY - d.startY + (window.scrollY - d.startScroll);
    d.el.style.transform = `translate(${dx}px, ${dy}px)`;
  }

  function onPointerDown(e: ReactPointerEvent<HTMLElement>, t: Task) {
    if (e.button !== 0 || e.pointerType === "touch") return; // touch keeps the buttons; dragging would fight with scrolling
    if ((e.target as HTMLElement).closest("button, a, input, select, textarea, form")) return;
    const el = e.currentTarget;
    const d: DragState = {
      id: t.id,
      el,
      startX: e.clientX,
      startY: e.clientY,
      startScroll: window.scrollY,
      lastX: e.clientX,
      lastY: e.clientY,
      from: statusOf(t),
      active: false,
    };
    drag.current = d;

    const move = (ev: PointerEvent) => {
      d.lastX = ev.clientX;
      d.lastY = ev.clientY;
      if (!d.active) {
        if (Math.hypot(ev.clientX - d.startX, ev.clientY - d.startY) < DRAG_START_PX) return;
        d.active = true;
        document.body.style.userSelect = "none";
        setDragId(d.id);
      }
      place(d);
      setOverLane(laneAt(ev.clientX, ev.clientY));
      // Nudge the page when you hold a card near the top or bottom edge.
      if (ev.clientY < 80) window.scrollBy(0, -14);
      else if (ev.clientY > window.innerHeight - 80) window.scrollBy(0, 14);
    };
    const scrolled = () => {
      if (d.active) place(d);
    };
    const finish = (ev: PointerEvent, cancelled: boolean) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("scroll", scrolled);
      drag.current = null;
      document.body.style.userSelect = "";
      if (!d.active) return; // it was a click, handled by onClick
      suppressClick.current = true;
      setTimeout(() => (suppressClick.current = false), 0);
      const target = cancelled ? null : laneAt(ev.clientX, ev.clientY);
      setDragId(null);
      setOverLane(null);
      if (target && target !== d.from) {
        d.el.style.transform = "";
        stick(d.id, target);
      } else {
        // Not dropped on a different column: the card pulls back into place.
        d.el.classList.add("snap");
        d.el.style.transform = "";
        setTimeout(() => d.el.classList.remove("snap"), 450);
      }
    };
    const up = (ev: PointerEvent) => finish(ev, false);
    const cancel = (ev: PointerEvent) => finish(ev, true);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("scroll", scrolled, { passive: true });
  }

  async function stick(id: number, to: TaskStatus) {
    setProblem("");
    setMoved((m) => ({ ...m, [id]: to }));
    setStuckId(id);
    setTimeout(() => setStuckId((s) => (s === id ? null : s)), 700);
    const r = await moveTaskAction(id, to);
    if (!r.ok) {
      setMoved((m) => {
        const next = { ...m };
        delete next[id];
        return next;
      });
      setProblem(r.error ?? "Couldn't move that card");
    }
  }

  function openEditor(t: Task) {
    if (suppressClick.current) return;
    setEditing(t);
  }

  return (
    <>
      {problem ? <p role="alert" className="board-problem">{problem}</p> : null}
      <div className="board">
        {LANES.map((lane) => {
          const items = laneItems(lane.key);
          return (
            <div
              className={`lane${overLane === lane.key && dragId !== null ? " drop-target" : ""}`}
              key={lane.key}
              data-lane={lane.key}
              style={{ ["--tone" as string]: `var(--${lane.tone})`, minWidth: 260 }}
            >
              <h3><span>{withIcons(lane.title)}</span><Pill>{items.length}</Pill></h3>
              {items.length === 0 ? <Empty emoji="🫧">{dragId !== null ? "Drop it here." : "Nothing here."}</Empty> : items.map((t) => {
                const w = wsById.get(t.workspaceId);
                const late = t.dueDate !== null && t.dueDate < today && lane.key !== "done";
                return (
                  <div
                    className={`appcard${dragId === t.id ? " dragging" : ""}${stuckId === t.id ? " stuck" : ""}`}
                    key={t.id}
                    data-draggable=""
                    role="button"
                    tabIndex={0}
                    aria-label={`${t.title}. Click to edit, drag to move.`}
                    onPointerDown={(e) => onPointerDown(e, t)}
                    onClick={() => openEditor(t)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && e.target === e.currentTarget) setEditing(t);
                    }}
                  >
                    <b style={lane.key === "done" ? { textDecoration: "line-through", opacity: 0.6 } : undefined}>{t.title}</b>
                    <small>{withIcons(w?.emoji)} {w?.name}{t.projectId ? ` · ${pById.get(t.projectId)?.name ?? ""}` : ""}</small>
                    <div className="row">
                      {t.dueDate && <Pill tone={late ? "danger" : undefined}><Sticker name="calendar" /> {formatShortDate(t.dueDate)}</Pill>}
                      <Pill tone={t.priority === 1 ? "pink" : undefined}>{PRIORITY[t.priority]}</Pill>
                    </div>
                    {t.notes && <small>{t.notes}</small>}
                    <div className="row">
                      {(["todo", "doing", "done"] as const).filter((s) => s !== lane.key).map((s) => (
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
          );
        })}
      </div>
      {editing ? <TaskEditor task={editing} workspaces={workspaces} projects={projects} here={here} onClose={() => setEditing(null)} /> : null}
    </>
  );
}

/** A themed pop-up for changing anything about a task. Saving reloads the board with a toast. */
function TaskEditor({
  task,
  workspaces,
  projects,
  here,
  onClose,
}: {
  task: Task;
  workspaces: Workspace[];
  projects: Project[];
  here: string;
  onClose: () => void;
}) {
  const [ws, setWs] = useState(String(task.workspaceId));
  const [due, setDue] = useState(task.dueDate ?? "");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    titleRef.current?.focus();
  }, []);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [onClose]);

  const wsOptions = workspaces.map((w) => ({ value: String(w.id), label: w.name }));
  const projectOptions = [
    { value: "", label: "(none)" },
    ...projects.filter((p) => String(p.workspaceId) === ws).map((p) => ({ value: String(p.id), label: p.name })),
  ];
  const keepProject = task.projectId !== null && projects.some((p) => p.id === task.projectId && String(p.workspaceId) === ws);

  return (
    <div className="task-editor-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <section className="card modal-card task-editor" role="dialog" aria-modal="true" aria-label="Edit task">
        <h2>Edit task</h2>
        <form action={updateTaskAction} className="form">
          <input type="hidden" name="back" value={here} />
          <input type="hidden" name="id" value={task.id} />
          <label className="field"><span>What needs doing?</span><input ref={titleRef} name="title" required maxLength={200} defaultValue={task.title} /></label>
          <div className="fields">
            <ThemedSelect name="workspaceId" label="Workspace" options={wsOptions} defaultValue={ws} onChange={setWs} />
            <ThemedSelect key={ws} name="projectId" label="Project" options={projectOptions} defaultValue={keepProject ? String(task.projectId) : ""} />
            <ThemedSelect name="priority" label="Priority" options={[{ value: "1", label: "High" }, { value: "2", label: "Normal" }, { value: "3", label: "Low" }]} defaultValue={String(task.priority)} />
            <ThemedSelect name="status" label="Status" options={STATUS_OPTIONS} defaultValue={task.status} />
            <label className="field">
              <span>Due</span>
              <input type="date" name="dueDate" value={due} onChange={(e) => setDue(e.target.value)} />
            </label>
            <div className="field">
              <span>&nbsp;</span>
              <button type="button" className="btn sm ghost" onClick={() => setDue("")} disabled={!due}>No due date</button>
            </div>
          </div>
          <label className="field"><span>Notes</span><textarea name="notes" rows={5} maxLength={4000} defaultValue={task.notes} /></label>
          <div className="row">
            <SubmitButton className="btn pink" pendingText="Saving…">Save</SubmitButton>
            <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
          </div>
        </form>
        <div className="row task-editor-danger">
          {confirmDelete ? (
            <>
              <span className="tiny">Delete this task for good?</span>
              <form action={deleteTaskAction}>
                <input type="hidden" name="id" value={task.id} /><input type="hidden" name="back" value={here} />
                <SubmitButton className="btn sm" pendingText="…">Yes, delete</SubmitButton>
              </form>
              <button type="button" className="btn sm ghost" onClick={() => setConfirmDelete(false)}>Keep it</button>
            </>
          ) : (
            <button type="button" className="btn sm ghost" onClick={() => setConfirmDelete(true)}><Sticker name="bin" /> Delete</button>
          )}
        </div>
      </section>
    </div>
  );
}

