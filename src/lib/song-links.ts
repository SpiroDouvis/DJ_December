import "server-only";
import { after } from "next/server";
import { announceChange } from "./live";
import { findMissingLinks, isTrackLink } from "./music";
import type { dataClient } from "./supabase/server";

type Db = ReturnType<typeof dataClient>;

/** Lookups per page load, to stay well inside song.link's 10 a minute. */
const LOOKUPS_PER_REQUEST = 2;
/** How long to wait after song.link answered but had no match on the other service. */
const RETRY_AFTER_NO_MATCH_MS = 24 * 60 * 60 * 1000;
/** How long to wait after the lookup itself failed (down, rate limited). */
const RETRY_AFTER_FAILURE_MS = 30 * 60 * 1000;

type SongRow = {
  id: string;
  title: string;
  artist: string;
  spotify_url: string | null;
  apple_music_url: string | null;
  links_retry_at: string | null;
};

/**
 * After the page has been sent, looks again for songs missing their Spotify or
 * Apple Music link, saves what it finds, and refreshes open pages. The songs
 * table is the cache: a song is looked up once per service, ever, once matched.
 */
export function fillMissingLinksSoon(db: Db, channel: string) {
  after(async () => {
    try {
      if (await fillMissingLinks(db)) await announceChange(channel);
    } catch (e) {
      console.warn("Couldn't fill in missing song links:", e);
    }
  });
}

/** Returns true if any song got a new link. */
export async function fillMissingLinks(db: Db, now = new Date()): Promise<boolean> {
  const { data, error } = await db
    .from("songs")
    .select("id, title, artist, spotify_url, apple_music_url, links_retry_at")
    .or("spotify_url.is.null,apple_music_url.is.null")
    .order("created_at", { ascending: false })
    .limit(100);
  // Before the song_links migration has run, the column doesn't exist: do nothing.
  if (error) return false;

  const due = (data as SongRow[]).filter(
    (s) =>
      (!s.links_retry_at || new Date(s.links_retry_at) <= now) &&
      (isTrackLink(s.spotify_url, "spotify") || isTrackLink(s.apple_music_url, "apple")),
  );

  let changed = false;
  let lookups = 0;
  for (const song of due) {
    if (lookups >= LOOKUPS_PER_REQUEST) break;
    // Claim the song so two page loads at once don't both look it up.
    const claim = db
      .from("songs")
      .update({ links_retry_at: new Date(now.getTime() + RETRY_AFTER_FAILURE_MS).toISOString() })
      .eq("id", song.id);
    const { data: claimed } = await (song.links_retry_at
      ? claim.eq("links_retry_at", song.links_retry_at)
      : claim.is("links_retry_at", null)
    ).select("id");
    if (!claimed?.length) continue;
    lookups++;

    const found = await findMissingLinks({
      title: song.title,
      artist: song.artist,
      spotifyUrl: song.spotify_url,
      appleMusicUrl: song.apple_music_url,
    });
    const update: Record<string, string> = {};
    if (!song.spotify_url && found.spotifyUrl) update.spotify_url = found.spotifyUrl;
    if (!song.apple_music_url && found.appleMusicUrl) update.apple_music_url = found.appleMusicUrl;
    const complete = (song.spotify_url || update.spotify_url) && (song.apple_music_url || update.apple_music_url);
    if (!complete && found.answered) {
      update.links_retry_at = new Date(now.getTime() + RETRY_AFTER_NO_MATCH_MS).toISOString();
    }
    if (Object.keys(update).length === 0) continue;
    const { error: saveError } = await db.from("songs").update(update).eq("id", song.id);
    if (saveError) throw saveError;
    if (update.spotify_url || update.apple_music_url) changed = true;
  }
  return changed;
}
