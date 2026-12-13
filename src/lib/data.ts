import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { authClient, dataClient } from "./supabase/server";
import { adminEmails } from "./supabase/env";
import { lockKey, outcomeOn, penaltyDateFor, soloDays, type DayOutcome, type DaySpecial, type Player, type Rating, type Spin, type Submission } from "./game";
import type { Service } from "./music";
import type { Reaction } from "./reactions";
import type { DayThemeRow, ThemeRow } from "./themes";
import { gameDateOf, openDates, seasonDates, seasonFromEnv, type GameDate, type Season } from "./time";

export type PlayerRow = {
  id: string;
  email: string;
  display_name: string;
  is_admin: boolean;
  service: Service;
  joined_on: string;
  /** "judge" for guest judges, who rate on their days but never send songs. */
  role: "player" | "judge";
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

/** A player, not a guest judge. Judges can't use this page, so they go to Today. */
export async function requirePlayer(): Promise<Me> {
  const me = await requireMe();
  if (me.role === "judge") redirect("/");
  return me;
}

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
  /** People who send songs. Guest judges aren't in here. */
  players: Player[];
  playerRows: PlayerRow[];
  /** Guest judges. */
  judges: Player[];
  judgeRows: PlayerRow[];
  /** Solo and guest judge setups by day. Normal days aren't in it. */
  specials: Map<GameDate, DaySpecial>;
  /** Each day's solo player, for owedDates. */
  solo: Map<GameDate, string>;
  submissions: Submission[];
  ratings: Rating[];
  /** Every gambling wheel spin. */
  spins: Spin[];
  /** Solo and guest judge lock-ins, as lockKey()s. Null until the lock-in migration has been run. */
  locks: Set<string> | null;
  /** Rankings admins set by hand: by day, submission id to rank. */
  overrides: Map<GameDate, Map<string, number>>;
  songs: Map<string, Song>;
  /** Each day's theme, past and future: everyone sees them on the calendar. Days without one aren't in it. */
  themes: Map<GameDate, string>;
  /** Every saved day theme row, including which pool idea it came from. */
  dayThemeRows: Map<GameDate, DayThemeRow>;
  themePool: ThemeRow[];
  /** Emote reactions on songs. */
  reactions: Reaction[];
};

/**
 * Every emote reaction. Before the reactions migration has been run the table
 * doesn't exist, so that reads as no reactions rather than breaking every page.
 */
async function loadReactions(): Promise<Reaction[]> {
  const { data, error } = await (await gameDb()).from("reactions").select("submission_id, player_id, emote, created_at").order("created_at");
  if (error) {
    if (error.code === "42P01" || error.code === "PGRST205") return [];
    throw error;
  }
  return data.map((r) => ({ submissionId: r.submission_id, playerId: r.player_id, emote: r.emote }));
}

/**
 * Every gambling wheel spin. Before the spins migration has been run the table
 * doesn't exist, so that reads as no spins rather than breaking every page.
 */
async function loadSpins(): Promise<Spin[]> {
  const { data, error } = await (await gameDb())
    .from("spins")
    .select("player_id, game_date, won, penalty_date, created_at");
  if (error) {
    if (error.code === "42P01" || error.code === "PGRST205") return [];
    throw error;
  }
  return data.map((s) => ({
    playerId: s.player_id,
    date: s.game_date,
    won: s.won,
    penaltyDate: s.penalty_date,
    at: s.created_at,
  }));
}

const missingTable = (code: string | undefined) => code === "42P01" || code === "PGRST205";

/**
 * Every solo and guest judge lock-in. Before the lock-in migration has been run
 * the table doesn't exist, so that reads as null: lock-in is off and every
 * rating counts, as it did before.
 */
async function loadLocks(): Promise<Set<string> | null> {
  const { data, error } = await (await gameDb()).from("rating_locks").select("game_date, round, rater_id");
  if (error) {
    if (missingTable(error.code)) return null;
    throw error;
  }
  return new Set(data.map((l) => lockKey(l.game_date, l.round, l.rater_id)));
}

/** Rankings admins set by hand. None before the migration has been run. */
async function loadOverrides(): Promise<Map<GameDate, Map<string, number>>> {
  const overrides = new Map<GameDate, Map<string, number>>();
  const { data, error } = await (await gameDb()).from("rank_overrides").select("game_date, submission_id, rank");
  if (error) {
    if (missingTable(error.code)) return overrides;
    throw error;
  }
  for (const o of data) {
    if (!overrides.has(o.game_date)) overrides.set(o.game_date, new Map());
    overrides.get(o.game_date)!.set(o.submission_id, o.rank);
  }
  return overrides;
}

async function loadDayThemes(): Promise<Map<GameDate, DayThemeRow>> {
  const { data, error } = await (await gameDb()).from("day_themes").select("game_date, theme_text, theme_id");
  if (error) throw error;
  return new Map(
    data.map((r) => [r.game_date, { date: r.game_date, text: r.theme_text, themeId: r.theme_id }]),
  );
}

async function loadSpecials(): Promise<Map<GameDate, DaySpecial>> {
  const db = await gameDb();
  const [solo, judges] = await Promise.all([
    db.from("solo_days").select("game_date, player_id"),
    db.from("judge_days").select("game_date, judge_id"),
  ]);
  if (solo.error) throw solo.error;
  if (judges.error) throw judges.error;
  const specials = new Map<GameDate, DaySpecial>();
  const of = (date: GameDate) => {
    if (!specials.has(date)) specials.set(date, { soloPlayerId: null, judgeIds: [] });
    return specials.get(date)!;
  };
  for (const r of solo.data) of(r.game_date).soloPlayerId = r.player_id;
  for (const r of judges.data) of(r.game_date).judgeIds.push(r.judge_id);
  return specials;
}

/** Everything in the game. A season is at most a few thousand rows, so we load it all. */
export async function loadGame(): Promise<Game> {
  const db = await gameDb();
  const [players, submissions, ratings, spins, songs, pool, dayThemeRows, specials, reactions, locks, overrides] = await Promise.all([
    db.from("players").select("*").order("display_name"),
    db.from("submissions").select("id, player_id, game_date, round, song_id"),
    db.from("ratings").select("submission_id, rater_id, score"),
    loadSpins(),
    db.from("songs").select("id, title, artist, artwork_url, spotify_url, apple_music_url"),
    db.from("themes").select("id, text, submitted_by, created_at").order("created_at", { ascending: false }),
    loadDayThemes(),
    loadSpecials(),
    loadReactions(),
    loadLocks(),
    loadOverrides(),
  ]);
  if (pool.error) throw pool.error;
  for (const r of [players, submissions, ratings, songs]) if (r.error) throw r.error;

  const { season, today } = await gameClock();
  const everyone = (players.data as PlayerRow[]).map((p) => ({ ...p, role: p.role ?? "player" }));
  const playerRows = everyone.filter((p) => p.role !== "judge");
  const judgeRows = everyone.filter((p) => p.role === "judge");
  const asPlayer = (p: PlayerRow): Player => ({ id: p.id, name: p.display_name, joinedOn: p.joined_on });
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
    reactions,
    playerRows,
    players: playerRows.map(asPlayer),
    judgeRows,
    judges: judgeRows.map(asPlayer),
    specials,
    solo: soloDays(specials),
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
    spins,
    locks,
    overrides,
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

/** How a day plays out, with its solo or guest judge setup and the gambling wheel's spins counted. */
export function outcomeOf(game: Game, date: GameDate): DayOutcome {
  return outcomeOn(game, date);
}

/** The day a spin lost on `date` would cost a point on, or null if none is left. */
export function penaltyDateIn(game: Game, date: GameDate): GameDate | null {
  return penaltyDateFor(date, seasonDates(game.season), game.today, (d) => outcomeOf(game, d).rounds[0].revealed);
}
