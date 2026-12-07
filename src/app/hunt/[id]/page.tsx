import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/lib/db/client";
import { formatShortDate } from "@/lib/domain/dates";
import { STAGES, STAGE_LABELS } from "@/lib/domain/jobhunt";
import { SubmitButton } from "@/components/client";
import { Card, PageHead, Pill, Toast } from "@/components/ui";
import { getApplication, listContacts, listEvents, listInterviews, listResumeVersions } from "@/lib/services/jobhunt";
import { today as todayFor } from "@/lib/services/settings";
import { one, type Search } from "@/lib/web";
import { addInterviewAction, deleteApplicationAction, moveStageAction, updateApplicationAction, updateInterviewNotesAction } from "../../actions";
import { Sticker } from "@/components/Sticker";

export const dynamic = "force-dynamic";

export default async function ApplicationPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Search> }) {
  const { id } = await params;
  const sp = await searchParams;
  const n = Number(id);
  if (!Number.isInteger(n)) notFound();
  const db = await getDb();
  const app = await getApplication(db, n);
  if (!app) notFound();
  const today = await todayFor(db);
  const events = await listEvents(db, n);
  const interviews = (await listInterviews(db)).filter((i) => i.applicationId === n);
  const contacts = await listContacts(db);
  const resumes = await listResumeVersions(db);
  const here = `/hunt/${n}`;

  return (
    <>
      <Toast ok={one(sp.ok)} error={one(sp.e)} />
      <PageHead title={`🎯 ${app.company}`} sub={`${app.role}${app.location ? ` · ${app.location}` : ""}`}>
        <Pill tone="pink">{STAGE_LABELS[app.stage]}</Pill>
        {app.url && <a className="btn sm sky" href={app.url} target="_blank" rel="noopener noreferrer">Open posting <Sticker name="external" /></a>}
        <Link className="btn sm ghost" href="/hunt"><Sticker name="back" /> Pipeline</Link>
      </PageHead>

      <Card tone="butter" style={{ marginBottom: 22 }}>
        <h2>Move to</h2>
        <div className="row">
          {STAGES.filter((s) => s !== app.stage).map((s) => (
            <form action={moveStageAction} key={s}>
              <input type="hidden" name="id" value={app.id} /><input type="hidden" name="stage" value={s} /><input type="hidden" name="back" value={here} />
              <SubmitButton className={`btn sm ${s === "offer" ? "mint" : s === "rejected" || s === "withdrawn" ? "ghost" : ""}`} pendingText="…">{STAGE_LABELS[s]}</SubmitButton>
            </form>
          ))}
        </div>
      </Card>

      <div className="grid side-by">
        <Card tone="sky">
          <h2>Details</h2>
          <form action={updateApplicationAction} className="form">
            <input type="hidden" name="id" value={app.id} />
            <div className="fields">
              <label className="field"><span>Company</span><input name="company" defaultValue={app.company} required maxLength={120} /></label>
              <label className="field"><span>Role</span><input name="role" defaultValue={app.role} required maxLength={160} /></label>
              <label className="field"><span>Link</span><input name="url" type="url" defaultValue={app.url} maxLength={500} /></label>
              <label className="field"><span>Source</span><input name="source" defaultValue={app.source} maxLength={80} /></label>
              <label className="field"><span>Location</span><input name="location" defaultValue={app.location} maxLength={120} /></label>
              <label className="field"><span>Pay</span><input name="salaryNote" defaultValue={app.salaryNote} maxLength={120} /></label>
              <label className="field"><span>Applied on</span><input type="date" name="appliedOn" defaultValue={app.appliedOn ?? ""} /></label>
              <label className="field"><span>Follow up on</span><input type="date" name="followUpOn" defaultValue={app.followUpOn ?? ""} /></label>
              <label className="field"><span>Contact</span>
                <select name="contactId" defaultValue={app.contactId ?? ""}><option value="">—</option>{contacts.map((c) => <option key={c.id} value={c.id}>{c.name}{c.company ? ` (${c.company})` : ""}</option>)}</select>
              </label>
              <label className="field"><span>Resume used</span>
                <select name="resumeId" defaultValue={app.resumeId ?? ""}><option value="">—</option>{resumes.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>
              </label>
            </div>
            <label className="field"><span>Notes</span><textarea name="notes" defaultValue={app.notes} maxLength={4000} /></label>
            <label className="field"><span>Cover letter draft</span><textarea name="coverLetter" defaultValue={app.coverLetter} rows={8} maxLength={10000} /></label>
            <div className="row"><SubmitButton className="btn mint">Save</SubmitButton></div>
          </form>
          <form action={deleteApplicationAction} style={{ marginTop: 14 }}>
            <input type="hidden" name="id" value={app.id} />
            <SubmitButton className="btn sm danger" pendingText="…">Delete application</SubmitButton>
          </form>
        </Card>

        <div className="stack">
          <Card tone="lav">
            <h2>Interviews &amp; prep</h2>
            {interviews.length === 0 && <p className="muted">None scheduled yet.</p>}
            {interviews.map((i) => (
              <form action={updateInterviewNotesAction} className="form" key={i.id} style={{ marginBottom: 14 }}>
                <input type="hidden" name="id" value={i.id} /><input type="hidden" name="applicationId" value={app.id} />
                <b>{i.kind} · {formatShortDate(i.scheduledOn)}{i.scheduledTime ? ` at ${i.scheduledTime}` : ""}</b>
                <label className="field"><span>Prep notes</span><textarea name="prepNotes" defaultValue={i.prepNotes} rows={4} maxLength={8000} placeholder="research, stories to tell, questions to ask…" /></label>
                <label className="field"><span>Debrief</span><textarea name="debrief" defaultValue={i.debrief} rows={3} maxLength={8000} placeholder="how did it go?" /></label>
                <div><SubmitButton className="btn sm mint" pendingText="…">Save notes</SubmitButton></div>
              </form>
            ))}
            <details>
              <summary>Schedule an interview</summary>
              <form action={addInterviewAction} className="form" style={{ marginTop: 10 }}>
                <input type="hidden" name="applicationId" value={app.id} />
                <div className="fields">
                  <label className="field"><span>Date</span><input type="date" name="scheduledOn" defaultValue={today} required /></label>
                  <label className="field"><span>Time</span><input type="time" name="scheduledTime" /></label>
                  <label className="field"><span>Kind</span><input name="kind" defaultValue="Interview" maxLength={60} /></label>
                </div>
                <label className="field"><span>Prep notes</span><textarea name="prepNotes" rows={3} maxLength={8000} /></label>
                <div><SubmitButton className="btn sm pink">Schedule</SubmitButton></div>
              </form>
            </details>
          </Card>

          <Card tone="mint">
            <h2>Timeline</h2>
            <ul className="list">{events.map((e, i) => <li className="item" key={i}><div className="grow"><b>{e.kind}</b><small>{e.note}</small></div><small>{formatShortDate(e.occurredOn)}</small></li>)}</ul>
          </Card>
        </div>
      </div>
    </>
  );
}
