import Link from "next/link";
import { getDb } from "@/lib/db/client";
import { addDays, endOfWeek, formatLongDate, formatShortDate, monthOf, startOfWeek } from "@/lib/domain/dates";
import { formatHMM } from "@/lib/domain/duration";
import { formatUSDWhole } from "@/lib/domain/money";
import { followUpUrgency } from "@/lib/domain/jobhunt";
import { Mascot, type Mood } from "@/components/Mascot";
import { quipFor } from "@/lib/quips";
import { LiveElapsed, ProjectPicker, SubmitButton } from "@/components/client";
import { Card, Empty, Pill, RangeBar, Ring, Stat, Toast } from "@/components/ui";
import { logBlockDoneAction, setTaskStatusAction, startTimerAction, stopTimerAction, addTaskAction } from "./actions";
import { upcoming } from "@/lib/services/blocks";
import { listInvoices } from "@/lib/services/invoices";
import { followUpsDue, listInterviews, weeklyStats } from "@/lib/services/jobhunt";
import { getBalances, monthSummary, taxOwed } from "@/lib/services/money";
import { playStats } from "@/lib/services/play";
import { getSettings, today as todayFor } from "@/lib/services/settings";
import { countUnmapped, listPending } from "@/lib/services/sync";
import { listTasks } from "@/lib/services/tasks";
import { ACTIVITIES, getRunning, secondsByDay, secondsByWorkspace } from "@/lib/services/time";
import { listProjects, listWorkspaces } from "@/lib/services/workspaces";
import { one, type Search } from "@/lib/web";
import { Sticker, withIcons } from "@/components/Sticker";

export const dynamic = "force-dynamic";

function greeting(hour: number): string {
  if (hour < 5) return "Burning the midnight oil";
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export default async function TodayPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const db = await getDb();
  const settings = await getSettings(db);
  const now = new Date();
  const today = await todayFor(db, now);
  const hour = Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hour12: false, timeZone: settings.timezone }).format(now)) % 24;

  const workspaces = await listWorkspaces(db);
  const projects = await listProjects(db);
  const running = await getRunning(db);
  const weekStart = startOfWeek(today);
  const weekEnd = endOfWeek(today);
  const days = await secondsByDay(db, weekStart, weekEnd);
  const byDay = new Map(days.map((d) => [d.day, d.seconds]));
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const maxDay = Math.max(3600, ...weekDays.map((d) => byDay.get(d) ?? 0));
  const todaySec = byDay.get(today) ?? 0;
  const byWs = (await secondsByWorkspace(db, weekStart, weekEnd)).filter((w) => w.seconds > 0);
  const wsById = new Map(workspaces.map((w) => [w.id, w]));

  const tasks = await listTasks(db, { dueOnOrBefore: today });
  const doing = await listTasks(db, { status: "doing" });
  const todayTasks = [...new Map([...doing, ...tasks].map((t) => [t.id, t])).values()].slice(0, 8);

  const hunt = await weeklyStats(db, today);
  const due = await followUpsDue(db, today);
  const interviews = (await listInterviews(db, { from: today })).slice(0, 3);
  const blocks = await upcoming(db, today, today);
  const money = await monthSummary(db, monthOf(today), today);
  const taxBal = (await getBalances(db, today)).taxCents;
  const taxDue = await taxOwed(db, Number(today.slice(0, 4)));
  const paws = await playStats(db, now);

  async function byMonthHasHours(month: string, workspaceId: number): Promise<boolean> {
    const r = (await db.prepare("SELECT COUNT(*) AS n FROM time_entries WHERE workspace_id = ? AND work_date LIKE ? AND is_running = 0 AND duration_sec > 0").get(workspaceId, `${month}-%`)) as { n: number };
    return r.n > 0;
  }

  const pending = await listPending(db);
  const unmapped = await countUnmapped(db);
  const prevMonth = monthOf(addDays(`${monthOf(today)}-01`, -1));
  const incWs = workspaces.find((w) => w.kind === "inc");
  const needsInvoice =
    incWs !== undefined &&
    !(await listInvoices(db)).some((i) => i.month === prevMonth && i.workspaceId === incWs.id) &&
    (await byMonthHasHours(prevMonth, incWs.id));

  const mood: Mood = running ? "focus" : todaySec > 0 ? "happy" : hour >= 15 ? "sleepy" : "happy";
  const runningWs = running ? wsById.get(running.workspaceId) : undefined;

  return (
    <>
      <Toast ok={one(sp.ok)} error={one(sp.e)} />

      <div className="hero" style={{ position: "relative" }}>
        <Mascot mood={mood} className="mascot" />
        <div>
          <h1>
            {greeting(hour)}, <span className="squiggle">{settings.personName}</span>
          </h1>
          <p className="muted" style={{ margin: "6px 0 0" }}>
            {formatLongDate(today)} · {todaySec > 0 ? `${formatHMM(todaySec)} logged today` : "nothing logged yet, and that's okay"}
          </p>
          <p className="bubble hand">{quipFor(today)}</p>
        </div>
      </div>

      {(pending.length > 0 || unmapped > 0 || needsInvoice || due.length > 0 || interviews.length > 0) && (
        <div className="stack" style={{ marginBottom: 24 }}>
          {pending.length > 0 && (
            <div className="callout row between">
              <span><Sticker name="mailbox" /> <b>{pending.length}</b> logged {pending.length === 1 ? "entry is" : "entries are"} ready to send to the Inc sheet.</span>
              <Link className="btn sm" href="/sync">Review &amp; send</Link>
            </div>
          )}
          {unmapped > 0 && (
            <div className="callout row between">
              <span><Sticker name="puzzle" /> {unmapped} Inc {unmapped === 1 ? "entry has" : "entries have"} no project or sheet tab, so they can&apos;t be sent yet.</span>
              <Link className="btn sm ghost" href="/projects">Map projects</Link>
            </div>
          )}
          {needsInvoice && (
            <div className="callout row between">
              <span><Sticker name="receipt" /> You logged hours last month but haven&apos;t made the invoice yet.</span>
              <Link className="btn sm pink" href="/invoices">Make it</Link>
            </div>
          )}
          {due.length > 0 && (
            <div className="callout row between">
              <span><Sticker name="letter" /> {due.length} follow-up{due.length === 1 ? "" : "s"} waiting: {due.slice(0, 2).map((a) => a.company).join(", ")}{due.length > 2 ? "…" : ""}</span>
              <Link className="btn sm mint" href="/hunt">See them</Link>
            </div>
          )}
          {interviews.slice(0, 1).map((i) => (
            <div className="callout row between" key={i.id}>
              <span><Sticker name="calendar" /> <b>{i.kind}</b> with {i.company} on {formatShortDate(i.scheduledOn)}{i.scheduledTime ? ` at ${i.scheduledTime}` : ""}. Prep time!</span>
              <Link className="btn sm lav" href={`/hunt/${i.applicationId}`}>Open prep</Link>
            </div>
          ))}
        </div>
      )}

      <div className="grid cols-2" style={{ marginBottom: 24 }}>
        <Card tone={running ? "pink" : "butter"} fill={Boolean(running)}>
          <h2>Timer</h2>
          {running ? (
            <div className="stack">
              <div className="pulse"><LiveElapsed startedAt={running.startedAt!} /></div>
              <p style={{ margin: 0 }}>
                <b>{running.activity}</b> · {withIcons(runningWs?.emoji)} {runningWs?.name}
                {running.notes ? <><br /><span className="muted">{running.notes}</span></> : null}
              </p>
              <form action={stopTimerAction}>
                <SubmitButton className="btn mint">Stop &amp; save</SubmitButton>
              </form>
            </div>
          ) : (
            <form action={startTimerAction} className="form">
              <div className="fields">
                <ProjectPicker workspaces={workspaces.filter((w) => w.kind !== "personal")} projects={projects} defaultWorkspaceId={workspaces[0]?.id} />
                <label className="field">
                  <span>Activity</span>
                  <input name="activity" list="activities" required defaultValue="Development" />
                </label>
              </div>
              <label className="field">
                <span>Notes (optional)</span>
                <input name="notes" placeholder="what are we making?" maxLength={1000} />
              </label>
              <div><SubmitButton className="btn pink"><Sticker name="play" /> Start</SubmitButton></div>
              <datalist id="activities">{ACTIVITIES.map((a) => <option key={a} value={a} />)}</datalist>
            </form>
          )}
        </Card>

        <Card tone="mint">
          <h2>Today&apos;s to-dos</h2>
          {todayTasks.length === 0 ? (
            <Empty emoji="🌤️">Nothing due. Add something small and win the day.</Empty>
          ) : (
            <ul className="list">
              {todayTasks.map((t) => {
                const w = wsById.get(t.workspaceId);
                return (
                  <li className="item" key={t.id}>
                    <form action={setTaskStatusAction}>
                      <input type="hidden" name="id" value={t.id} />
                      <input type="hidden" name="status" value="done" />
                      <input type="hidden" name="back" value="/" />
                      <button className="btn sm mint" aria-label={`Complete ${t.title}`}><Sticker name="check" /></button>
                    </form>
                    <div className="grow">
                      <b>{t.title}</b>
                      <small>{withIcons(w?.emoji)} {w?.name}{t.dueDate ? ` · due ${formatShortDate(t.dueDate)}` : ""}</small>
                    </div>
                    {t.dueDate && t.dueDate < today ? <Pill tone="danger">late</Pill> : t.status === "doing" ? <Pill tone="sky">doing</Pill> : null}
                  </li>
                );
              })}
            </ul>
          )}
          <details style={{ marginTop: 12 }}>
            <summary>Quick add</summary>
            <form action={addTaskAction} className="form" style={{ marginTop: 10 }}>
              <input type="hidden" name="back" value="/" />
              <input type="hidden" name="priority" value="2" />
              <input type="hidden" name="dueDate" value={today} />
              <div className="fields">
                <label className="field"><span>Task</span><input name="title" required maxLength={200} placeholder="send the invoice" /></label>
                <label className="field"><span>Workspace</span>
                  <select name="workspaceId">{workspaces.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select>
                </label>
              </div>
              <div><SubmitButton className="btn sm">Add for today</SubmitButton></div>
            </form>
          </details>
        </Card>
      </div>

      <div className="grid side-by" style={{ marginBottom: 24 }}>
        <Card tone="sky">
          <h2>This week · {formatShortDate(weekStart)} – {formatShortDate(weekEnd)}</h2>
          <div className="hours-chart" role="img" aria-label="Hours logged each day this week">
            {weekDays.map((d) => {
              const sec = byDay.get(d) ?? 0;
              return (
                <div className={`col ${d === today ? "today" : ""}`} key={d}>
                  <small className="num">{sec ? formatHMM(sec) : ""}</small>
                  <i style={{ height: `${Math.max(3, (sec / maxDay) * 80)}px` }} />
                  <span>{new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" })}</span>
                </div>
              );
            })}
          </div>
          {byWs.length > 0 && (
            <div className="row" style={{ marginTop: 14 }}>
              {byWs.map((w) => (
                <Pill key={w.key} tone="butter">{withIcons(wsById.get(Number(w.key))?.emoji)} {w.label} · {formatHMM(w.seconds)}</Pill>
              ))}
            </div>
          )}
        </Card>

        <Card tone="mint">
          <h2>Paw break</h2>
          <p className="hand" style={{ fontSize: "1.3rem", margin: "0 0 10px" }}>
            {paws.playedToday ? "break taken. the cat is proud." : "your hands deserve a little game."}
          </p>
          <div className="row" style={{ gap: 18 }}>
            <small><b className="num">{paws.streak}</b> day streak</small>
            <small><b className="num">{paws.collected}/{paws.totalCats}</b> cats found</small>
          </div>
          <Link className="btn pink" href="/play" style={{ marginTop: 14 }}>Take a break</Link>
        </Card>

        <Card tone="lav">
          <h2>Job hunt this week</h2>
          <div className="row" style={{ gap: 20 }}>
            <div style={{ textAlign: "center" }}>
              <Ring value={hunt.applicationsGoal ? hunt.applicationsSent / hunt.applicationsGoal : 1} label={`${hunt.applicationsSent}/${hunt.applicationsGoal}`} tone="var(--pink)" />
              <small>applications</small>
            </div>
            <div style={{ textAlign: "center" }}>
              <Ring value={hunt.hoursGoalSec ? hunt.hoursSec / hunt.hoursGoalSec : 1} label={`${formatHMM(hunt.hoursSec)}`} tone="var(--mint)" />
              <small>of {formatHMM(hunt.hoursGoalSec)} hrs</small>
            </div>
          </div>
          {blocks.map((b) => (
            <div className="item" key={`${b.blockId}-${b.date}`} style={{ marginTop: 12 }}>
              <div className="grow"><b>{b.title}</b><small>today · {b.startTime} · {b.durationMin} min</small></div>
              <form action={logBlockDoneAction}>
                <input type="hidden" name="id" value={b.blockId} />
                <input type="hidden" name="date" value={b.date} />
                <SubmitButton className="btn sm mint">I did it</SubmitButton>
              </form>
            </div>
          ))}
          {due.slice(0, 2).map((a) => (
            <p key={a.id} style={{ margin: "10px 0 0" }}>
              <Link href={`/hunt/${a.id}`}><Sticker name="letter" /> Follow up with <b>{a.company}</b></Link>{" "}
              <Pill tone={followUpUrgency(a.followUpOn!, today) === "overdue" ? "danger" : "butter"}>{followUpUrgency(a.followUpOn!, today)}</Pill>
            </p>
          ))}
        </Card>
      </div>

      <h2 style={{ margin: "0 4px 12px" }}>{new Date(`${today}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", timeZone: "UTC" })} money</h2>
      <div className="grid cols-4">
        <Stat label="Earned" value={formatUSDWhole(money.earnings)} hint="W-2 take-home + 1099" tone="pink" />
        <Card tone="peach" className="stat">
          <span>Tax savings</span>
          <b className="num">{formatUSDWhole(taxBal)}</b>
          <RangeBar value={taxDue.remaining ? taxBal / taxDue.remaining : 1} min={0} max={0} tone={taxBal >= taxDue.remaining ? "mint" : "danger"} label="Tax savings versus what you owe" />
          <small>owe {formatUSDWhole(taxDue.remaining)} for {today.slice(0, 4)} · {taxBal >= taxDue.remaining ? `${formatUSDWhole(taxBal - taxDue.remaining)} ahead` : `${formatUSDWhole(taxDue.remaining - taxBal)} short`}</small>
        </Card>
        <Stat label="Savings target" value={formatUSDWhole(money.split.savingsTarget)} hint="70–80% (taxes included)" tone="mint" />
        <Card tone="butter">
          <div className="stat"><span>Spent of budget</span><b className="num">{formatUSDWhole(money.spent)}</b></div>
          <RangeBar value={money.split.spendingBudgetMax ? money.spent / money.split.spendingBudgetMax : 0} min={money.split.spendingBudgetMax ? money.split.spendingBudgetMin / money.split.spendingBudgetMax : 0} max={1} tone={money.split.status === "over" ? "danger" : "mint"} label="Spending against the 20–30% budget" />
          <small>budget {formatUSDWhole(money.split.spendingBudgetMin)}–{formatUSDWhole(money.split.spendingBudgetMax)}</small>
        </Card>
      </div>
    </>
  );
}
