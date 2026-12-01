import { describe, expect, it } from "vitest";
import {
  dayOutcome,
  dayStatus,
  formatScore,
  isValidScore,
  outcomeOn,
  owedDates,
  owedTiebreaks,
  soloDays,
  votingOn,
  type GameState,
  type Player,
  type Rating,
  type Submission,
} from "@/lib/game";

const players: Player[] = ["a", "b", "c"].map((id) => ({ id, name: id.toUpperCase(), joinedOn: "2026-11-01" }));
const D = "2026-12-01";
const subs: Submission[] = players.map((p) => ({ id: `s-${p.id}`, playerId: p.id, date: D, round: 1, songId: `song-${p.id}` }));

function rateAll(scores: Record<string, Record<string, number>>): Rating[] {
  return Object.entries(scores).flatMap(([rater, given]) =>
    Object.entries(given).map(([target, score]) => ({ raterId: rater, submissionId: `s-${target}`, score })),
  );
}

describe("isValidScore", () => {
  it("allows 1 to 10 in half points", () => {
    for (const s of [1, 1.5, 6.5, 10]) expect(isValidScore(s)).toBe(true);
    for (const s of [0, 0.5, 10.5, 6.3, NaN]) expect(isValidScore(s)).toBe(false);
  });
});

describe("owedDates", () => {
  const open = ["2026-12-01", "2026-12-02", "2026-12-03"];
  it("lists missed days oldest first", () => {
    expect(owedDates("a", open, players, [subs[0]])).toEqual(["2026-12-02", "2026-12-03"]);
  });
  it("skips days before a player joined", () => {
    const late: Player[] = [...players, { id: "d", name: "D", joinedOn: "2026-12-03" }];
    expect(owedDates("d", open, late, [])).toEqual(["2026-12-03"]);
  });
});

describe("dayStatus", () => {
  it("waits for missing songs and names who is slacking", () => {
    const st = dayStatus(D, players, subs.slice(0, 2), []);
    expect(st.revealed).toBe(false);
    expect(st.missingSongs.map((p) => p.id)).toEqual(["c"]);
    expect(st.ratingsLeft.map((x) => [x.player.id, x.count])).toEqual([["a", 1], ["b", 1], ["c", 2]]);
    expect(st.results).toBeNull();
  });

  it("stays hidden until every rating is in", () => {
    const ratings = rateAll({ a: { b: 7, c: 8 }, b: { a: 6, c: 9 }, c: { a: 5 } });
    const st = dayStatus(D, players, subs, ratings);
    expect(st.revealed).toBe(false);
    expect(st.ratingsLeft).toEqual([{ player: players[2], count: 1 }]);
  });

  it("reveals totals and the winner", () => {
    const ratings = rateAll({ a: { b: 7, c: 8.5 }, b: { a: 6, c: 9 }, c: { a: 5, b: 7.5 } });
    const st = dayStatus(D, players, subs, ratings);
    expect(st.revealed).toBe(true);
    expect(st.results!.map((r) => [r.submission.playerId, r.total, r.rank])).toEqual([
      ["c", 17.5, 1],
      ["b", 14.5, 2],
      ["a", 11, 3],
    ]);
    expect(st.leaders.map((s) => s.playerId)).toEqual(["c"]);
  });

  it("reports ties as several leaders", () => {
    const ratings = rateAll({ a: { b: 8, c: 8 }, b: { a: 6, c: 9 }, c: { a: 5, b: 9 } });
    const st = dayStatus(D, players, subs, ratings);
    expect(st.leaders.map((s) => s.playerId).sort()).toEqual(["b", "c"]);
    expect(st.results!.filter((r) => r.rank === 1)).toHaveLength(2);
  });

  it("ignores ratings on your own song", () => {
    const ratings = [
      ...rateAll({ a: { b: 7, c: 8 }, b: { a: 6, c: 9 }, c: { a: 5, b: 7 } }),
      { raterId: "a", submissionId: "s-a", score: 10 },
    ];
    // A self-rating can't be stored (the database refuses it), but even if one were, it isn't owed.
    expect(dayStatus(D, players, subs, ratings).revealed).toBe(true);
  });
});

describe("tiebreaks", () => {
  const four: Player[] = ["a", "b", "c", "d"].map((id) => ({ id, name: id.toUpperCase(), joinedOn: "2026-11-01" }));
  const r1: Submission[] = four.map((p) => ({ id: `s-${p.id}`, playerId: p.id, date: D, round: 1, songId: "x" }));
  const rate = (round: number, scores: Record<string, Record<string, number>>): Rating[] =>
    Object.entries(scores).flatMap(([rater, given]) =>
      Object.entries(given).map(([target, score]) => ({
        raterId: rater,
        submissionId: round === 1 ? `s-${target}` : `t${round}-${target}`,
        score,
      })),
    );
  // a and b tie on 20; c gets 18, d gets 15.
  const tiedRatings = rate(1, {
    a: { b: 7, c: 6, d: 5 },
    b: { a: 7, c: 6, d: 5 },
    c: { a: 7, b: 7, d: 5 },
    d: { a: 6, b: 6, c: 6 },
  });
  const tb = (round: number, ids: string[]): Submission[] =>
    ids.map((id) => ({ id: `t${round}-${id}`, playerId: id, date: D, round, songId: "y" }));

  it("starts a tiebreak for the tied players, rated by everyone else", () => {
    const o = dayOutcome(D, four, r1, tiedRatings);
    expect(o.rounds).toHaveLength(2);
    expect(o.winner).toBeNull();
    expect(o.current.round).toBe(2);
    expect(o.current.submitters.map((p) => p.id)).toEqual(["a", "b"]);
    expect(o.current.raters.map((p) => p.id)).toEqual(["c", "d"]);
    expect(o.current.missingSongs.map((p) => p.id)).toEqual(["a", "b"]);
    expect(owedTiebreaks("a", [o])).toEqual([{ date: D, round: 2 }]);
    expect(owedTiebreaks("c", [o])).toEqual([]);
  });

  it("waits for only the non-tied raters, then crowns the winner", () => {
    const subs = [...r1, ...tb(2, ["a", "b"])];
    const halfway = dayOutcome(D, four, subs, [...tiedRatings, ...rate(2, { c: { a: 8, b: 7 } })]);
    expect(halfway.current.ratingsLeft.map((x) => x.player.id)).toEqual(["d"]);
    const done = dayOutcome(D, four, subs, [
      ...tiedRatings,
      ...rate(2, { c: { a: 8, b: 7 }, d: { a: 6, b: 6.5 } }),
    ]);
    expect(done.winner?.playerId).toBe("a");
    expect(done.winner?.round).toBe(2);
  });

  it("keeps going while the tiebreak ties again", () => {
    const subs = [...r1, ...tb(2, ["a", "b"])];
    const o = dayOutcome(D, four, subs, [...tiedRatings, ...rate(2, { c: { a: 8, b: 7 }, d: { a: 6, b: 7 } })]);
    expect(o.current.round).toBe(3);
    expect(o.current.submitters.map((p) => p.id)).toEqual(["a", "b"]);
    expect(o.current.raters.map((p) => p.id)).toEqual(["c", "d"]);
  });

  it("repeats the round with everyone when everyone ties", () => {
    const all = rate(1, {
      a: { b: 6, c: 6, d: 6 },
      b: { a: 6, c: 6, d: 6 },
      c: { a: 6, b: 6, d: 6 },
      d: { a: 6, b: 6, c: 6 },
    });
    const o = dayOutcome(D, four, r1, all);
    expect(o.current.round).toBe(2);
    expect(o.current.submitters.map((p) => p.id)).toEqual(["a", "b", "c", "d"]);
    expect(o.current.raters.map((p) => p.id)).toEqual(["a", "b", "c", "d"]);
  });

  it("doesn't count a tiebreak song as the main-round song", () => {
    expect(owedDates("a", [D], four, tb(2, ["a"]))).toEqual([D]);
  });
});

describe("solo days", () => {
  const four: Player[] = ["a", "b", "c", "d"].map((id) => ({ id, name: id.toUpperCase(), joinedOn: "2026-11-01" }));
  const specials = new Map([[D, { soloPlayerId: "a", judgeIds: [] }]]);
  const state = (submissions: Submission[], ratings: Rating[]): GameState => ({
    players: four,
    judges: [],
    submissions,
    ratings,
    specials,
  });
  const others: Submission[] = ["b", "c", "d"].map((id) => ({ id: `s-${id}`, playerId: id, date: D, round: 1, songId: "x" }));

  it("has the solo player rate everyone else's songs and send none", () => {
    const o = outcomeOn(state(others, []), D);
    expect(o.voting.kind).toBe("solo");
    expect(o.current.submitters.map((p) => p.id)).toEqual(["b", "c", "d"]);
    expect(o.current.raters.map((p) => p.id)).toEqual(["a"]);
    expect(o.current.ratingsLeft).toEqual([{ player: four[0], count: 3 }]);
  });

  it("isn't a day the solo player owes a song for", () => {
    expect(owedDates("a", [D, "2026-12-02"], four, [], soloDays(specials))).toEqual(["2026-12-02"]);
    expect(owedDates("b", [D], four, [], soloDays(specials))).toEqual([D]);
  });

  it("decides the day on the solo player's ratings alone", () => {
    const ratings = rateAll({ a: { b: 6, c: 9, d: 7 } });
    const o = outcomeOn(state(others, ratings), D);
    expect(o.winner?.playerId).toBe("c");
  });

  it("breaks a tie with the same solo rater", () => {
    const ratings = rateAll({ a: { b: 9, c: 9, d: 7 } });
    const o = outcomeOn(state(others, ratings), D);
    expect(o.current.round).toBe(2);
    expect(o.current.submitters.map((p) => p.id)).toEqual(["b", "c"]);
    expect(o.current.raters.map((p) => p.id)).toEqual(["a"]);
  });

  it("is a normal day if the solo player isn't playing yet", () => {
    const late: Player[] = [...four.slice(1), { id: "a", name: "A", joinedOn: "2026-12-05" }];
    expect(votingOn(D, { players: late, judges: [], specials })).toEqual({ kind: "normal" });
  });
});

describe("guest judge days", () => {
  const judges: Player[] = [
    { id: "j1", name: "J1", joinedOn: "2026-11-01" },
    { id: "j2", name: "J2", joinedOn: "2026-11-01" },
  ];
  const state = (judgeIds: string[], ratings: Rating[]): GameState => ({
    players,
    judges,
    submissions: subs,
    ratings,
    specials: new Map([[D, { soloPlayerId: null, judgeIds }]]),
  });

  it("has only the judges rate, and every player still sends a song", () => {
    const o = outcomeOn(state(["j1", "j2"], []), D);
    expect(o.current.submitters.map((p) => p.id)).toEqual(["a", "b", "c"]);
    expect(o.current.raters.map((p) => p.id)).toEqual(["j1", "j2"]);
    expect(o.current.ratingsLeft.map((x) => [x.player.id, x.count])).toEqual([["j1", 3], ["j2", 3]]);
    expect(owedDates("a", [D], players, [])).toEqual([D]);
  });

  it("ranks songs by the judges' average", () => {
    const ratings = rateAll({ j1: { a: 8, b: 6, c: 9.5 }, j2: { a: 9, b: 7, c: 7 } });
    const o = outcomeOn(state(["j1", "j2"], ratings), D);
    expect(o.current.scoring).toBe("average");
    expect(o.current.results!.map((r) => [r.submission.playerId, r.total])).toEqual([
      ["a", 8.5],
      ["c", 8.25],
      ["b", 6.5],
    ]);
    expect(o.winner?.playerId).toBe("a");
  });

  it("ignores players' ratings on a judge day", () => {
    const ratings = rateAll({ j1: { a: 5, b: 9, c: 6 }, a: { b: 1, c: 10 }, b: { a: 10, c: 10 } });
    const o = outcomeOn(state(["j1"], ratings), D);
    expect(o.winner?.playerId).toBe("b");
  });

  it("sends a tie to a tiebreak the judges rate", () => {
    const ratings = rateAll({ j1: { a: 8, b: 8, c: 6 } });
    const o = outcomeOn(state(["j1"], ratings), D);
    expect(o.current.round).toBe(2);
    expect(o.current.submitters.map((p) => p.id)).toEqual(["a", "b"]);
    expect(o.current.raters.map((p) => p.id)).toEqual(["j1"]);
  });

  it("is a normal day once its judges are gone", () => {
    expect(outcomeOn(state(["removed"], []), D).voting).toEqual({ kind: "normal" });
  });

  it("shows averages with up to two decimals", () => {
    expect(formatScore(8.25)).toBe("8.25");
    expect(formatScore(8.5)).toBe("8.5");
    expect(formatScore(17)).toBe("17.0");
  });
});
