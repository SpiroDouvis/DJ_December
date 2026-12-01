import type { Game, Me } from "@/lib/data";
import type { Submission } from "@/lib/game";
import { EmoteBar } from "./EmoteBar";

/** The emote bar for one song. Players can react to anyone's song but their own. */
export function SongEmotes({ game, me, submission }: { game: Game; me: Me; submission: Submission }) {
  const names = Object.fromEntries([...game.players, ...game.judges].map((p) => [p.id, p.name]));
  return (
    <EmoteBar
      submissionId={submission.id}
      reactions={game.reactions.filter((r) => r.submissionId === submission.id)}
      meId={me.id}
      names={names}
      canReact={submission.playerId !== me.id}
    />
  );
}
