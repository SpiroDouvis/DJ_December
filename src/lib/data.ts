import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { authClient, dataClient } from "./supabase/server";
import { adminEmails } from "./supabase/env";
import { dayOutcome, penaltyDateFor, type DayOutcome, type Player, type Rating, type Spin, type Submission } from "./game";
import type { Service } from "./music";
import type { DayThemeRow, ThemeRow } from "./themes";
import { gameDateOf, openDates, seasonDates, seasonFromEnv, type GameDate, type Season } from "./time";

export type PlayerRow = {
  id: string;
  email: string;
  display_name: string;
  is_admin: boolean;
  service: Service;
  joined_on: string;
};

export type Song = {
  id: string;
  title: string;
  artist: string;
  artworkUrl: string | null;
  spotifyUrl: string | null;
  appleMusicUrl: string | null;
};

export type Me = PlayerRow;

/** The signed-in person's player row in the real game. Sends anyone not on the player list away. */
export const realMe = cache(async (): Promise<Me> => {
  const supabase = await authClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  const email = typeof claims?.email === "string" ? claims.email.toLowerCase() : null;
  if (!email) redirect("/login");

  const db = dataClient();
  const { data: row, error } = await db.from("players").select("*").eq("email", email).maybeSingle();
  if (error) throw error;

  const isBootstrapAdmin = adminEmails().includes(email);
  if (row) {
    if (isBootstrapAdmin && !row.is_admin) {
      await db.from("players").update({ is_admin: true }).eq("id", row.id);
      return { ...(row as PlayerRow), is_admin: true };
    }
    return row as PlayerRow;
  }
  if (!isBootstrapAdmin) redirect("/not-invited");

  // The first admin adds themselves on first sign-in.
  const meta = (claims?.user_metadata ?? {}) as Record<string, unknown>;
  const name = String(meta.full_name ?? meta.name ?? email.split("@")[0]).slice(0, 40);
  const season = seasonFromEnv();
  const today = gameDateOf(new Date());
  const { data: created, error: createError } = await db
    .from("players")
    .insert({ email, display_name: name, is_admin: true, joined_on: today < season.start ? season.start : today })
    .select("*")
    .single();
  if (createError) throw createError;
  return created as PlayerRow;
});

/** Cookie an admin's browser carries while they play a test round. */
export const TEST_COOKIE = "djd-test-round";

export type TestRound = {
  season: Season;
  today: GameDate;
  /** The sandbox player the admin is playing as, or null for their own copy. */
  actingAs: string | null;
};

/**
 * The test round the signed-in admin is playing, or null when they're in the
 * real game. Only real admins can be in one, and only once a round has started.
 */
export const testRound = cache(async (): Promise<TestRound | null> => {
  const store = await cookies();
  if (store.get(TEST_COOKIE)?.value !== "1") return null;
  const real = await realMe();
  if (!real.is_admin) return null;
  const { data, error } = await dataClient("sandbox").from("settings").select("*").maybeSingle();
  if (error || !data) return null;
  return {
    season: { start: data.season_start, days: data.season_days },
    today: data.today,
    actingAs: data.acting_as,
  };
});

/**
 * The database the game reads and writes for this request: the sandbox during a
 * test round, the real tables otherwise. All game data goes through this.
 */
export async function gameDb() {
  return (await testRound()) ? dataClient("sandbox") : dataClient();
}

/** The season and current game day, which a test round sets by hand. */
export async function gameClock(): Promise<{ season: Season; today: GameDate }> {
  const round = await testRound();
  return round ? { season: round.season, today: round.today } : { season: seasonFromEnv(), today: gameDateOf(new Date()) };
}

/**
 * The signed-in player. During a test round it's the sandbox player the admin is
 * playing as.
 */
export const requireMe = cache(async (): Promise<Me> => {
  const round = await testRound();
  if (!round) return realMe();
  const real = await realMe();
  const db = dataClient("sandbox");
  const query = db.from("players").select("*");
  const { data, error } = await (round.actingAs
    ? query.eq("id", round.actingAs)
    : query.eq("email", real.email)
  ).maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("This test round has no player for you. Start a new one on the Test page.");
  return data as PlayerRow;
});

export async function requireAdmin(): Promise<Me> {
  const me = await requireMe();
  if (!me.is_admin) redirect("/");
  return me;
}

/** A real admin, whatever player they're playing as in a test round. */
export async function requireRealAdmin(): Promise<Me> {
  const me = await realMe();
  if (!me.is_admin) redirect("/");
  return me;
}

export type Game = {
  season: Season;
  today: GameDate;
  open: GameDate[];
  players: Player[];
  playerRows: PlayerRow[];
  submissions: Submission[];
  ratings: Rating[];
  /** Every gambling wheel spin. */
  spins: Spin[];
  songs: Map<string, Song>;
  /** Each day's theme, past and future: everyone sees them on the calendar. Days without one aren't in it. */
  themes: Map<GameDate, string>;
  /** Every saved day theme row, including which pool idea it came from. */
  dayThemeRows: Map<GameDate, DayThemeRow>;
  themePool: ThemeRow[];
};

async function loadDayThemes(): Promise<Map<GameDate, DayThemeRow>> {
  const { data, error } = await (await gameDb()).from("day_themes").select("game_date, theme_text, theme_id");
  if (error) throw error;
  return new Map(
    data.map((r) => [r.game_date, { date: r.game_date, text: r.theme_text, themeId: r.theme_id }]),
  );
}

/** Everything in the game. A season is at most a few thousand rows, so we load it all. */
export async function loadGame(): Promise<Game> {
  const db = await gameDb();
  const [players, submissions, ratings, spins, songs, pool, dayThemeRows] = await Promise.all([
    db.from("players").select("*").order("display_name"),
    db.from("submissions").select("id, player_id, game_date, round, song_id"),
    db.from("ratings").select("submission_id, rater_id, score"),
    db.from("spins").select("player_id, game_date, won, penalty_date, created_at"),
    db.from("songs").select("id, title, artist, artwork_url, spotify_url, apple_music_url"),
    db.from("themes").select("id, text, submitted_by, created_at").order("created_at", { ascending: false }),
    loadDayThemes(),
  ]);
  if (pool.error) throw pool.error;
  for (const r of [players, submissions, ratings, spins, songs]) if (r.error) throw r.error;

  const { season, today } = await gameClock();
  const playerRows = players.data as PlayerRow[];
  const open = openDates(season, today);
  const themePool: ThemeRow[] = pool.data.map((t) => ({
    id: t.id,
    text: t.text,
    submittedBy: t.submitted_by,
    createdAt: t.created_at,
  }));
  const themes = new Map<GameDate, string>();
  for (const row of dayThemeRows.values()) if (row.text) themes.set(row.date, row.text);
  return {
    season,
    today,
    open,
    themes,
    dayThemeRows,
    themePool,
    playerRows,
    players: playerRows.map((p) => ({ id: p.id, name: p.display_name, joinedOn: p.joined_on })),
    submissions: submissions.data!.map((s) => ({
      id: s.id,
      playerId: s.player_id,
      date: s.game_date,
      round: s.round,
      songId: s.song_id,
    })),
    ratings: ratings.data!.map((r) => ({
      submissionId: r.submission_id,
      raterId: r.rater_id,
      score: Number(r.score),
    })),
    spins: spins.data!.map((s) => ({
      playerId: s.player_id,
      date: s.game_date,
      won: s.won,
      penaltyDate: s.penalty_date,
      at: s.created_at,
    })),
    songs: new Map(
      songs.data!.map((s) => [
        s.id,
        {
          id: s.id,
          title: s.title,
          artist: s.artist,
          artworkUrl: s.artwork_url,
          spotifyUrl: s.spotify_url,
          appleMusicUrl: s.apple_music_url,
        },
      ]),
    ),
  };
}

/** How a day plays out, with the gambling wheel's spins counted. */
export function outcomeOf(game: Game, date: GameDate): DayOutcome {
  return dayOutcome(date, game.players, game.submissions, game.ratings, game.spins);
}

/** The day a spin lost on `date` would cost a point on, or null if none is left. */
export function penaltyDateIn(game: Game, date: GameDate): GameDate | null {
  return penaltyDateFor(date, seasonDates(game.season), game.today, (d) => outcomeOf(game, d).rounds[0].revealed);
}
