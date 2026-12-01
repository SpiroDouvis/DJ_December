import { describe, expect, it } from "vitest";
import { dayOutcome, type Player, type Rating, type Submission } from "@/lib/game";
import { hallOfFame } from "@/lib/hallOfFame";

const players: Player[] = ["a", "b", "c"].map((id) => ({ id, name: id.toUpperCase(), joinedOn: "2026-11-01" }));
const day = (date: string, prefix: string, round = 1, who = players): Submission[] =>
  who.map((p) => ({ id: `${prefix}-${p.id}`, playerId: p.id, date, round, songId: "x" }));
const rate = (prefix: string, scores: Record<string, Record<string, number>>): Rating[] =>
  Object.entries(scores).flatMap(([rater, given]) =>
    Object.entries(given).map(([target, score]) => ({ raterId: rater, submissionId: `${prefix}-${target}`, score })),
  );
const outcomesFor = (dates: string[], subs: Submission[], ratings: Rating[]) =>
  dates.map((d) => dayOutcome(d, players, subs, ratings));

describe("hallOfFame", () => {
  it("is empty when no song averages 8.5", () => {
    const subs = day("2026-12-01", "d1");
    const ratings = rate("d1", { a: { b: 8, c: 8.5 }, b: { a: 6, c: 8 }, c: { a: 5, b: 8.5 } });
    expect(hallOfFame(outcomesFor(["2026-12-01"], subs, ratings), ratings)).toEqual([]);
  });

  it("adds songs averaging 8.5 or more, exactly 8.5 included, best first", () => {
    const subs = [...day("2026-12-01", "d1"), ...day("2026-12-02", "d2")];
    const ratings = [
      // Dec 1: c averages 9.25 and wins, b averages exactly 8.5.
      ...rate("d1", { a: { b: 8, c: 9.5 }, b: { a: 6, c: 9 }, c: { a: 5, b: 9 } }),
      // Dec 2: a averages 10.
      ...rate("d2", { a: { b: 4, c: 6 }, b: { a: 10, c: 6 }, c: { a: 10, b: 6 } }),
    ];
    const entries = hallOfFame(outcomesFor(["2026-12-01", "2026-12-02"], subs, ratings), ratings);
    expect(entries.map((e) => [e.submission.id, e.average, e.winner])).toEqual([
      ["d2-a", 10, true],
      ["d1-c", 9.25, true],
      ["d1-b", 8.5, false],
    ]);
    expect(entries[0].ratingCount).toBe(2);
  });

  it("waits until the day is revealed", () => {
    const subs = day("2026-12-01", "d1");
    // b hasn't rated yet, so nothing shows even though a's song is at 10 so far.
    const ratings = rate("d1", { a: { b: 7, c: 7 }, c: { a: 10, b: 7 } });
    expect(hallOfFame(outcomesFor(["2026-12-01"], subs, ratings), ratings)).toEqual([]);
  });

  it("counts tiebreak songs, rated only by the players outside the tie", () => {
    const [a, b] = players;
    const subs = [...day("2026-12-01", "d1"), ...day("2026-12-01", "t1", 2, [a, b])];
    const ratings = [
      // a and b tie on 15; c is out with 10.
      ...rate("d1", { a: { b: 8, c: 5 }, b: { a: 8, c: 5 }, c: { a: 7, b: 7 } }),
      // Only c rates the tiebreak: a gets 9, b gets 7.
      ...rate("t1", { c: { a: 9, b: 7 } }),
    ];
    const entries = hallOfFame(outcomesFor(["2026-12-01"], subs, ratings), ratings);
    expect(entries.map((e) => [e.submission.id, e.round, e.average, e.winner])).toEqual([["t1-a", 2, 9, true]]);
  });

  it("uses the guest judges' average on judge days", () => {
    const judges: Player[] = [{ id: "j1", name: "J1", joinedOn: "2026-11-01" }, { id: "j2", name: "J2", joinedOn: "2026-11-01" }];
    const subs = day("2026-12-01", "d1");
    const ratings = rate("d1", { j1: { a: 9, b: 8, c: 6 }, j2: { a: 8, b: 7, c: 6 } });
    const outcome = dayOutcome("2026-12-01", players, subs, ratings, { kind: "judges", judges });
    const entries = hallOfFame([outcome], ratings);
    expect(entries.map((e) => [e.submission.id, e.average, e.ratingCount, e.winner])).toEqual([["d1-a", 8.5, 2, true]]);
  });
});
