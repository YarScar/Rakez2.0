import { notFound } from "next/navigation";
import { Bubbles } from "@/components/play/Bubbles";
import { Cake } from "@/components/play/Cake";
import { Calm } from "@/components/play/Calm";
import { Candles } from "@/components/play/Candles";
import { Copycat } from "@/components/play/Copycat";
import { Globe } from "@/components/play/Globe";
import { Laser } from "@/components/play/Laser";
import { Mice } from "@/components/play/Mice";
import { Notes } from "@/components/play/Notes";
import { Paint } from "@/components/play/Paint";
import { Pet } from "@/components/play/Pet";
import { Tower } from "@/components/play/Tower";
import { Treats } from "@/components/play/Treats";
import { PageHead } from "@/components/ui";
import { ACTIVITIES, type ActivityKey } from "@/lib/domain/play";

const GAMES: Record<ActivityKey, React.ReactNode> = {
  candles: <Candles />,
  notes: <Notes />,
  calm: <Calm />,
  cake: <Cake />,
  bubbles: <Bubbles />,
  treats: <Treats />,
  paint: <Paint />,
  mice: <Mice />,
  laser: <Laser />,
  pet: <Pet />,
  tower: <Tower />,
  globe: <Globe />,
  copycat: <Copycat />,
};

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ activity: string }> }) {
  const { activity } = await params;
  return { title: Object.hasOwn(ACTIVITIES, activity) ? ACTIVITIES[activity as ActivityKey].title : "Paw breaks" };
}

export default async function PlayActivityPage({ params }: { params: Promise<{ activity: string }> }) {
  const { activity } = await params;
  if (!Object.hasOwn(ACTIVITIES, activity)) notFound();
  const key = activity as ActivityKey;
  return (
    <>
      <PageHead title={`🧶 ${ACTIVITIES[key].title}`} sub={ACTIVITIES[key].blurb} />
      {GAMES[key]}
    </>
  );
}
