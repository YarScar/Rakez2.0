import Link from "next/link";
import { Empty, PageHead } from "@/components/ui";
import { getDb } from "@/lib/db/client";
import { formatShortDate } from "@/lib/domain/dates";
import { getAlbum } from "@/lib/services/play";
import { today as dayIn } from "@/lib/services/settings";

export const dynamic = "force-dynamic";
export const metadata = { title: "Cat album" };

const TILTS = [-2.2, 1.6, -0.8, 2.4, -1.5, 0.9];

export default async function AlbumPage() {
  const db = await getDb();
  const album = await getAlbum(db);
  const wonDay = new Map<string, string>();
  for (const c of album) if (c.collected && c.firstWonAt) wonDay.set(c.key, await dayIn(db, new Date(c.firstWonAt)));
  const found = album.filter((c) => c.collected).length;
  return (
    <>
      <PageHead title="🐱 Cat album" sub={`${found} of ${album.length} found. Every round with points earns a surprise cat.`}>
        <Link className="btn pink" href="/play">
          Play for more
        </Link>
      </PageHead>
      {found === 0 && (
        <div className="card" style={{ marginBottom: 26 }}>
          <Empty emoji="🫧">No cats yet. Play a round and score at least one point.</Empty>
        </div>
      )}
      <div className="album">
        {album.map((c, i) => (
          <figure key={c.key} className={`polaroid ${c.collected ? "" : "locked"}`} style={{ ["--tilt" as string]: `${TILTS[i % TILTS.length]}deg` }}>
            {c.collected ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={c.src} alt={c.title} loading="lazy" />
            ) : (
              <div className="mystery" role="img" aria-label="Not found yet">
                ?
              </div>
            )}
            <figcaption className="hand">
              {c.collected ? c.title : "a mystery cat"}
              {c.collected && c.firstWonAt && (
                <small>
                  {" "}
                  · won {c.timesWon}× · first {formatShortDate(wonDay.get(c.key) ?? "")}
                </small>
              )}
            </figcaption>
          </figure>
        ))}
      </div>
    </>
  );
}
