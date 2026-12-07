# nook 🏡

A cozy, personal life-management app: tasks and projects, a time tracker, an
automated (but always-confirmed) timesheet sync, cute invoice PDFs, income and
tax set-asides, spending tracking, and a full job-hunt toolkit.

Runs on Postgres: an embedded one locally, Neon or Supabase (free tiers) when deployed.

## Run it

```powershell
npm install
npm run dev            # http://localhost:3000
npm run seed:demo      # optional: fill a database with sample data first
```

Locally, with no `DATABASE_URL` set, data lives in an embedded Postgres in `./data/pglite`. Set `DATABASE_URL` (Neon pooled URL, Supabase pooler URL, any Postgres) to use a hosted database instead; tables are created and seeded on first request.

Use it on your phone: run it on your laptop and open `http://<laptop-ip>:3000` on the same Wi-Fi, or deploy to Vercel with `DATABASE_URL`, `NOOK_SECRET` and `NOOK_PASSWORD_HASH` set (see Security first).

## Checks

```powershell
npm run check          # typecheck + lint + tests
npm run audit          # npm audit (dependencies)
```

## Paw breaks (hand games and cat rewards)

Ported from the original Rakez app: thirteen short games you can play with your webcam (hand tracking) or with mouse/touch.

- **Birthday candles:** pinch a candle, carry it, drop it on the cake.
- **Note match:** slide your finger across eight keys to find the note that is asked for.
- **Calming flow:** open your hand as you breathe in, soften it as you breathe out (new: this one actually reads your hand).
- **Spin the cake:** pinch and drag sideways to spin a 3D birthday cake (three.js). Every quarter turn is a confetti burst and a "yippie" (`public/play/rotate.mp3`; model `public/play/cake.glb`, from the Interactive Birthday Cake project).
- **Bubble pop:** poke floating bubbles with your fingertip. Small ones are worth double.
- **Fish catch:** slide your hand left and right so the cat catches fish and dodges socks.
- **Paw painting:** pinch to paint; points for every patch of the page you cover.
- **Whack-a-mouse:** boop mice as they peek out of nine holes.
- **Laser chase:** keep your fingertip on a wandering red dot.
- **Pet the cat:** sweep your hand back and forth over a very important cat.
- **Block tower (3D):** pinch to drop sliding blocks and build a tower; sloppy drops get trimmed.
- **Snow globe (3D):** wave your hand to shake a snow globe.
- **Copycat:** watch a growing pattern of pads and play it back.
- Every round with at least one point draws a random cat from the album. Cats you have not found yet come first; after that you get repeats.
- Scores and the album live in the same database (`play_sessions`, `cat_collection`). The server caps points per game, so a tampered request can't inflate scores.
- **Privacy:** hand tracking (MediaPipe) runs entirely in your browser. The model files are served from this app (`public/mediapipe`, copied from `node_modules` by `npm install`), so nothing is fetched from a CDN, and video is never uploaded. Camera access needs `localhost` or HTTPS.
- Cat images are in `public/cats`. To add more, drop in a PNG and add a title in `src/lib/domain/play.ts`.

## The sheet sync (read this before going live)

- Nothing is ever written without a preview and your confirmation, per day or per week.
- **Practice mode is the default.** "Sending" writes to a private copy inside Nook. Switch to the live sheet in Settings only after you've tried the flow.
- The live writer is append-only: it finds the first empty row (using columns A:D) and writes only the cells you previewed through Sheets `values:batchUpdate`. It never inserts or appends rows, so the pivot tables on the right of each tab are untouched.
- Safety rails: duplicate detection, a tab allowlist, a 200-row cap, refusal to overwrite a header or a filled row, formula-injection sanitizing, plan recomputed at confirm time, sent entries are locked, every push is logged.
- **First live run:** point Settings at a *copy* of the workbook and check the result before pointing it at the real one.

## Connect Google (optional; needed only for the live sheet and Calendar)

1. Google Cloud Console: create a project, enable the **Google Sheets API** and **Google Calendar API**.
2. Create an OAuth client (Web). Add redirect URI `http://localhost:3000/api/google/callback`.
3. Put the values in `.env.local` (see `.env.example`): `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, and a random `NOOK_SECRET` (32+ chars; encrypts your tokens at rest).
4. Settings → Connect Google.

All of this is free. Calendar reminders also work without Google: Settings has an `.ics` download/subscribe link for your Mon/Fri application blocks.

## Security

- Local-only by default with no login. Before exposing it beyond your own machine, turn on the password gate:

  ```powershell
  npm run hash-password -- "a long passphrase"
  ```

  Paste the printed `NOOK_PASSWORD_HASH` and `NOOK_SECRET` into `.env.local`.
- Google tokens are AES-256-GCM encrypted at rest. Security headers are set in `next.config.ts`. Inputs are validated with zod; SQL is parameterized.

## Taxes (planning only, not advice)

The estimator uses 2026 federal brackets, self-employment tax, QBI, PA 3.07% and Philadelphia wage/net-profits tax, for a single filer. The numbers were entered from memory of published figures: **verify them (and BIRT, which is excluded) with a CPA** and edit `src/lib/domain/tax.ts` if anything is off. The set-aside rate is the marginal tax attributable to your 1099 income divided by net profit, annualized from year-to-date.

## Evals

There are no LLM features, so there is nothing to eval yet. The nearest thing to a golden test is `tests/invoice.test.ts`, which reproduces invoice INV-005 to the cent. If AI features are added (e.g., auto-categorizing spending), add an eval set alongside.

## Layout

```
src/lib/domain/        pure logic (money, tax, invoice, sheet planning, ...)
src/lib/services/      database-backed operations, validated with zod
src/lib/integrations/  Google Sheets/Calendar + the practice sheet
src/lib/db/            migrations (append-only) and seed
src/app/               pages, server actions, API routes
tests/                 vitest; embedded Postgres (PGlite) per test file
```

Spending is manual today. Transactions have a `source` + `external_id` unique key, so a bank connection or CSV import can be added later without duplicates.
