// Turns a pasted Spotify or Apple Music link into one song with links to both
// services. Nobody signs in to either service: the public song.link (Odesli) API
// matches the song across services, and the public Spotify oEmbed and iTunes
// lookup endpoints fill in when it can't.

export type ResolvedSong = {
  /** Odesli's id for the song when it matched, else a service-specific id. */
  key: string;
  title: string;
  artist: string;
  artworkUrl: string | null;
  spotifyUrl: string | null;
  appleMusicUrl: string | null;
};

export type Service = "spotify" | "apple";

export class SongLinkError extends Error {}

type ParsedLink =
  | { service: "spotify"; trackId: string; url: string }
  | { service: "apple"; trackId: string; url: string };

/** Accepts Spotify track links and Apple Music song links. */
export function parseSongLink(input: string): ParsedLink {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    throw new SongLinkError("That doesn't look like a link.");
  }

  if (url.hostname === "open.spotify.com") {
    const match = url.pathname.match(/\/track\/([A-Za-z0-9]{10,})/);
    if (!match) throw new SongLinkError("Paste a link to a Spotify song, not an album or playlist.");
    return {
      service: "spotify",
      trackId: match[1],
      url: `https://open.spotify.com/track/${match[1]}`,
    };
  }

  if (url.hostname === "music.apple.com" || url.hostname === "itunes.apple.com") {
    // Song links look like /us/song/name/123 or /us/album/name/456?i=123.
    const fromQuery = url.searchParams.get("i");
    const fromSong = url.pathname.match(/\/song\/(?:[^/]+\/)?(\d+)/)?.[1];
    const trackId = fromQuery ?? fromSong;
    if (!trackId || !/^\d+$/.test(trackId)) {
      throw new SongLinkError("Paste a link to an Apple Music song, not an album or playlist.");
    }
    return { service: "apple", trackId, url: url.toString() };
  }

  throw new SongLinkError("Paste a Spotify or Apple Music song link.");
}

type OdesliEntity = {
  title?: string;
  artistName?: string;
  thumbnailUrl?: string;
};

export type OdesliResponse = {
  entityUniqueId: string;
  entitiesByUniqueId: Record<string, OdesliEntity>;
  linksByPlatform: Partial<
    Record<"spotify" | "appleMusic" | string, { url: string; entityUniqueId: string }>
  >;
};

/** Pulls the fields we keep out of an Odesli response. */
export function songFromOdesli(data: OdesliResponse): ResolvedSong | null {
  const spotify = data.linksByPlatform.spotify;
  const apple = data.linksByPlatform.appleMusic;
  // Prefer the streaming services' own metadata over whatever was pasted.
  const entity =
    (spotify && data.entitiesByUniqueId[spotify.entityUniqueId]) ||
    (apple && data.entitiesByUniqueId[apple.entityUniqueId]) ||
    data.entitiesByUniqueId[data.entityUniqueId];
  if (!entity?.title) return null;
  return {
    key: data.entityUniqueId,
    title: entity.title,
    artist: entity.artistName ?? "Unknown artist",
    artworkUrl: entity.thumbnailUrl ?? null,
    spotifyUrl: spotify?.url ?? null,
    appleMusicUrl: apple ? cleanAppleUrl(apple.url) : null,
  };
}

/**
 * Odesli hands out geo.music.apple.com links full of tracking params. Keep the
 * plain music.apple.com link with just the song id, which opens and embeds cleanly.
 */
export function cleanAppleUrl(input: string): string {
  try {
    const url = new URL(input);
    if (!url.hostname.endsWith("apple.com")) return input;
    if (url.hostname === "geo.music.apple.com" || url.hostname === "itunes.apple.com") {
      url.hostname = "music.apple.com";
    }
    const track = url.searchParams.get("i");
    url.search = track ? `?i=${track}` : "";
    url.hash = "";
    return url.toString();
  } catch {
    return input;
  }
}

/** True for a link to one Spotify track or one Apple Music song, not a search or album. */
export function isTrackLink(url: string | null, service: Service): url is string {
  if (!url) return false;
  try {
    return parseSongLink(cleanAppleUrl(url)).service === service;
  } catch {
    return false;
  }
}

/** The song.link lookup. An ODESLI_API_KEY lifts its limit of 10 lookups a minute. */
export function odesliRequestUrl(url: string, key = process.env.ODESLI_API_KEY): string {
  const params = new URLSearchParams({ url, userCountry: "US" });
  if (key) params.set("key", key);
  return `https://api.song.link/v1-alpha.1/links?${params}`;
}

/** Lowercase, no accents, punctuation or "(Remastered 2011)"-style tags, for matching names. */
export function normalizeName(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s*[([][^)\]]*[)\]]/g, "")
    .replace(/\s+-\s+.*$/, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

type ItunesTrack = { trackName?: string; artistName?: string; trackViewUrl?: string; kind?: string };

/** The iTunes search result that is the same song, or null if none clearly is. */
export function pickItunesMatch(results: ItunesTrack[], title: string, artist: string): string | null {
  const wantTitle = normalizeName(title);
  const wantArtist = normalizeName(artist);
  if (!wantTitle || !wantArtist) return null;
  const sameArtist = (a: string) => a === wantArtist || a.includes(wantArtist) || wantArtist.includes(a);
  const candidates = results.filter(
    (r) => r.trackViewUrl && r.trackName && r.artistName && (r.kind ?? "song") === "song" && sameArtist(normalizeName(r.artistName)),
  );
  // Same title word for word first, then the same title once tags like
  // "(2011 Remaster)" are dropped, skipping live and remix versions nobody asked for.
  const plain = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const versionTags = /\b(live|remix|mix|acoustic|instrumental|karaoke|cover|demo|sped up|slowed)\b/;
  const wantsVersion = versionTags.test(plain(title));
  const match =
    candidates.find((r) => plain(r.trackName!) === plain(title)) ??
    candidates.find(
      (r) => normalizeName(r.trackName!) === wantTitle && (wantsVersion || !versionTags.test(plain(r.trackName!))),
    );
  return match ? cleanAppleUrl(match.trackViewUrl!) : null;
}

async function fetchJson<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(8000), cache: "no-store" });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

async function fetchText(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(8000), cache: "no-store" });
    return res.ok ? await res.text() : null;
  } catch {
    return null;
  }
}

/** Reads the artist off a Spotify track page, which oEmbed leaves out. */
export function spotifyArtistFromPage(html: string): string | null {
  const meta = (name: string) =>
    html.match(new RegExp(`<meta[^>]+(?:name|property)="${name}"[^>]+content="([^"]*)"`))?.[1] ?? null;
  const decode = (s: string) =>
    s.replace(/&amp;/g, "&").replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').trim();
  const musician = meta("music:musician_description");
  if (musician) return decode(musician);
  // "Artist · Album · Song · 2011"
  const description = meta("og:description");
  const first = description?.split(" · ")[0];
  return first && description!.includes(" · ") ? decode(first) : null;
}

/**
 * Finds the same song on Apple Music with the public iTunes search, by title and
 * artist. answered is false when the search itself failed.
 */
async function searchAppleMusic(title: string, artist: string): Promise<{ url: string | null; answered: boolean }> {
  if (!title || !artist) return { url: null, answered: true };
  const term = encodeURIComponent(`${title} ${artist}`);
  const data = await fetchJson<{ results?: ItunesTrack[] }>(
    `https://itunes.apple.com/search?term=${term}&media=music&entity=song&limit=10&country=US`,
  );
  if (!data) return { url: null, answered: false };
  return { url: pickItunesMatch(data.results ?? [], title, artist), answered: true };
}

async function spotifyFallback(link: ParsedLink & { service: "spotify" }): Promise<ResolvedSong | null> {
  const data = await fetchJson<{ title?: string; thumbnail_url?: string }>(
    `https://open.spotify.com/oembed?url=${encodeURIComponent(link.url)}`,
  );
  if (!data?.title) return null;
  // oEmbed gives the song title but not the artist, so read that off the track page.
  const page = await fetchText(link.url);
  return {
    key: `SPOTIFY_SONG::${link.trackId}`,
    title: data.title,
    artist: (page && spotifyArtistFromPage(page)) ?? "",
    artworkUrl: data.thumbnail_url ?? null,
    spotifyUrl: link.url,
    appleMusicUrl: null,
  };
}

async function appleFallback(link: ParsedLink & { service: "apple" }): Promise<ResolvedSong | null> {
  const data = await fetchJson<{
    results?: { trackName?: string; artistName?: string; artworkUrl100?: string; trackViewUrl?: string }[];
  }>(`https://itunes.apple.com/lookup?id=${link.trackId}&entity=song`);
  const track = data?.results?.[0];
  if (!track?.trackName) return null;
  return {
    key: `ITUNES_SONG::${link.trackId}`,
    title: track.trackName,
    artist: track.artistName ?? "",
    artworkUrl: track.artworkUrl100 ?? null,
    spotifyUrl: null,
    appleMusicUrl: cleanAppleUrl(link.url),
  };
}

export async function resolveSong(input: string): Promise<ResolvedSong> {
  const link = parseSongLink(input);
  const odesli = await fetchJson<OdesliResponse>(odesliRequestUrl(link.url));
  const song =
    (odesli && songFromOdesli(odesli)) ||
    (link.service === "spotify" ? await spotifyFallback(link) : await appleFallback(link));
  if (!song) throw new SongLinkError("Couldn't find that song. Check the link and try again.");
  // Always keep the link the player pasted, even if matching found a different one.
  if (link.service === "spotify") song.spotifyUrl ??= link.url;
  else song.appleMusicUrl ??= cleanAppleUrl(link.url);
  // song.link missed Apple Music (or was down): search Apple directly.
  if (!song.appleMusicUrl) song.appleMusicUrl = (await searchAppleMusic(song.title, song.artist)).url;
  return song;
}

export type FoundLinks = {
  spotifyUrl: string | null;
  appleMusicUrl: string | null;
  /** False when every lookup failed outright, so it's worth asking again soon. */
  answered: boolean;
};

/**
 * Looks again for the service a saved song is missing. Songs sent while song.link
 * was down or hadn't matched them yet get their other link this way.
 */
export async function findMissingLinks(song: {
  title: string;
  artist: string;
  spotifyUrl: string | null;
  appleMusicUrl: string | null;
}): Promise<FoundLinks> {
  const source = isTrackLink(song.spotifyUrl, "spotify")
    ? song.spotifyUrl
    : isTrackLink(song.appleMusicUrl, "apple")
      ? song.appleMusicUrl
      : null;
  const found: FoundLinks = { spotifyUrl: null, appleMusicUrl: null, answered: false };
  if (!source) return { ...found, answered: true };

  const odesli = await fetchJson<OdesliResponse>(odesliRequestUrl(source));
  const matched = odesli && songFromOdesli(odesli);
  if (odesli) found.answered = true;
  if (matched) {
    found.spotifyUrl = matched.spotifyUrl;
    found.appleMusicUrl = matched.appleMusicUrl;
  }
  if (!found.appleMusicUrl && !isTrackLink(song.appleMusicUrl, "apple")) {
    const apple = await searchAppleMusic(song.title, song.artist);
    found.appleMusicUrl = apple.url;
    if (apple.answered) found.answered = true;
  }
  return found;
}

/** A search on the service, for songs it hasn't been matched on. */
export function searchUrl(service: Service, song: { title: string; artist: string }): string {
  const q = `${song.title} ${song.artist}`.trim();
  return service === "spotify"
    ? `https://open.spotify.com/search/${encodeURIComponent(q)}`
    : `https://music.apple.com/us/search?term=${encodeURIComponent(q)}`;
}

export type ListenLink = { service: Service; url: string; exact: boolean };

/**
 * Where a listener opens a song on a service: the song itself when we have it,
 * otherwise a search there for its title and artist.
 */
export function listenLink(
  song: { title: string; artist: string; spotifyUrl: string | null; appleMusicUrl: string | null },
  service: Service,
): ListenLink {
  const url = service === "spotify" ? song.spotifyUrl : song.appleMusicUrl;
  if (isTrackLink(url, service)) return { service, url: service === "apple" ? cleanAppleUrl(url) : url, exact: true };
  return { service, url: searchUrl(service, song), exact: false };
}

export const SERVICE_NAMES: Record<Service, string> = { spotify: "Spotify", apple: "Apple Music" };

/** The embeddable player URL for a song on the listener's chosen service. */
export function embedUrl(
  song: { spotifyUrl: string | null; appleMusicUrl: string | null },
  preferred: Service,
): string | null {
  const spotify = () => {
    const id = song.spotifyUrl?.match(/\/track\/([A-Za-z0-9]+)/)?.[1];
    return id ? `https://open.spotify.com/embed/track/${id}` : null;
  };
  const apple = () => {
    if (!isTrackLink(song.appleMusicUrl, "apple")) return null;
    const url = new URL(cleanAppleUrl(song.appleMusicUrl));
    url.hostname = "embed.music.apple.com";
    return url.toString();
  };
  return preferred === "apple" ? (apple() ?? spotify()) : (spotify() ?? apple());
}
