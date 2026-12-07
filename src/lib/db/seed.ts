import type { DB } from "./client";

/**
 * First-run defaults drawn from what the owner told us: hourly rates (Inc $20, job #2 $22,
 * contracting $25), the Inc sheet layout, Mon/Fri 2-hour job-application blocks.
 * Everything here is editable in the app.
 */
export async function seedIfEmpty(db: DB): Promise<void> {
  const has = (await db.prepare("SELECT COUNT(*) AS n FROM workspaces").get()) as { n: number };
  if (has.n > 0) return;
  const now = new Date().toISOString();

  await db.transaction(async () => {
    const ws = db.prepare(
      "INSERT INTO workspaces (slug, name, emoji, color, kind, income_type, default_rate_cents, sort) VALUES (?,?,?,?,?,?,?,?)",
    );
    const inc = (await ws.run("inc", "Launchpad Inc.", "🌼", "#ff9ec4", "inc", "1099", 2000, 1)).lastInsertRowid;
    await ws.run("job2", "Part-time job #2", "🍓", "#ffb98a", "job2", "w2", 2200, 2);
    await ws.run("contracting", "Contracting", "🔧", "#9fd8c4", "contracting", "1099", 2500, 3);
    await ws.run("jobhunt", "Job hunt", "🎯", "#b8a6f5", "jobhunt", "none", 0, 4);
    await ws.run("personal", "Personal", "🌙", "#f6d77f", "personal", "none", 0, 5);

    const proj = db.prepare(
      "INSERT INTO projects (workspace_id, name, invoice_label, billing_type, sheet_tab, sheet_layout, created_at) VALUES (?,?,?,?,?,?,?)",
    );
    await proj.run(inc, "One Off Apparel", "One Off Apparel", "hourly", "One Off Apparel AI", "standard", now);
    await proj.run(inc, "LP Teaching and PD", "LP Teaching and PD", "hourly", "LP Teaching and PD", "standard", now);

    const set = db.prepare("INSERT INTO settings (key, value) VALUES (?, ?)");
    const defaults: Record<string, string> = {
      person_name: "Yara",
      timezone: "America/New_York",
      bill_to: "Building21",
      business_name: "",
      payment_terms: "",
      invoice_footer: "Thank you for your business!",
      savings_min: "0.70",
      savings_max: "0.80",
      savings_plan: "0.75",
      weekly_applications_goal: "5",
      weekly_jobhunt_hours_goal: "4",
      sheet_target: "sandbox",
      sheet_id: "1IME_dMlV4uSTOk_U622ApQl6eFfPNMYneE_9zGpDNQE",
      round_minutes: "0",
    };
    for (const [k, v] of Object.entries(defaults)) await set.run(k, v);

    const jobhunt = (await db.prepare("SELECT id FROM workspaces WHERE slug = 'jobhunt'").get()) as { id: number };
    await db.prepare(
      "INSERT INTO recurring_blocks (title, weekdays, start_time, duration_min, workspace_id, activity) VALUES (?,?,?,?,?,?)",
    ).run("Job applications", "1,5", "10:00", 120, jobhunt.id, "Applications");
  })();
}
