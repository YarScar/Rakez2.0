import type { DB } from "@/lib/db/client";

/**
 * Minimal surface the sync service needs from a spreadsheet. Two implementations:
 *  - SandboxSheets: stored in the local database, safe to experiment with (the default)
 *  - GoogleSheets: the real workbook through the Sheets REST API
 */
export interface SheetsClient {
  readonly kind: "sandbox" | "google";
  listTabs(): Promise<string[]>;
  /** Columns A:F of a tab, header included, as displayed text. */
  readValues(tab: string): Promise<string[][]>;
  /** Write each range exactly once. Must never insert rows or touch cells outside the ranges. */
  writeRanges(updates: { range: string; values: string[] }[]): Promise<void>;
}

const HEADERS: Record<string, string[]> = {
  default: ["Date", "Person", "Hours", "Activity", "Notes"],
};

export class SandboxSheets implements SheetsClient {
  readonly kind = "sandbox" as const;
  constructor(
    private readonly db: DB,
    private readonly knownTabs: () => Promise<string[]>,
  ) {}

  async listTabs(): Promise<string[]> {
    return this.knownTabs();
  }

  async readValues(tab: string): Promise<string[][]> {
    const rows = (await this.db
      .prepare("SELECT row_number, values_json FROM sandbox_sheet_rows WHERE tab = ? ORDER BY row_number")
      .all(tab)) as { row_number: number; values_json: string }[];
    const out: string[][] = [HEADERS.default!];
    for (const r of rows) {
      while (out.length < r.row_number - 1) out.push([]);
      out[r.row_number - 1] = JSON.parse(r.values_json) as string[];
    }
    return out;
  }

  async writeRanges(updates: { range: string; values: string[] }[]): Promise<void> {
    const ins = this.db.prepare(
      "INSERT INTO sandbox_sheet_rows (tab, row_number, values_json) VALUES (?,?,?) ON CONFLICT(tab,row_number) DO NOTHING",
    );
    await this.db.transaction(async () => {
      for (const u of updates) {
        const m = /^'((?:[^']|'')+)'!A(\d+):[EF]\d+$/.exec(u.range);
        if (!m) throw new Error(`Unsupported range ${u.range}`);
        const info = await ins.run(m[1]!.replace(/''/g, "'"), Number(m[2]), JSON.stringify(u.values));
        if (info.changes === 0) throw new Error(`Row ${m[2]} is already filled in ${m[1]}; refusing to overwrite.`);
      }
    })();
  }
}

export type TokenProvider = () => Promise<string>;

const API = "https://sheets.googleapis.com/v4/spreadsheets";

export class GoogleSheets implements SheetsClient {
  readonly kind = "google" as const;
  constructor(
    private readonly spreadsheetId: string,
    private readonly token: TokenProvider,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {
    if (!/^[A-Za-z0-9_-]{20,100}$/.test(spreadsheetId)) throw new Error("Invalid spreadsheet id");
  }

  private async call<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await this.fetchImpl(`${API}/${this.spreadsheetId}${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${await this.token()}`, "Content-Type": "application/json", ...(init?.headers ?? {}) },
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new Error(`Google Sheets ${res.status}: ${body.slice(0, 300)}`);
    }
    return (await res.json()) as T;
  }

  async listTabs(): Promise<string[]> {
    const data = await this.call<{ sheets: { properties: { title: string } }[] }>("?fields=sheets.properties.title");
    return data.sheets.map((s) => s.properties.title);
  }

  async readValues(tab: string): Promise<string[][]> {
    const range = encodeURIComponent(`'${tab.replace(/'/g, "''")}'!A:F`);
    const data = await this.call<{ values?: string[][] }>(`/values/${range}?valueRenderOption=FORMATTED_VALUE&majorDimension=ROWS`);
    return data.values ?? [];
  }

  async writeRanges(updates: { range: string; values: string[] }[]): Promise<void> {
    if (updates.length === 0) return;
    // values:batchUpdate writes exactly the given cells; it never inserts rows.
    await this.call("/values:batchUpdate", {
      method: "POST",
      body: JSON.stringify({
        valueInputOption: "USER_ENTERED",
        data: updates.map((u) => ({ range: u.range, majorDimension: "ROWS", values: [u.values] })),
      }),
    });
  }
}
