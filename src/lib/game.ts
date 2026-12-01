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

/** One spin of the gambling wheel, taken after a day has its winner. */
export type Spin = {
  playerId: string;
  /** The day the spin was for. A win adds 1 to this day's score. */
  date: GameDate;
  won: boolean;
  /** For a loss, the day whose song loses 1 point; null for a win. */
  penaltyDate: GameDate | null;
  /** When it was spun, as an ISO timestamp. Wins are applied in this order. */
  at: string;
};

/** The wheel's odds: 3 in 10 spins win. */
export const SPIN_WIN_PERCENT = 30;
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
  /** Gambling wheel spins. */
  spins?: Spin[];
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
  return dayOutcome(date, state.players, state.submissions, state.ratings, votingOn(date, state), state.spins ?? []);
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
  /** Points from ratings (summed, or averaged on guest judge days) plus any adjustment. This ranks songs. */
  total: number;
  /** Points added or taken off on top of the ratings, e.g. -1 for a lost spin. */
  adjustment: number;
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
  /** Points to add to each player's song score, by player id. */
  adjustments: Map<string, number> = new Map(),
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
      const adjustment = adjustments.get(submission.playerId) ?? 0;
      return {
        submission,
        adjustment,
        total: (scoring === "average" && mine.length > 0 ? sum / mine.length : sum) + adjustment,
      };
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
  /**
   * The day's winning song once it's decided, after the gambling wheel: a won
   * spin can hand the day to someone else. Null until the day is decided.
   */
  winner: Submission | null;
  /** Normal, solo or guest judge day. */
  voting: DayVoting;
  /** Who won on ratings (and tiebreaks), before anyone spun. */
  roundWinner: Submission | null;
  /** The day's final scores once it's decided, highest first; empty until then. */
  standings: Standing[];
  /** Spins taken for this day, oldest first. */
  spins: Spin[];
  /** Points each player lost on this day from spins lost on earlier days, by player id. */
  penalties: Map<string, number>;
};

export type Standing = {
  submission: Submission;
  /** The main round's total, including any penalty from an earlier lost spin. */
  base: number;
  /** +1 if the player won a spin for this day. */
  bonus: number;
  score: number;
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
  allSpins: Spin[] = [],
): DayOutcome {
  const players = playersInDay(date, allPlayers);
  const rounds: RoundStatus[] = [];
  const fixedRaters = voting.kind === "solo" ? [voting.player] : voting.kind === "judges" ? voting.judges : null;
  const scoring: Scoring = voting.kind === "judges" ? "average" : "total";
  let submitters = voting.kind === "solo" ? players.filter((p) => p.id !== voting.player.id) : players;
  let raters = fixedRaters ?? players;

  // Spins lost on earlier days cost a point here, in the main round only.
  const penalties = new Map<string, number>();
  for (const s of allSpins) {
    if (!s.won && s.penaltyDate === date) penalties.set(s.playerId, (penalties.get(s.playerId) ?? 0) - 1);
  }

  for (let round = 1; round <= MAX_ROUNDS; round++) {
    const status = roundStatus(
      date,
      round,
      submitters,
      raters,
      allSubmissions,
      allRatings,
      scoring,
      round === 1 ? penalties : undefined,
    );
    rounds.push(status);
    if (!status.revealed || status.leaders.length < 2) break;

    const tiedIds = new Set(status.leaders.map((s) => s.playerId));
    const tied = submitters.filter((p) => tiedIds.has(p.id));
    const others = players.filter((p) => !tiedIds.has(p.id));
    submitters = tied;
    raters = fixedRaters ?? (others.length > 0 ? others : tied);
  }

  const current = rounds.at(-1)!;
  const roundWinner = current.revealed && current.leaders.length === 1 ? current.leaders[0] : null;
  const spins = allSpins.filter((s) => s.date === date).sort((a, b) => a.at.localeCompare(b.at));
  const { winner, standings } = roundWinner
    ? applySpins(roundWinner, rounds[0].results ?? [], spins)
    : { winner: null, standings: [] };
  return { date, players, rounds, current, winner, roundWinner, standings, spins, penalties, voting };
}

/**
 * Plays a decided day's won spins in the order they were spun. Each adds 1 to
 * the spinner's main-round score, and takes the day if it puts them strictly
 * ahead of whoever holds it at that moment. Matching the holder isn't enough.
 */
function applySpins(
  roundWinner: Submission,
  mainResults: SongResult[],
  spins: Spin[],
): { winner: Submission; standings: Standing[] } {
  const byPlayer = new Map<string, Standing>(
    mainResults.map((r) => [r.submission.playerId, { submission: r.submission, base: r.total, bonus: 0, score: r.total }]),
  );
  let holder = byPlayer.get(roundWinner.playerId);
  for (const spin of spins) {
    const row = byPlayer.get(spin.playerId);
    if (!spin.won || !row || row.bonus > 0) continue;
    row.bonus = 1;
    row.score = row.base + 1;
    if (holder && row !== holder && row.score > holder.score) holder = row;
  }
  // A tiebreak winner keeps a main-round tie, so the holder sorts first among equals.
  const standings = [...byPlayer.values()].sort((a, b) => b.score - a.score || (a === holder ? -1 : b === holder ? 1 : 0));
  // The tiebreak winner's main-round song stands in for them when they keep the day.
  const winner = holder && holder.submission.playerId !== roundWinner.playerId ? holder.submission : roundWinner;
  return { winner, standings };
}

/**
 * Where a player stands with the wheel for one day. They can spin once the day
 * has its winner, if they sent a song that day, haven't spun for it yet, and a
 * later day in the season hasn't had its results yet (a loss costs a point
 * there, so with no such day there's nothing to bet).
 */
export type SpinChance =
  | { kind: "not-yet" }
  | { kind: "not-playing" }
  | { kind: "spun"; spin: Spin }
  | { kind: "no-stakes" }
  | { kind: "can-spin"; penaltyDate: GameDate };

export function spinChance(
  playerId: string,
  outcome: DayOutcome,
  /** The day a loss would land on: see penaltyDateFor. */
  penaltyDate: GameDate | null,
): SpinChance {
  if (!outcome.roundWinner) return { kind: "not-yet" };
  const spin = outcome.spins.find((s) => s.playerId === playerId);
  if (spin) return { kind: "spun", spin };
  if (!outcome.standings.some((s) => s.submission.playerId === playerId)) return { kind: "not-playing" };
  if (!penaltyDate) return { kind: "no-stakes" };
  return { kind: "can-spin", penaltyDate };
}

/**
 * The day a spin lost on `date` costs a point on: the next season day whose
 * main round hasn't been revealed. Usually that's tomorrow. Null when every
 * later day is already out, or `date` is the season's last day.
 */
export function penaltyDateFor(
  date: GameDate,
  seasonDays: GameDate[],
  today: GameDate,
  mainRoundRevealed: (date: GameDate) => boolean,
): GameDate | null {
  return seasonDays.find((d) => d > date && (d > today || !mainRoundRevealed(d))) ?? null;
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
