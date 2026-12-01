"use server";

import { gameClock, gameDb, requireMe } from "@/lib/data";
import { gameChanged } from "@/lib/live";
import { isEmote } from "@/lib/reactions";
import type { FormState } from "./actions";

/** Puts an emote on a song, or takes it off if this player already put it on. */
export async function toggleReaction(submissionId: string, emote: string): Promise<FormState> {
  const me = await requireMe();
  if (!isEmote(emote)) return { error: "That emote isn't one of the options." };

  const db = await gameDb();
  const { data: submission, error: findError } = await db
    .from("submissions")
    .select("id, player_id, game_date")
    .eq("id", String(submissionId))
    .maybeSingle();
  if (findError) throw findError;
  if (!submission) return { error: "That song isn't in the game." };
  if (submission.player_id === me.id) return { error: "You can't react to your own song." };
  if (submission.game_date > (await gameClock()).today) return { error: "That song isn't out yet." };

  const key = { submission_id: submission.id, player_id: me.id, emote };
  const { data: removed, error: deleteError } = await db
    .from("reactions")
    .delete()
    .match(key)
    .select("emote");
  if (deleteError) return reactionError(deleteError);

  if (!removed || removed.length === 0) {
    const { error } = await db.from("reactions").insert(key);
    // A double tap that raced itself already put it on.
    if (error && error.code !== "23505") return reactionError(error);
  }

  await gameChanged();
  return { ok: "Saved." };
}

function reactionError(error: { code?: string; message: string }): FormState {
  if (error.code === "42P01" || error.code === "PGRST205") {
    return { error: "Emotes need the reactions migration run in Supabase first." };
  }
  throw error;
}
