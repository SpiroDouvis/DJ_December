import { StatsView } from "@/components/StatsView";
import { loadGame, requireMe } from "@/lib/data";

export const dynamic = "force-dynamic";

export default async function StatsPage() {
  // Guest judges can look at the stats too. Nothing on this page changes anything.
  await requireMe();
  const game = await loadGame();
  return <StatsView game={game} />;
}
