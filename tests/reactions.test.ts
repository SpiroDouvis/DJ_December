import { describe, expect, it } from "vitest";
import { EMOTES, isEmote, summarizeReactions, toggledReactions, type Reaction } from "@/lib/reactions";

const names: Record<string, string> = { a: "Ana", b: "Ben", c: "Cleo" };
const nameOf = (id: string) => names[id];
const r = (playerId: string, emote: string, submissionId = "s1"): Reaction => ({ submissionId, playerId, emote });

describe("reactions", () => {
  it("knows which emotes exist", () => {
    expect(isEmote("🔥")).toBe(true);
    expect(isEmote("🍕")).toBe(false);
    expect(new Set(EMOTES.map((e) => e.emote)).size).toBe(EMOTES.length);
  });

  it("groups a song's reactions in picker order with who sent them", () => {
    const list = [r("b", "💀"), r("a", "🔥"), r("c", "🔥"), r("a", "🔥", "s2"), r("a", "🍕")];
    expect(summarizeReactions(list, "s1", "a", nameOf)).toEqual([
      { emote: "🔥", label: "Fire", count: 2, mine: true, names: ["Ana", "Cleo"] },
      { emote: "💀", label: "Dead", count: 1, mine: false, names: ["Ben"] },
    ]);
  });

  it("toggles one player's emote on and off without touching others", () => {
    const start = [r("b", "🔥")];
    const on = toggledReactions(start, r("a", "🔥"));
    expect(on).toEqual([r("b", "🔥"), r("a", "🔥")]);
    expect(toggledReactions(on, r("a", "🔥"))).toEqual(start);
  });
});
