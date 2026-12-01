import type { DayOutcome, Rating, Submission } from "./game";
import type { GameDate } from "./time";

/** A song gets into the Hall of Fame when its average rating is at least this. */
export const HALL_OF_FAME_MIN = 8.5;

export type HallOfFameEntry = {
  submission: Submission;
  date: GameDate;
  round: number;
  /** The song's average rating from everyone who rated it. */
  average: number;
  ratingCount: number;
  /** Whether it won its day. */
  winner: boolean;
};

/**
 * Songs that averaged 8.5 or more from everyone who rated them. Only revealed
 * rounds count, so a song gets in the moment its day's results come out and no
 * hidden rating ever shows early. Tiebreak songs count too. Best first, then
 * newest first.
 */
export function hallOfFame(outcomes: DayOutcome[], ratings: Rating[]): HallOfFameEntry[] {
  const entries: HallOfFameEntry[] = [];
  for (const outcome of outcomes) {
    for (const round of outcome.rounds) {
      if (!round.revealed) continue;
      const raterIds = new Set(round.raters.map((p) => p.id));
      for (const submission of round.submissions) {
        const scores = ratings
          .filter((r) => r.submissionId === submission.id && raterIds.has(r.raterId))
          .map((r) => r.score);
        if (scores.length === 0) continue;
        const average = scores.reduce((a, b) => a + b, 0) / scores.length;
        if (average < HALL_OF_FAME_MIN) continue;
        entries.push({
          submission,
          date: outcome.date,
          round: round.round,
          average,
          ratingCount: scores.length,
          winner: outcome.winner?.id === submission.id,
        });
      }
    }
  }
  return entries.sort(
    (a, b) => b.average - a.average || b.date.localeCompare(a.date) || a.round - b.round,
  );
}
