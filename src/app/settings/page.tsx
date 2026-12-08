import { getDb } from "@/lib/db/client";
import { SubmitButton } from "@/components/client";
import { Card, PageHead, Pill, Toast } from "@/components/ui";
import { googleConfigured, isConnected } from "@/lib/integrations/google";
import { getSettings } from "@/lib/services/settings";
import { listWorkspaces } from "@/lib/services/workspaces";
import { one, type Search } from "@/lib/web";
import { disconnectGoogleAction, resetMoneyAction, saveSettingsAction, saveWorkspaceAction } from "../actions";
import { Sticker, withIcons } from "@/components/Sticker";

export const dynamic = "force-dynamic";
export const metadata = { title: "Settings" };

export default async function SettingsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const db = await getDb();
  const s = await getSettings(db);
  const workspaces = (await listWorkspaces(db)).filter((w) => w.kind !== "personal" && w.kind !== "jobhunt");
  const configured = googleConfigured();
  const connected = await isConnected(db);
  const authOn = Boolean(process.env.NOOK_PASSWORD_HASH);

  return (
    <>
      <Toast ok={one(sp.ok)} error={one(sp.e)} />
      <PageHead title="⚙️ Settings" sub="Make Nook feel like yours." />

      <div className="grid cols-2">
        <Card tone="butter">
          <h2>You &amp; your invoices</h2>
          <form action={saveSettingsAction} className="form">
            <div className="fields">
              <label className="field"><span>Name in the sheet&apos;s Person column</span><input name="personName" defaultValue={s.personName} required maxLength={60} /></label>
              <label className="field"><span>Time zone</span><input name="timezone" defaultValue={s.timezone} required /></label>
              <label className="field"><span>Round timer to</span>
                <select name="roundMinutes" defaultValue={String(s.roundMinutes)}>{[0, 5, 6, 10, 15, 30].map((n) => <option key={n} value={n}>{n === 0 ? "exact seconds" : `${n} minutes`}</option>)}</select>
              </label>
            </div>
            <label className="field"><span>Bill to (appears on invoices)</span><textarea name="billTo" defaultValue={s.billTo} rows={3} maxLength={500} /></label>
            <div className="fields">
              <label className="field"><span>Your business name (optional)</span><input name="businessName" defaultValue={s.businessName} maxLength={120} /></label>
              <label className="field"><span>Invoice footer</span><input name="invoiceFooter" defaultValue={s.invoiceFooter} maxLength={200} /></label>
            </div>
            <label className="field"><span>Payment terms (optional)</span><input name="paymentTerms" defaultValue={s.paymentTerms} maxLength={300} placeholder="Payment due within 15 days…" /></label>
            <h3>Money rules</h3>
            <div className="fields">
              <label className="field"><span>Save at least %</span><input name="savingsMin" type="number" min={0} max={100} step={1} defaultValue={Math.round(s.savingsMin * 100)} /></label>
              <label className="field"><span>Save up to %</span><input name="savingsMax" type="number" min={0} max={100} step={1} defaultValue={Math.round(s.savingsMax * 100)} /></label>
              <label className="field"><span>Tax set-aside minimum %</span><input name="taxFloor" type="number" min={0} max={60} step={1} defaultValue={Math.round(s.taxFloor * 100)} /></label>
            </div>
            <p className="tiny">Common advice for self-employed income is to set aside 25–30%. The app uses the higher of your computed rate and this minimum.</p>
            <h3>Job hunt goals</h3>
            <div className="fields">
              <label className="field"><span>Applications / week</span><input name="weeklyApplicationsGoal" type="number" min={0} max={200} defaultValue={s.weeklyApplicationsGoal} /></label>
              <label className="field"><span>Job-hunt hours / week</span><input name="weeklyJobhuntHoursGoal" type="number" min={0} max={80} step="0.5" defaultValue={s.weeklyJobhuntHoursGoal} /></label>
            </div>
            <h3>Sheet</h3>
            <div className="fields">
              <label className="field"><span>Send hours to</span>
                <select name="sheetTarget" defaultValue={s.sheetTarget}><option value="sandbox">Practice sheet (safe)</option><option value="google">Live Google sheet</option></select>
              </label>
              <label className="field"><span>Google Sheet ID</span><input name="sheetId" defaultValue={s.sheetId} placeholder="from the sheet's URL" /></label>
            </div>
            <div><SubmitButton className="btn pink">Save settings</SubmitButton></div>
          </form>
        </Card>

        <div className="stack">
          <Card tone="sky">
            <h2>Google</h2>
            {!configured ? (
              <>
                <p>Google isn&apos;t set up yet, so Nook uses the <b>practice sheet</b> and you can download your calendar blocks as a file. Both are fully usable.</p>
                <p className="tiny muted">To go live, add a Google OAuth client to <code>.env.local</code> (see the README, section &ldquo;Connect Google&rdquo;).</p>
              </>
            ) : connected ? (
              <>
                <p><Pill tone="mint">connected <Sticker name="check" /></Pill> Nook can append rows to your sheet and add calendar events.</p>
                <form action={disconnectGoogleAction}><SubmitButton className="btn sm ghost" pendingText="…">Disconnect</SubmitButton></form>
              </>
            ) : (
              <>
                <p>Ready to connect. Nook asks only for Sheets and Calendar-events access.</p>
                <a className="btn sky" href="/api/google/connect">Connect Google</a>
              </>
            )}
          </Card>

          <Card tone="mint">
            <h2>Workspaces &amp; rates</h2>
            <ul className="list">
              {workspaces.map((w) => (
                <li key={w.id}>
                  <form action={saveWorkspaceAction} className="item" style={{ flexWrap: "wrap" }}>
                    <input type="hidden" name="id" value={w.id} />
                    <span aria-hidden>{withIcons(w.emoji)}</span>
                    <input name="name" defaultValue={w.name} aria-label="Workspace name" style={{ flex: "1 1 140px" }} maxLength={60} required />
                    <input name="rate" defaultValue={(w.defaultRateCents / 100).toFixed(2)} aria-label="Default hourly rate" inputMode="decimal" style={{ width: 90 }} />
                    <small>/hr</small>
                    <SubmitButton className="btn sm mint" pendingText="…">Save</SubmitButton>
                  </form>
                </li>
              ))}
            </ul>
          </Card>

          <Card tone="lav">
            <h2>Privacy</h2>
            <p>Your data lives in your Postgres database (<b>Neon</b> when deployed, an embedded one on this computer in local dev). Nothing else is sent anywhere unless you connect Google.</p>
            <p>Password protection: {authOn ? <Pill tone="mint">on</Pill> : <Pill>off (fine for local use)</Pill>}</p>
            {!authOn && <p className="tiny muted">Before putting Nook on the internet or opening it on your phone over Wi-Fi, set <code>NOOK_PASSWORD_HASH</code> (README → Security).</p>}
          </Card>

          <Card tone="pink">
            <h2>Reset money</h2>
            <p>Sets savings, taxes and spending back to <b>$0</b> and <b>deletes every income entry, spending transaction and recorded tax payment</b>. Past months you add afterwards feed the tax estimate only; they don&apos;t move your balances, so set those by double-clicking the cards on the Money page. Invoices, time entries, tasks and the job hunt are not touched. This can&apos;t be undone.</p>
            <form action={resetMoneyAction} className="form">
              <label className="field"><span>Type RESET to confirm</span><input name="confirm" autoComplete="off" required /></label>
              <div><SubmitButton className="btn" pendingText="Resetting…">Reset money to $0</SubmitButton></div>
            </form>
          </Card>
        </div>
      </div>
    </>
  );
}
