import { describe, expect, it } from "vitest";
import { lockKey, outcomeOn, rankingProblem, spinChance, type GameState, type Player, type Rating, type Submission } from "@/lib/game";
import { buildPlaylist } from "@/lib/playlist";
import { planLocks } from "@/lib/sandbox";
import { computeStats } from "@/lib/stats";
import { hallOfFame } from "@/lib/hallOfFame";

const D = "2026-12-01";
const players: Player[] = ["a", "b", "c"].map((id) => ({ id, name: id.toUpperCase(), joinedOn: "2026-11-01" }));
const judges: Player[] = [{ id: "j", name: "J", joinedOn: "2026-11-01" }];
const subs: Submission[] = players.map((p) => ({ id: `s-${p.id}`, playerId: p.id, date: D, round: 1, songId: `song-${p.id}` }));
const rate = (rater: string, given: Record<string, number>): Rating[] =>
  Object.entries(given).map(([t, score]) => ({ raterId: rater, submissionId: `s-${t}`, score }));

const judgeState = (ratings: Rating[], locks: Set<string> | null, overrides = new Map()): GameState => ({
  players,
  judges,
  submissions: subs,
  ratings,
  specials: new Map([[D, { soloPlayerId: null, judgeIds: ["j"] }]]),
  locks,
  overrides,
});

describe("lock-in", () => {
  const ratings = rate("j", { a: 8, b: 6, c: 9 });

  it("keeps a judge's ratings as drafts until they lock in", () => {
    const o = outcomeOn(judgeState(ratings, new Set()), D);
    expect(o.lockIn).toBe(true);
    expect(o.current.revealed).toBe(false);
    expect(o.current.notLockedIn.map((p) => p.id)).toEqual(["j"]);
    expect(o.winner).toBeNull();
  });

  it("counts them once locked in", () => {
    const o = outcomeOn(judgeState(ratings, new Set([lockKey(D, 1, "j")])), D);
    expect(o.current.revealed).toBe(true);
    expect(o.winner?.playerId).toBe("c");
  });

  it("isn't waiting on a lock-in before every song is rated", () => {
    const o = outcomeOn(judgeState(rate("j", { a: 8 }), new Set()), D);
    expect(o.current.notLockedIn).toEqual([]);
  });

  it("counts every rating when lock-in isn't set up", () => {
    const o = outcomeOn(judgeState(ratings, null), D);
    expect(o.lockIn).toBe(false);
    expect(o.winner?.playerId).toBe("c");
  });

  it("applies to solo days but not normal days", () => {
    const solo: GameState = {
      players,
      judges: [],
      submissions: subs.slice(1),
      ratings: rate("a", { b: 7, c: 8 }),
      specials: new Map([[D, { soloPlayerId: "a", judgeIds: [] }]]),
      locks: new Set(),
    };
    expect(outcomeOn(solo, D).current.revealed).toBe(false);
    expect(outcomeOn({ ...solo, locks: new Set([lockKey(D, 1, "a")]) }, D).winner?.playerId).toBe("c");

    const normal: GameState = {
      players,
      judges: [],
      submissions: subs,
      ratings: [...rate("a", { b: 7, c: 8 }), ...rate("b", { a: 7, c: 9 }), ...rate("c", { a: 6, b: 5 })],
      specials: new Map(),
      locks: new Set(),
    };
    expect(outcomeOn(normal, D).winner?.playerId).toBe("c");
  });

  it("lets the test simulator lock in raters who are done", () => {
    expect(planLocks(["j"], [D], judgeState(ratings, new Set()))).toEqual([{ date: D, round: 1, raterId: "j" }]);
    expect(planLocks(["j"], [D], judgeState(ratings, new Set([lockKey(D, 1, "j")])))).toEqual([]);
  });
});

describe("admin rankings", () => {
  const locked = new Set([lockKey(D, 1, "j")]);
  const ratings = rate("j", { a: 8, b: 6, c: 9 });
  const flip = new Map([[D, new Map([["s-a", 1], ["s-b", 2], ["s-c", 3]])]]);

  it("puts the admin's 1st as the day's winner", () => {
    const o = outcomeOn(judgeState(ratings, locked, flip), D);
    expect(o.override).not.toBeNull();
    expect(o.roundWinner?.playerId).toBe("c");
    expect(o.winner?.playerId).toBe("a");
    expect(o.standings.map((s) => s.submission.playerId)).toEqual(["a", "b", "c"]);
  });

  it("flows into stats and the Hall of Fame", () => {
    const o = outcomeOn(judgeState(ratings, locked, flip), D);
    const stats = computeStats(players, [o], ratings);
    expect(stats.players.find((s) => s.player.id === "a")!.wins).toBe(1);
    expect(stats.players.find((s) => s.player.id === "c")!.wins).toBe(0);
    const hof = hallOfFame([o], ratings);
    expect(hof.find((e) => e.submission.id === "s-c")?.winner).toBe(false);
  });

  it("closes the wheel for that day", () => {
    const o = outcomeOn(judgeState(ratings, locked, flip), D);
    expect(spinChance("b", o, "2026-12-02").kind).toBe("overridden");
  });

  it("is ignored until the ratings are in", () => {
    const o = outcomeOn(judgeState(ratings, new Set(), flip), D);
    expect(o.override).toBeNull();
    expect(o.winner).toBeNull();
  });

  it("settles a day stuck in a tiebreak", () => {
    const tied = rate("j", { a: 9, b: 9, c: 5 });
    const pick = new Map([[D, new Map([["s-a", 2], ["s-b", 1], ["s-c", 3]])]]);
    expect(outcomeOn(judgeState(tied, locked), D).current.round).toBe(2);
    const o = outcomeOn(judgeState(tied, locked, pick), D);
    expect(o.rounds).toHaveLength(1);
    expect(o.winner?.playerId).toBe("b");
  });

  it("checks a ranking has exactly one winner and a rank for every song", () => {
    const ids = ["x", "y", "z"];
    expect(rankingProblem(ids, new Map([["x", 1], ["y", 2], ["z", 2]]))).toBeNull();
    expect(rankingProblem(ids, new Map([["x", 1], ["y", 1], ["z", 3]]))).toMatch(/Exactly one/);
    expect(rankingProblem(ids, new Map([["x", 1], ["y", 2]]))).toMatch(/every song/);
    expect(rankingProblem(ids, new Map([["x", 1], ["y", 2], ["z", 4]]))).toMatch(/1 to/);
  });
});

describe("playlist", () => {
  const D2 = "2026-12-02";
  const day2: Submission[] = players.map((p) => ({ id: `t-${p.id}`, playerId: p.id, date: D2, round: 1, songId: `x-${p.id}` }));
  const queued: Submission = { id: "q", playerId: "a", date: "2026-12-03", round: 1, songId: "later" };
  const state: GameState = {
    players,
    judges,
    submissions: [...subs, ...day2, queued],
    ratings: rate("j", { a: 8, b: 6, c: 9 }),
    specials: new Map([[D, { soloPlayerId: null, judgeIds: ["j"] }]]),
    locks: new Set([lockKey(D, 1, "j")]),
  };

  it("lists opened days newest first and leaves queued songs out", () => {
    const days = buildPlaylist(state, [D, D2], "a");
    expect(days.map((d) => d.date)).toEqual([D2, D]);
    expect(days.flatMap((d) => d.entries).some((e) => e.submission.id === "q")).toBe(false);
  });

  it("hides who sent songs until results are out, except your own", () => {
    const [open, done] = buildPlaylist(state, [D, D2], "a");
    expect(open.entries.map((e) => e.senderId).sort()).toEqual(["a", null, null]);
    expect(done.entries.map((e) => [e.senderId, e.rank, e.winner])).toEqual([
      ["c", 1, true],
      ["a", 2, false],
      ["b", 3, false],
    ]);
  });
});
