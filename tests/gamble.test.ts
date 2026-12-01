import { describe, expect, it } from "vitest";
import {
  dayOutcome,
  NORMAL_DAY,
  penaltyDateFor,
  spinChance,
  type Player,
  type Rating,
  type Spin,
  type Submission,
} from "@/lib/game";

const players: Player[] = ["a", "b", "c"].map((id) => ({ id, name: id.toUpperCase(), joinedOn: "2026-11-01" }));
const D1 = "2026-12-01";
const D2 = "2026-12-02";

const subsFor = (date: string, round = 1, who = ["a", "b", "c"]): Submission[] =>
  who.map((p) => ({ id: `${date}-${round}-${p}`, playerId: p, date, round, songId: `song-${p}` }));

function rate(date: string, scores: Record<string, Record<string, number>>, round = 1): Rating[] {
  return Object.entries(scores).flatMap(([rater, given]) =>
    Object.entries(given).map(([target, score]) => ({ raterId: rater, submissionId: `${date}-${round}-${target}`, score })),
  );
}

const spin = (playerId: string, date: string, won: boolean, at: string, penaltyDate: string | null = null): Spin => ({
  playerId,
  date,
  won,
  penaltyDate: won ? null : penaltyDate,
  at,
});

// A gets 15, B gets 14.5, C gets 12.
const d1Subs = subsFor(D1);
const d1Ratings = rate(D1, { a: { b: 7, c: 6 }, b: { a: 8, c: 6 }, c: { a: 7, b: 7.5 } });

describe("winning spins", () => {
  it("leave the day alone until someone spins", () => {
    const o = dayOutcome(D1, players, d1Subs, d1Ratings);
    expect(o.roundWinner?.playerId).toBe("a");
    expect(o.winner?.playerId).toBe("a");
    expect(o.standings.map((s) => [s.submission.playerId, s.score])).toEqual([["a", 15], ["b", 14.5], ["c", 12]]);
  });

  it("let a player one point behind steal the day", () => {
    const o = dayOutcome(D1, players, d1Subs, d1Ratings, NORMAL_DAY, [spin("b", D1, true, "1")]);
    expect(o.roundWinner?.playerId).toBe("a");
    expect(o.winner?.playerId).toBe("b");
    expect(o.winner?.id).toBe(`${D1}-1-b`);
    expect(o.standings[0]).toMatchObject({ base: 14.5, bonus: 1, score: 15.5 });
  });

  it("don't steal when they only draw level", () => {
    const ratings = rate(D1, { a: { b: 7, c: 6 }, b: { a: 8, c: 6 }, c: { a: 7, b: 7 } }); // A 15, B 14
    const o = dayOutcome(D1, players, d1Subs, ratings, NORMAL_DAY, [spin("b", D1, true, "1")]);
    expect(o.winner?.playerId).toBe("a");
    expect(o.standings.map((s) => s.submission.playerId)).toEqual(["a", "b", "c"]);
  });

  it("apply in the order they were spun", () => {
    // B steals with 15.5, then A's win puts A on 16, ahead again, so A takes it back.
    const o = dayOutcome(D1, players, d1Subs, d1Ratings, NORMAL_DAY, [spin("a", D1, true, "2"), spin("b", D1, true, "1")]);
    expect(o.winner?.playerId).toBe("a");
    // C's win (13) never gets near.
    const o2 = dayOutcome(D1, players, d1Subs, d1Ratings, NORMAL_DAY, [spin("c", D1, true, "1"), spin("b", D1, true, "2")]);
    expect(o2.winner?.playerId).toBe("b");
  });

  it("can't take a day that isn't decided", () => {
    const o = dayOutcome(D1, players, d1Subs, d1Ratings.slice(1), NORMAL_DAY, [spin("b", D1, true, "1")]);
    expect(o.winner).toBeNull();
    expect(o.standings).toEqual([]);
  });

  it("let a tiebreak loser steal the day back", () => {
    const ratings = rate(D1, { a: { b: 7, c: 5 }, b: { a: 7, c: 5 }, c: { a: 7, b: 7 } }); // A 14, B 14
    const tiebreak = subsFor(D1, 2, ["a", "b"]);
    const tbRatings = rate(D1, { c: { a: 9, b: 6 } }, 2);
    const all = [...d1Subs, ...tiebreak];
    const before = dayOutcome(D1, players, all, [...ratings, ...tbRatings]);
    expect(before.winner?.id).toBe(`${D1}-2-a`);
    const after = dayOutcome(D1, players, all, [...ratings, ...tbRatings], NORMAL_DAY, [spin("b", D1, true, "1")]);
    expect(after.winner?.playerId).toBe("b");
    // But the tiebreak winner keeps the day when they spin first.
    const kept = dayOutcome(D1, players, all, [...ratings, ...tbRatings], NORMAL_DAY, [
      spin("a", D1, true, "1"),
      spin("b", D1, true, "2"),
    ]);
    expect(kept.winner?.playerId).toBe("a");
    expect(kept.standings.map((s) => s.submission.playerId)).toEqual(["a", "b", "c"]);
  });
});

describe("losing spins", () => {
  const d2Subs = subsFor(D2);
  // On D2, A gets 14, B gets 13.5, C gets 12.
  const d2Ratings = rate(D2, { a: { b: 7, c: 6 }, b: { a: 7, c: 6 }, c: { a: 7, b: 6.5 } });

  it("take a point off the player's song on the penalty day", () => {
    const o = dayOutcome(D2, players, d2Subs, d2Ratings, NORMAL_DAY, [spin("a", D1, false, "1", D2)]);
    const a = o.rounds[0].results!.find((r) => r.submission.playerId === "a")!;
    expect(a).toMatchObject({ total: 13, adjustment: -1 });
    expect(o.winner?.playerId).toBe("b");
    expect(o.penalties.get("a")).toBe(-1);
  });

  it("can cause a tie, which goes to a tiebreak", () => {
    const ratings = rate(D2, { a: { b: 7, c: 6 }, b: { a: 7, c: 6 }, c: { a: 7, b: 6 } }); // A 14, B 13
    const o = dayOutcome(D2, players, d2Subs, ratings, NORMAL_DAY, [spin("a", D1, false, "1", D2)]);
    expect(o.rounds[0].leaders.map((s) => s.playerId).sort()).toEqual(["a", "b"]);
    expect(o.rounds).toHaveLength(2);
    expect(o.winner).toBeNull();
  });

  it("don't touch the day they were spun on", () => {
    const o = dayOutcome(D1, players, d1Subs, d1Ratings, NORMAL_DAY, [spin("a", D1, false, "1", D2)]);
    expect(o.winner?.playerId).toBe("a");
    expect(o.rounds[0].results!.every((r) => r.adjustment === 0)).toBe(true);
  });
});

describe("spinChance", () => {
  const decided = dayOutcome(D1, players, d1Subs, d1Ratings, NORMAL_DAY, [spin("c", D1, false, "1", D2)]);

  it("opens once the day is decided, for players who sent a song", () => {
    expect(spinChance("a", decided, D2)).toEqual({ kind: "can-spin", penaltyDate: D2 });
    expect(spinChance("c", decided, D2).kind).toBe("spun");
    expect(spinChance("z", decided, D2).kind).toBe("not-playing");
    expect(spinChance("a", dayOutcome(D1, players, d1Subs, []), D2).kind).toBe("not-yet");
  });

  it("closes when there's no later day to lose a point on", () => {
    expect(spinChance("a", decided, null).kind).toBe("no-stakes");
  });
});

describe("penaltyDateFor", () => {
  const season = ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"];

  it("is tomorrow while tomorrow's results aren't out", () => {
    expect(penaltyDateFor("2026-12-01", season, "2026-12-02", () => false)).toBe("2026-12-02");
  });

  it("skips later days that are already revealed", () => {
    const revealed = new Set(["2026-12-02"]);
    expect(penaltyDateFor("2026-12-01", season, "2026-12-03", (d) => revealed.has(d))).toBe("2026-12-03");
  });

  it("counts days that haven't opened yet", () => {
    expect(penaltyDateFor("2026-12-02", season, "2026-12-02", () => true)).toBe("2026-12-03");
  });

  it("has nothing after the season's last day", () => {
    expect(penaltyDateFor("2026-12-04", season, "2026-12-04", () => false)).toBeNull();
  });
});

describe("spins on solo and guest judge days", () => {
  it("leave the solo player out, since they sent no song", () => {
    const voting = { kind: "solo" as const, player: players[2] };
    const subs = subsFor(D1, 1, ["a", "b"]);
    const ratings = rate(D1, { c: { a: 8, b: 7 } });
    const o = dayOutcome(D1, players, subs, ratings, voting);
    expect(o.winner?.playerId).toBe("a");
    expect(spinChance("c", o, D2).kind).toBe("not-playing");
    expect(spinChance("b", o, D2).kind).toBe("can-spin");
  });

  it("add 1 to the judges' average", () => {
    const judges = [{ id: "j1", name: "J1", joinedOn: "2026-11-01" }, { id: "j2", name: "J2", joinedOn: "2026-11-01" }];
    const ratings = rate(D1, { j1: { a: 8, b: 7, c: 5 }, j2: { a: 7, b: 7.5, c: 5 } }); // A 7.5, B 7.25
    const o = dayOutcome(D1, players, d1Subs, ratings, { kind: "judges", judges }, [spin("b", D1, true, "1")]);
    expect(o.roundWinner?.playerId).toBe("a");
    expect(o.winner?.playerId).toBe("b");
    expect(o.standings[0]).toMatchObject({ base: 7.25, score: 8.25 });
  });
});
