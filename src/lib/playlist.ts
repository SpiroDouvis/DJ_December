// The Playlist tab: every song sent so far, day by day.
import { outcomeOn, shuffledForDisplay, type GameState, type Submission } from "./game";
import type { GameDate } from "./time";

export type PlaylistEntry = {
  submission: Submission;
  round: number;
  /** Whether this song's round has its results out. Until then who sent it stays hidden. */
  revealed: boolean;
  /** Who sent it: null while the round is hidden, unless it's the viewer's own song. */
  senderId: string | null;
  /** Its place in its round once revealed (the admin's ranking when they set one). */
  rank: number | null;
  /** Whether it won its day. */
  winner: boolean;
};

export type PlaylistDay = { date: GameDate; entries: PlaylistEntry[] };

/**
 * Every song sent for days that have opened, newest day first. Songs queued for
 * days that haven't opened are left out, and so is who sent a song until its
 * round's results are out, so the playlist never gives away what the rating
 * screens keep anonymous.
 */
export function buildPlaylist(state: GameState, open: GameDate[], viewerId: string): PlaylistDay[] {
  return [...open]
    .reverse()
    .map((date) => {
      const outcome = outcomeOn(state, date);
      const entries = outcome.rounds.flatMap((status) => {
        const override = status.round === 1 ? outcome.override : null;
        const rankOf = new Map(
          (status.results ?? []).map((r) => [r.submission.id, override?.get(r.submission.id) ?? r.rank]),
        );
        const list = status.revealed
          ? [...status.submissions].sort((a, b) => rankOf.get(a.id)! - rankOf.get(b.id)!)
          : shuffledForDisplay(status.submissions);
        return list.map(
          (submission): PlaylistEntry => ({
            submission,
            round: status.round,
            revealed: status.revealed,
            senderId: status.revealed || submission.playerId === viewerId ? submission.playerId : null,
            rank: status.revealed ? rankOf.get(submission.id)! : null,
            winner: outcome.winner?.id === submission.id,
          }),
        );
      });
      return { date, entries };
    })
    .filter((d) => d.entries.length > 0);
}
