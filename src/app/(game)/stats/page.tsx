import { StatsView } from "@/components/StatsView";
import { loadGame, requirePlayer } from "@/lib/data";

export const dynamic = "force-dynamic";

export default async function StatsPage() {
  await requirePlayer();
  const game = await loadGame();
  return <StatsView game={game} />;
}
