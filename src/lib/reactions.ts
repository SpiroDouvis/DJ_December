/** The emotes players can put on a song, in the order the picker shows them. */
export const EMOTES = [
  { emote: "🔥", label: "Fire" },
  { emote: "🐐", label: "GOAT" },
  { emote: "🕺", label: "Dancing" },
  { emote: "😭", label: "Crying" },
  { emote: "😂", label: "Laughing" },
  { emote: "🤯", label: "Mind blown" },
  { emote: "💀", label: "Dead" },
  { emote: "🥶", label: "Cold" },
  { emote: "🤢", label: "Gross" },
  { emote: "🗑️", label: "Trash" },
] as const;

export type Emote = (typeof EMOTES)[number]["emote"];

export function isEmote(value: string): value is Emote {
  return EMOTES.some((e) => e.emote === value);
}

export type Reaction = {
  submissionId: string;
  playerId: string;
  emote: string;
};

export type ReactionSummary = {
  emote: Emote;
  label: string;
  count: number;
  /** Whether the viewing player put this one on. */
  mine: boolean;
  /** Who put it on, in the order they did. */
  names: string[];
};

/**
 * A song's reactions, grouped by emote in picker order. Emotes nobody used are
 * left out, and so are any the app no longer offers.
 */
export function summarizeReactions(
  reactions: Reaction[],
  submissionId: string,
  meId: string,
  nameOf: (playerId: string) => string,
): ReactionSummary[] {
  const forSong = reactions.filter((r) => r.submissionId === submissionId);
  return EMOTES.map(({ emote, label }) => {
    const who = forSong.filter((r) => r.emote === emote);
    return {
      emote,
      label,
      count: who.length,
      mine: who.some((r) => r.playerId === meId),
      names: who.map((r) => nameOf(r.playerId)),
    };
  }).filter((s) => s.count > 0);
}

/** The reactions after one player taps an emote: it goes on, or comes off if it was on. */
export function toggledReactions(reactions: Reaction[], tap: Reaction): Reaction[] {
  const same = (r: Reaction) =>
    r.submissionId === tap.submissionId && r.playerId === tap.playerId && r.emote === tap.emote;
  return reactions.some(same) ? reactions.filter((r) => !same(r)) : [...reactions, tap];
}
