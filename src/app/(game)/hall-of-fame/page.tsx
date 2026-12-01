import { HallOfFameView } from "@/components/HallOfFameView";
import { loadGame, requireMe } from "@/lib/data";

export const dynamic = "force-dynamic";

export default async function HallOfFamePage() {
  const me = await requireMe();
  const game = await loadGame();
  return <HallOfFameView game={game} me={me} />;
}
