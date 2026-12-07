import Link from "next/link";
import { Mascot } from "@/components/Mascot";
import { Card, PageHead, Pill, Stat } from "@/components/ui";
import { getDb } from "@/lib/db/client";
import { formatShortDate } from "@/lib/domain/dates";
import { ACTIVITIES, ACTIVITY_KEYS, catByKey } from "@/lib/domain/play";
import { playStats, recentSessions } from "@/lib/services/play";

export const dynamic = "force-dynamic";
export const metadata = { title: "Paw breaks" };

const TONES = { candles: "pink", notes: "sky", calm: "mint", cake: "butter", bubbles: "sky", treats: "lav", paint: "pink", mice: "mint", laser: "pink", pet: "butter", tower: "sky", globe: "lav", copycat: "mint" } as const;
const SCENES = { candles: "Pinch & carry", notes: "Slide & listen", calm: "Open & breathe", cake: "Pinch & spin", bubbles: "Poke & pop", treats: "Slide & catch", paint: "Pinch & paint", mice: "Poke & boop", laser: "Follow the dot", pet: "Wave & pet", tower: "Pinch & stack", globe: "Wave & shake", copycat: "Watch & repeat" } as const;

export default async function PlayPage() {
  const db = await getDb();
  const stats = await playStats(db);
  const recent = await recentSessions(db, 6);

  return (
    <>
      <PageHead title="🧶 Paw breaks" sub="Little hand games for when your brain wants a stretch. Win points, collect cats.">
        <Link className="btn" href="/play/album">
          Cat album · {stats.collected}/{stats.totalCats}
        </Link>
      </PageHead>

      <div className="hero" style={{ marginBottom: 26 }}>
        <Mascot mood={stats.playedToday ? "party" : "happy"} className="mascot" />
        <p className="bubble hand">
          {stats.playedToday ? "you already took a break today. a second one is allowed. the cat checked." : "five minutes of silly hand things. the inbox will survive."}
        </p>
      </div>

      <div className="grid cols-3">
        {ACTIVITY_KEYS.map((k) => (
          <Card key={k} tone={TONES[k]}>
            <h2>{ACTIVITIES[k].title}</h2>
            <p className="hand" style={{ fontSize: "1.25rem", margin: "0 0 6px" }}>
              {SCENES[k]}
            </p>
            <p className="muted">{ACTIVITIES[k].blurb}</p>
            <div className="row between" style={{ marginTop: 14 }}>
              <Pill tone={TONES[k]}>{ACTIVITIES[k].seconds}s</Pill>
              <small>
                best: <b>{stats.best[k]}</b>
              </small>
            </div>
            <Link href={`/play/${k}`} className="btn pink" style={{ marginTop: 14 }}>
              Play
            </Link>
          </Card>
        ))}
      </div>

      <div className="grid cols-4" style={{ marginTop: 6 }}>
        <Stat label="day streak" value={stats.streak} hint={stats.streak > 0 ? "keep the paws moving" : "start one today"} tone="butter" />
        <Stat label="points" value={stats.totalPoints} hint={`${stats.sessions} ${stats.sessions === 1 ? "round" : "rounds"} played`} tone="lav" />
        <Stat label="cats found" value={`${stats.collected}/${stats.totalCats}`} hint="win points to find more" tone="pink" />
        <Card>
          <div className="stat">
            <span>private by design</span>
          </div>
          <small>Your camera stays in this browser tab. Nothing is recorded, uploaded, or saved but your score.</small>
        </Card>
      </div>

      {recent.length > 0 && (
        <Card className="no-print" style={{ marginTop: 26 }}>
          <h2>Recent rounds</h2>
          <ul className="list">
            {recent.map((r) => {
              const cat = r.rewardKey ? catByKey(r.rewardKey) : undefined;
              return (
                <li className="item" key={r.id}>
                  <div className="grow">
                    <b>{ACTIVITIES[r.activity].title}</b>
                    <small>
                      {formatShortDate(r.playedOn)} · {r.input === "hand" ? "with hand" : "mouse / touch"}
                    </small>
                  </div>
                  <Pill tone={r.points > 0 ? "mint" : undefined}>+{r.points}</Pill>
                  {cat && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img className="mini-cat" src={cat.src} alt={cat.title} />
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </>
  );
}
