import Link from "next/link";
import { getDb } from "@/lib/db/client";
import { addDays, formatShortDate } from "@/lib/domain/dates";
import { formatHMM } from "@/lib/domain/duration";
import { ACTIVE_STAGES, STAGE_LABELS, followUpUrgency, type Stage } from "@/lib/domain/jobhunt";
import { SubmitButton } from "@/components/client";
import { Card, Empty, PageHead, Pill, Ring, Toast, type Tone } from "@/components/ui";
import { googleConfigured, isConnected } from "@/lib/integrations/google";
import { listBlocks } from "@/lib/services/blocks";
import { followUpsDue, listApplications, listContacts, listInterviews, listNetworkingEvents, listResumeVersions, stageCounts, weeklyStats } from "@/lib/services/jobhunt";
import { today as todayFor } from "@/lib/services/settings";
import { getWorkspaceBySlug } from "@/lib/services/workspaces";
import { one, type Search } from "@/lib/web";
import {
  addBlockAction, addContactAction, addNetworkingAction, addResumeAction, createApplicationAction, deleteBlockAction, followedUpAction,
  moveStageAction, snoozeAction, syncBlockToGoogleAction, toggleBlockAction,
} from "../actions";
import { Sticker } from "@/components/Sticker";

export const dynamic = "force-dynamic";
export const metadata = { title: "Job hunt" };

const LANES: { stage: Stage; tone: Tone }[] = [
  { stage: "saved", tone: "butter" },
  { stage: "applied", tone: "sky" },
  { stage: "screen", tone: "lav" },
  { stage: "interview", tone: "pink" },
  { stage: "offer", tone: "mint" },
];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export default async function HuntPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const db = await getDb();
  const today = await todayFor(db);
  const stats = await weeklyStats(db, today);
  const apps = await listApplications(db);
  const due = await followUpsDue(db, today);
  const counts = await stageCounts(db);
  const interviews = await listInterviews(db, { from: today });
  const events = await listNetworkingEvents(db, 5);
  const blocks = await listBlocks(db);
  const resumes = await listResumeVersions(db);
  const contacts = await listContacts(db);
  const jh = (await getWorkspaceBySlug(db, "jobhunt"))!;
  const canGoogle = googleConfigured() && (await isConnected(db));
  const closed = apps.filter((a) => !ACTIVE_STAGES.includes(a.stage));

  return (
    <>
      <Toast ok={one(sp.ok)} error={one(sp.e)} />
      <PageHead title="🎯 Job hunt" sub="Finding the right full-time role is a project. Let's treat it like one.">
        <Pill tone="mint">{Object.values(counts).reduce((a, b) => a + b, 0) - counts.rejected - counts.withdrawn} active</Pill>
      </PageHead>

      <div className="grid cols-3" style={{ marginBottom: 24 }}>
        <Card tone="pink">
          <h2>This week</h2>
          <div className="row" style={{ gap: 18 }}>
            <div style={{ textAlign: "center" }}><Ring value={stats.applicationsGoal ? stats.applicationsSent / stats.applicationsGoal : 1} label={`${stats.applicationsSent}/${stats.applicationsGoal}`} tone="var(--pink)" /><small>applications</small></div>
            <div style={{ textAlign: "center" }}><Ring value={stats.hoursGoalSec ? stats.hoursSec / stats.hoursGoalSec : 1} label={formatHMM(stats.hoursSec)} tone="var(--mint)" /><small>of {formatHMM(stats.hoursGoalSec)} hrs</small></div>
          </div>
          <p className="muted tiny" style={{ marginTop: 10 }}><Sticker name="cheers" /> {stats.networkingEvents} networking event{stats.networkingEvents === 1 ? "" : "s"} · <Sticker name="calendar" /> {stats.interviewsUpcoming} interview{stats.interviewsUpcoming === 1 ? "" : "s"} coming up</p>
        </Card>
        <Card tone="butter">
          <h2>Follow-ups</h2>
          {due.length === 0 ? <Empty emoji="🕊️">All caught up.</Empty> : (
            <ul className="list">
              {due.map((a) => (
                <li className="item" key={a.id} style={{ flexWrap: "wrap" }}>
                  <div className="grow"><Link href={`/hunt/${a.id}`}><b>{a.company}</b></Link><small>{a.role} · {STAGE_LABELS[a.stage]}</small></div>
                  <Pill tone={followUpUrgency(a.followUpOn!, today) === "overdue" ? "danger" : "butter"}>{followUpUrgency(a.followUpOn!, today)}</Pill>
                  <form action={followedUpAction}><input type="hidden" name="id" value={a.id} /><SubmitButton className="btn sm mint" pendingText="…">Done</SubmitButton></form>
                  <form action={snoozeAction}><input type="hidden" name="id" value={a.id} /><input type="hidden" name="until" value={addDays(today, 3)} /><SubmitButton className="btn sm ghost" pendingText="…">+3d</SubmitButton></form>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card tone="lav">
          <h2>Interviews</h2>
          {interviews.length === 0 ? <Empty emoji="🌤️">None scheduled yet. They&apos;re coming.</Empty> : (
            <ul className="list">
              {interviews.map((i) => (
                <li className="item" key={i.id}><div className="grow"><Link href={`/hunt/${i.applicationId}`}><b>{i.company}</b></Link><small>{i.kind} · {formatShortDate(i.scheduledOn)}{i.scheduledTime ? ` ${i.scheduledTime}` : ""}</small></div>{i.prepNotes ? <Pill tone="mint">prepped</Pill> : <Pill tone="danger">prep?</Pill>}</li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="board" style={{ marginBottom: 24 }}>
        {LANES.map(({ stage, tone }) => {
          const list = apps.filter((a) => a.stage === stage);
          return (
            <div className="lane" key={stage} style={{ ["--tone" as string]: `var(--${tone})` }}>
              <h3>{STAGE_LABELS[stage]} <Pill>{list.length}</Pill></h3>
              {list.length === 0 ? <small className="muted">—</small> : list.map((a) => (
                <div className="appcard" key={a.id}>
                  <Link href={`/hunt/${a.id}`} style={{ textDecoration: "none" }}><b>{a.company}</b><br /><small>{a.role}</small></Link>
                  {a.followUpOn && <small><Sticker name="letter" /> {formatShortDate(a.followUpOn)}</small>}
                  <form action={moveStageAction} className="row">
                    <input type="hidden" name="id" value={a.id} />
                    <select name="stage" defaultValue={a.stage} aria-label={`Move ${a.company}`} style={{ padding: "2px 8px", fontSize: ".82rem" }}>
                      {Object.entries(STAGE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                    <SubmitButton className="btn sm" pendingText="…">Move</SubmitButton>
                  </form>
                </div>
              ))}
            </div>
          );
        })}
      </div>
      {closed.length > 0 && (
        <details style={{ marginBottom: 24 }}>
          <summary>Closed ({closed.length})</summary>
          <ul className="list" style={{ marginTop: 10 }}>{closed.map((a) => <li className="item" key={a.id}><div className="grow"><Link href={`/hunt/${a.id}`}><b>{a.company}</b></Link><small>{a.role}</small></div><Pill>{STAGE_LABELS[a.stage]}</Pill></li>)}</ul>
        </details>
      )}

      <div className="grid cols-2">
        <Card tone="mint">
          <h2>Add an application</h2>
          <form action={createApplicationAction} className="form">
            <div className="fields">
              <label className="field"><span>Company</span><input name="company" required maxLength={120} /></label>
              <label className="field"><span>Role</span><input name="role" required maxLength={160} /></label>
              <label className="field"><span>Link</span><input name="url" type="url" placeholder="https://…" maxLength={500} /></label>
              <label className="field"><span>Where did you find it?</span><input name="source" maxLength={80} placeholder="LinkedIn, referral…" /></label>
              <label className="field"><span>Stage</span><select name="stage" defaultValue="applied">{Object.entries(STAGE_LABELS).slice(0, 5).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
              <label className="field"><span>Resume used</span><select name="resumeId"><option value="">—</option>{resumes.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
              <label className="field"><span>Location</span><input name="location" maxLength={120} /></label>
              <label className="field"><span>Pay</span><input name="salaryNote" maxLength={120} /></label>
            </div>
            <label className="field"><span>Notes</span><input name="notes" maxLength={4000} /></label>
            <div><SubmitButton className="btn pink">Add to pipeline</SubmitButton></div>
          </form>
        </Card>

        <Card tone="sky">
          <h2>Your recurring blocks</h2>
          <ul className="list">
            {blocks.map((b) => (
              <li className="item" key={b.id} style={{ flexWrap: "wrap" }}>
                <div className="grow"><b>{b.title}</b><small>{b.weekdays.map((d) => DAYS[d]).join(" & ")} · {b.startTime} · {b.durationMin} min{b.active ? "" : " · paused"}</small></div>
                {b.calendarEventId ? <Pill tone="mint">on Google Calendar</Pill> : canGoogle ? (
                  <form action={syncBlockToGoogleAction}><input type="hidden" name="id" value={b.id} /><SubmitButton className="btn sm sky" pendingText="…">Add to Google Calendar</SubmitButton></form>
                ) : null}
                <form action={toggleBlockAction}><input type="hidden" name="id" value={b.id} /><input type="hidden" name="active" value={b.active ? "0" : "1"} /><SubmitButton className="btn sm ghost" pendingText="…">{b.active ? "Pause" : "Resume"}</SubmitButton></form>
                <form action={deleteBlockAction}><input type="hidden" name="id" value={b.id} /><SubmitButton className="btn sm ghost" pendingText="…"><Sticker name="bin" /><span className="sr-only">Delete</span></SubmitButton></form>
              </li>
            ))}
          </ul>
          <div className="row" style={{ marginTop: 12 }}>
            <a className="btn sm pink" href="/api/calendar.ics"><Sticker name="download" /> Calendar file (.ics)</a>
            <small className="muted">Works with Google, Apple &amp; Outlook calendars, free. Includes a 30-minute reminder.</small>
          </div>
          <details style={{ marginTop: 12 }}>
            <summary>Add a block</summary>
            <form action={addBlockAction} className="form" style={{ marginTop: 10 }}>
              <input type="hidden" name="workspaceId" value={jh.id} />
              <div className="fields">
                <label className="field"><span>Title</span><input name="title" required defaultValue="Job applications" maxLength={80} /></label>
                <label className="field"><span>Starts</span><input type="time" name="startTime" defaultValue="10:00" required /></label>
                <label className="field"><span>How long?</span><input name="duration" defaultValue="2:00" required /></label>
                <label className="field"><span>Counts as</span><input name="activity" defaultValue="Applications" maxLength={60} /></label>
              </div>
              <div className="checks">{DAYS.map((d, i) => <label className="check" key={d}><input type="checkbox" name="weekday" value={i} defaultChecked={i === 1 || i === 5} />{d}</label>)}</div>
              <div><SubmitButton className="btn sm mint">Add block</SubmitButton></div>
            </form>
          </details>
        </Card>

        <Card tone="peach">
          <h2>Networking</h2>
          {events.length === 0 ? <p className="muted">No events logged yet.</p> : (
            <ul className="list">{events.map((e) => <li className="item" key={e.id}><div className="grow"><b>{e.name}</b><small>{formatShortDate(e.eventDate)}{e.location ? ` · ${e.location}` : ""}{e.peopleMet ? ` · met ${e.peopleMet}` : ""}</small></div>{e.durationSec > 0 && <b className="num">{formatHMM(e.durationSec)}</b>}</li>)}</ul>
          )}
          <details style={{ marginTop: 12 }}>
            <summary>Log an event</summary>
            <form action={addNetworkingAction} className="form" style={{ marginTop: 10 }}>
              <div className="fields">
                <label className="field"><span>Event</span><input name="name" required maxLength={160} /></label>
                <label className="field"><span>Date</span><input type="date" name="eventDate" defaultValue={today} required /></label>
                <label className="field"><span>Where</span><input name="location" maxLength={160} /></label>
                <label className="field"><span>How long?</span><input name="duration" placeholder="2:00" /></label>
              </div>
              <label className="field"><span>People you met</span><input name="peopleMet" maxLength={1000} /></label>
              <label className="field"><span>Notes / follow-ups</span><input name="notes" maxLength={3000} /></label>
              <div><SubmitButton className="btn sm pink">Save event</SubmitButton></div>
              <p className="tiny muted">The hours are added to your job-hunt time automatically.</p>
            </form>
          </details>
        </Card>

        <Card tone="lav">
          <h2>Contacts &amp; <Sticker name="page" /> resumes</h2>
          <ul className="list">{contacts.slice(0, 6).map((c) => <li className="item" key={c.id}><div className="grow"><b>{c.name}</b><small>{[c.role, c.company].filter(Boolean).join(" · ")}</small></div>{c.email && <small>{c.email}</small>}</li>)}</ul>
          {contacts.length === 0 && <p className="muted">No contacts yet.</p>}
          <details style={{ marginTop: 10 }}>
            <summary>Add a contact</summary>
            <form action={addContactAction} className="form" style={{ marginTop: 10 }}>
              <div className="fields">
                <label className="field"><span>Name</span><input name="name" required maxLength={100} /></label>
                <label className="field"><span>Company</span><input name="company" maxLength={100} /></label>
                <label className="field"><span>Role</span><input name="role" maxLength={100} /></label>
                <label className="field"><span>Email</span><input name="email" type="email" maxLength={200} /></label>
              </div>
              <label className="field"><span>Notes</span><input name="notes" maxLength={2000} /></label>
              <div><SubmitButton className="btn sm mint">Save contact</SubmitButton></div>
            </form>
          </details>
          <hr style={{ border: 0, borderTop: "2px dashed var(--line)", opacity: 0.3, margin: "14px 0" }} />
          <div className="row">{resumes.map((r) => <Pill key={r.id} tone="butter"><Sticker name="page" /> {r.name}</Pill>)}{resumes.length === 0 && <span className="muted">No resume versions yet.</span>}</div>
          <details style={{ marginTop: 10 }}>
            <summary>Add a resume version</summary>
            <form action={addResumeAction} className="form" style={{ marginTop: 10 }}>
              <div className="fields">
                <label className="field"><span>Name</span><input name="name" required maxLength={80} placeholder="Product-focused v2" /></label>
                <label className="field"><span>What&apos;s different</span><input name="notes" maxLength={500} /></label>
              </div>
              <div><SubmitButton className="btn sm mint">Save</SubmitButton></div>
            </form>
          </details>
        </Card>
      </div>
    </>
  );
}
