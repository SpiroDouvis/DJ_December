import type { GameDate } from "./time";

export type Player = {
  id: string;
  name: string;
  /** The first game day this player takes part in. */
  joinedOn: GameDate;
};

export type Submission = {
  id: string;
  playerId: string;
  date: GameDate;
  /** 1 for the day's main round, 2 and up for tiebreaks. */
  round: number;
  songId: string;
};

export type Rating = {
  submissionId: string;
  raterId: string;
  score: number;
};

/**
 * What an admin set up for a day on the calendar. A solo day has one player as
 * the only rater, and that player sends no song. A guest judge day has one or
 * more guest judges (people who aren't players) rate every song instead of the
 * players, and the judges' average decides it.
 */
export type DaySpecial = { soloPlayerId: string | null; judgeIds: string[] };

/** Who rates a day, once the day's special setup is checked against who's playing. */
export type DayVoting =
  | { kind: "normal" }
  | { kind: "solo"; player: Player }
  | { kind: "judges"; judges: Player[] };

export const NORMAL_DAY: DayVoting = { kind: "normal" };

/** How a round's songs are scored: the sum of ratings, or their average (guest judge days). */
export type Scoring = "total" | "average";

/**
 * Everything needed to play out any day. Players are the people who send songs;
 * judges are guest judges, who only rate on the days they're brought in for.
 */
export type GameState = {
  players: Player[];
  judges: Player[];
  submissions: Submission[];
  ratings: Rating[];
  specials: Map<GameDate, DaySpecial>;
};

/**
 * How a day is rated. A solo day only counts if its player is playing that day,
 * and a judge day only if at least one of its judges is still around; otherwise
 * the day is played normally.
 */
export function votingOn(date: GameDate, state: Pick<GameState, "players" | "judges" | "specials">): DayVoting {
  const special = state.specials.get(date);
  if (!special) return NORMAL_DAY;
  if (special.soloPlayerId) {
    const player = playersInDay(date, state.players).find((p) => p.id === special.soloPlayerId);
    if (player) return { kind: "solo", player };
  }
  const judges = state.judges.filter((j) => special.judgeIds.includes(j.id));
  if (judges.length > 0) return { kind: "judges", judges };
  return NORMAL_DAY;
}

/** The solo player's id on each day, for the dates a player doesn't owe a song. */
export function soloDays(specials: Map<GameDate, DaySpecial>): Map<GameDate, string> {
  const solo = new Map<GameDate, string>();
  for (const [date, special] of specials) if (special.soloPlayerId) solo.set(date, special.soloPlayerId);
  return solo;
}

/** Plays out a day with its solo or guest judge setup. */
export function outcomeOn(state: GameState, date: GameDate): DayOutcome {
  return dayOutcome(date, state.players, state.submissions, state.ratings, votingOn(date, state));
}

export const MIN_SCORE = 1;
export const MAX_SCORE = 10;

/** Scores run 1 to 10 in half points. */
export function isValidScore(score: number): boolean {
  return (
    Number.isFinite(score) &&
    score >= MIN_SCORE &&
    score <= MAX_SCORE &&
    Number.isInteger(score * 2)
  );
}

export const SCORE_OPTIONS: number[] = Array.from(
  { length: (MAX_SCORE - MIN_SCORE) * 2 + 1 },
  (_, i) => MIN_SCORE + i / 2,
);

/** Players who owe a song on this date. */
export function playersInDay(date: GameDate, players: Player[]): Player[] {
  return players.filter((p) => p.joinedOn <= date);
}

/**
 * Open dates a player still owes a song for, oldest first. A late player has to
 * fill these in order, so the first entry is the only date they can submit for.
 * Their own solo days are skipped: on those they only rate.
 */
export function owedDates(
  playerId: string,
  open: GameDate[],
  players: Player[],
  submissions: Submission[],
  solo: Map<GameDate, string> = new Map(),
): GameDate[] {
  const player = players.find((p) => p.id === playerId);
  if (!player) return [];
  const done = new Set(
    submissions.filter((s) => s.playerId === playerId && s.round === 1).map((s) => s.date),
  );
  return open.filter((d) => d >= player.joinedOn && !done.has(d) && solo.get(d) !== playerId);
}

export type SongResult = {
  submission: Submission;
  /** The song's score: the sum of its ratings, or their average on guest judge days. */
  total: number;
  /** Rank 1 is the best; tied songs share a rank. */
  rank: number;
};

export type RoundStatus = {
  date: GameDate;
  /** 1 is the day's main round; 2 and up are tiebreaks. */
  round: number;
  /** Players who send a song this round. */
  submitters: Player[];
  /** Players who rate this round's songs (never their own). */
  raters: Player[];
  submissions: Submission[];
  /** Whether songs are ranked by the sum of their ratings or by the average. */
  scoring: Scoring;
  /** Submitters who haven't sent their song yet. */
  missingSongs: Player[];
  /** Raters with ratings still to give, and how many. */
  ratingsLeft: { player: Player; count: number }[];
  revealed: boolean;
  /** Only filled in once the round is revealed. */
  results: SongResult[] | null;
  /** Submissions sharing the top total. More than one means another tiebreak. */
  leaders: Submission[];
};

/**
 * Where one round stands. It is revealed only once every submitter has sent a
 * song and every rater has rated every song except their own.
 */
export function roundStatus(
  date: GameDate,
  round: number,
  submitters: Player[],
  raters: Player[],
  allSubmissions: Submission[],
  allRatings: Rating[],
  scoring: Scoring = "total",
): RoundStatus {
  const submitterIds = new Set(submitters.map((p) => p.id));
  const raterIds = new Set(raters.map((p) => p.id));
  const submissions = allSubmissions.filter(
    (s) => s.date === date && s.round === round && submitterIds.has(s.playerId),
  );
  const subIds = new Set(submissions.map((s) => s.id));
  const ratings = allRatings.filter((r) => subIds.has(r.submissionId) && raterIds.has(r.raterId));

  const submitted = new Set(submissions.map((s) => s.playerId));
  const missingSongs = submitters.filter((p) => !submitted.has(p.id));

  const rated = new Set(ratings.map((r) => `${r.raterId}:${r.submissionId}`));
  const ratingsLeft = raters
    .map((player) => ({
      player,
      count: submissions.filter(
        (s) => s.playerId !== player.id && !rated.has(`${player.id}:${s.id}`),
      ).length,
    }))
    .filter((x) => x.count > 0);

  const revealed = submitters.length > 0 && missingSongs.length === 0 && ratingsLeft.length === 0;

  let results: SongResult[] | null = null;
  let leaders: Submission[] = [];
  if (revealed) {
    const totals = submissions.map((submission) => {
      const mine = ratings.filter((r) => r.submissionId === submission.id);
      const sum = mine.reduce((total, r) => total + r.score, 0);
      return { submission, total: scoring === "average" && mine.length > 0 ? sum / mine.length : sum };
    });
    totals.sort((a, b) => b.total - a.total);
    results = totals.map((t) => ({
      ...t,
      rank: 1 + totals.filter((o) => o.total > t.total).length,
    }));
    leaders = results.filter((r) => r.rank === 1).map((r) => r.submission);
  }

  return {
    date,
    round,
    submitters,
    raters,
    submissions,
    scoring,
    missingSongs,
    ratingsLeft,
    revealed,
    results,
    leaders,
  };
}

/** Rounds can't really run away, since each needs new songs, but stop somewhere. */
const MAX_ROUNDS = 25;

export type DayOutcome = {
  date: GameDate;
  players: Player[];
  /** The main round first, then any tiebreaks, in order. */
  rounds: RoundStatus[];
  /** The round still being played, or the last one if the day is decided. */
  current: RoundStatus;
  /** The winning song once the day is decided, else null. */
  winner: Submission | null;
  /** Normal, solo or guest judge day. */
  voting: DayVoting;
};

/**
 * Plays out a day. A tie at the top starts a tiebreak: the tied players each
 * send another song and only the other players rate them. If every player in
 * the round tied, the round simply repeats with everyone sending and rating.
 *
 * On a solo day the solo player sends nothing and is the only rater, and on a
 * guest judge day only the judges rate and their average decides. Tiebreaks on
 * those days work the same, with the same rater(s) every round.
 */
export function dayOutcome(
  date: GameDate,
  allPlayers: Player[],
  allSubmissions: Submission[],
  allRatings: Rating[],
  voting: DayVoting = NORMAL_DAY,
): DayOutcome {
  const players = playersInDay(date, allPlayers);
  const rounds: RoundStatus[] = [];
  const fixedRaters = voting.kind === "solo" ? [voting.player] : voting.kind === "judges" ? voting.judges : null;
  const scoring: Scoring = voting.kind === "judges" ? "average" : "total";
  let submitters = voting.kind === "solo" ? players.filter((p) => p.id !== voting.player.id) : players;
  let raters = fixedRaters ?? players;

  for (let round = 1; round <= MAX_ROUNDS; round++) {
    const status = roundStatus(date, round, submitters, raters, allSubmissions, allRatings, scoring);
    rounds.push(status);
    if (!status.revealed || status.leaders.length < 2) break;

    const tiedIds = new Set(status.leaders.map((s) => s.playerId));
    const tied = submitters.filter((p) => tiedIds.has(p.id));
    const others = players.filter((p) => !tiedIds.has(p.id));
    submitters = tied;
    raters = fixedRaters ?? (others.length > 0 ? others : tied);
  }

  const current = rounds.at(-1)!;
  const winner = current.revealed && current.leaders.length === 1 ? current.leaders[0] : null;
  return { date, players, rounds, current, winner, voting };
}

/** The main round of a day, as before tiebreaks existed. */
export function dayStatus(
  date: GameDate,
  allPlayers: Player[],
  allSubmissions: Submission[],
  allRatings: Rating[],
  voting: DayVoting = NORMAL_DAY,
): RoundStatus {
  return dayOutcome(date, allPlayers, allSubmissions, allRatings, voting).rounds[0];
}

/** A score for display: one decimal, or two for an average like 7.25. */
export function formatScore(score: number): string {
  const two = score.toFixed(2);
  return two.endsWith("0") ? score.toFixed(1) : two;
}

export type OwedTiebreak = { date: GameDate; round: number };

/** Tiebreak rounds this player is in and hasn't sent a song for, oldest first. */
export function owedTiebreaks(playerId: string, outcomes: DayOutcome[]): OwedTiebreak[] {
  return outcomes
    .map((o) => o.current)
    .filter(
      (r) =>
        r.round > 1 &&
        r.missingSongs.some((p) => p.id === playerId),
    )
    .map((r) => ({ date: r.date, round: r.round }));
}

/**
 * A stable order for songs on an unrevealed day, so neither the order songs came
 * in nor the player list gives away who sent what.
 */
export function shuffledForDisplay<T extends { id: string }>(items: T[]): T[] {
  const key = (id: string) => {
    let h = 2166136261;
    for (let i = 0; i < id.length; i++) {
      h ^= id.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  };
  return [...items].sort((a, b) => key(a.id) - key(b.id));
}
