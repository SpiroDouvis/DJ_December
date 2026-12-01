import { afterEach, describe, expect, it, vi } from "vitest";
import {
  cleanAppleUrl,
  embedUrl,
  findMissingLinks,
  isTrackLink,
  listenLink,
  normalizeName,
  odesliRequestUrl,
  parseSongLink,
  pickItunesMatch,
  resolveSong,
  songFromOdesli,
  SongLinkError,
  spotifyArtistFromPage,
} from "@/lib/music";

describe("parseSongLink", () => {
  it("reads Spotify track links and drops tracking params", () => {
    expect(parseSongLink("https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT?si=abc")).toEqual({
      service: "spotify",
      trackId: "4cOdK2wGLETKBW3PvgPWqT",
      url: "https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT",
    });
    expect(parseSongLink("https://open.spotify.com/intl-de/track/4cOdK2wGLETKBW3PvgPWqT").trackId).toBe(
      "4cOdK2wGLETKBW3PvgPWqT",
    );
  });
  it("reads Apple Music album?i= and song links", () => {
    expect(parseSongLink("https://music.apple.com/us/album/never-gonna-give-you-up/1558533900?i=1558534271").trackId).toBe(
      "1558534271",
    );
    expect(parseSongLink("https://music.apple.com/us/song/never-gonna-give-you-up/1558534271").trackId).toBe(
      "1558534271",
    );
  });
  it("rejects albums, playlists and other sites", () => {
    expect(() => parseSongLink("https://open.spotify.com/album/abcdefghijklmnop")).toThrow(SongLinkError);
    expect(() => parseSongLink("https://music.apple.com/us/album/x/1558533900")).toThrow(SongLinkError);
    expect(() => parseSongLink("https://youtube.com/watch?v=x")).toThrow(SongLinkError);
    expect(() => parseSongLink("not a link")).toThrow(SongLinkError);
  });
});

describe("songFromOdesli", () => {
  it("takes both links and the Spotify metadata", () => {
    const song = songFromOdesli({
      entityUniqueId: "SPOTIFY_SONG::abc",
      entitiesByUniqueId: {
        "SPOTIFY_SONG::abc": { title: "Song", artistName: "Artist", thumbnailUrl: "https://img/x.jpg" },
        "ITUNES_SONG::123": { title: "Song (Remastered)", artistName: "Artist" },
      },
      linksByPlatform: {
        spotify: { url: "https://open.spotify.com/track/abc", entityUniqueId: "SPOTIFY_SONG::abc" },
        appleMusic: { url: "https://geo.music.apple.com/us/album/_/1?i=123", entityUniqueId: "ITUNES_SONG::123" },
      },
    });
    expect(song).toEqual({
      key: "SPOTIFY_SONG::abc",
      title: "Song",
      artist: "Artist",
      artworkUrl: "https://img/x.jpg",
      spotifyUrl: "https://open.spotify.com/track/abc",
      appleMusicUrl: "https://music.apple.com/us/album/_/1?i=123",
    });
  });
});

describe("embedUrl", () => {
  const song = {
    spotifyUrl: "https://open.spotify.com/track/abc123",
    appleMusicUrl: "https://music.apple.com/us/album/x/1?i=2",
  };
  it("uses the listener's service", () => {
    expect(embedUrl(song, "spotify")).toBe("https://open.spotify.com/embed/track/abc123");
    expect(embedUrl(song, "apple")).toBe("https://embed.music.apple.com/us/album/x/1?i=2");
  });
  it("falls back to the other service", () => {
    expect(embedUrl({ ...song, appleMusicUrl: null }, "apple")).toBe("https://open.spotify.com/embed/track/abc123");
  });
});

describe("cleanAppleUrl", () => {
  it("turns song.link's geo links into plain Apple Music song links", () => {
    expect(
      cleanAppleUrl("https://geo.music.apple.com/us/album/_/1558533900?i=1558534271&mt=1&app=music&ls=1&at=1000lHKX"),
    ).toBe("https://music.apple.com/us/album/_/1558533900?i=1558534271");
    expect(cleanAppleUrl("https://music.apple.com/us/album/x/1?i=2&uo=4")).toBe("https://music.apple.com/us/album/x/1?i=2");
  });
  it("leaves other links alone", () => {
    expect(cleanAppleUrl("https://open.spotify.com/track/abc?si=1")).toBe("https://open.spotify.com/track/abc?si=1");
  });
});

describe("isTrackLink", () => {
  it("knows song links from searches and the wrong service", () => {
    expect(isTrackLink("https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT", "spotify")).toBe(true);
    expect(isTrackLink("https://open.spotify.com/search/Africa%20Toto", "spotify")).toBe(false);
    expect(isTrackLink("https://geo.music.apple.com/us/album/_/1?i=123&mt=1", "apple")).toBe(true);
    expect(isTrackLink("https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT", "apple")).toBe(false);
    expect(isTrackLink(null, "apple")).toBe(false);
  });
});

describe("odesliRequestUrl", () => {
  it("adds the API key only when there is one", () => {
    expect(odesliRequestUrl("https://open.spotify.com/track/abc", "")).toBe(
      "https://api.song.link/v1-alpha.1/links?url=https%3A%2F%2Fopen.spotify.com%2Ftrack%2Fabc&userCountry=US",
    );
    expect(odesliRequestUrl("https://open.spotify.com/track/abc", "k1")).toContain("&key=k1");
  });
});

describe("matching names", () => {
  it("ignores case, accents, punctuation and remaster tags", () => {
    expect(normalizeName("Beyoncé")).toBe("beyonce");
    expect(normalizeName("Dreams (2004 Remaster)")).toBe("dreams");
    expect(normalizeName("Mr. Brightside - Remastered 2011")).toBe("mr brightside");
    expect(normalizeName("Earth, Wind & Fire")).toBe("earth wind and fire");
  });

  const results = [
    { kind: "song", trackName: "Dreams", artistName: "The Cranberries", trackViewUrl: "https://music.apple.com/us/album/a/1?i=10&uo=4" },
    { kind: "song", trackName: "Dreams (Live)", artistName: "Fleetwood Mac", trackViewUrl: "https://music.apple.com/us/album/b/2?i=20&uo=4" },
    { kind: "song", trackName: "Dreams", artistName: "Fleetwood Mac", trackViewUrl: "https://music.apple.com/us/album/c/3?i=30&uo=4" },
  ];
  it("picks the iTunes result with the same title and artist", () => {
    expect(pickItunesMatch(results, "Dreams - 2004 Remaster", "Fleetwood Mac")).toBe("https://music.apple.com/us/album/c/3?i=30");
  });
  it("gives up rather than guess", () => {
    expect(pickItunesMatch(results, "Rhiannon", "Fleetwood Mac")).toBeNull();
    expect(pickItunesMatch(results, "Dreams", "")).toBeNull();
  });
});

describe("spotifyArtistFromPage", () => {
  it("reads the artist off a Spotify track page", () => {
    expect(spotifyArtistFromPage('<meta name="music:musician_description" content="Simon &amp; Garfunkel"/>')).toBe(
      "Simon & Garfunkel",
    );
    expect(spotifyArtistFromPage('<meta property="og:description" content="Toto · Toto IV · Song · 1982"/>')).toBe("Toto");
    expect(spotifyArtistFromPage("<html></html>")).toBeNull();
  });
});

describe("listenLink", () => {
  const song = { title: "Africa", artist: "Toto", spotifyUrl: "https://open.spotify.com/track/abc1234567", appleMusicUrl: null };
  it("opens the song itself on the listener's service", () => {
    expect(listenLink(song, "spotify")).toEqual({ service: "spotify", url: song.spotifyUrl, exact: true });
    expect(
      listenLink({ ...song, appleMusicUrl: "https://geo.music.apple.com/us/album/_/1?i=2&mt=1" }, "apple"),
    ).toEqual({ service: "apple", url: "https://music.apple.com/us/album/_/1?i=2", exact: true });
  });
  it("searches the listener's service when the song isn't matched there", () => {
    expect(listenLink(song, "apple")).toEqual({
      service: "apple",
      url: "https://music.apple.com/us/search?term=Africa%20Toto",
      exact: false,
    });
    expect(listenLink({ ...song, spotifyUrl: "https://open.spotify.com/search/Africa%20Toto" }, "spotify").exact).toBe(false);
  });
});

describe("looking songs up", () => {
  afterEach(() => vi.unstubAllGlobals());

  function stubFetch(routes: Record<string, unknown>) {
    const fetchMock = vi.fn(async (url: string) => {
      const hit = Object.entries(routes).find(([prefix]) => url.startsWith(prefix));
      if (!hit || hit[1] === null) return new Response("nope", { status: 500 });
      return typeof hit[1] === "string" ? new Response(hit[1]) : Response.json(hit[1]);
    });
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  }

  const odesli = {
    entityUniqueId: "ITUNES_SONG::2",
    entitiesByUniqueId: {
      "SPOTIFY_SONG::abc1234567": { title: "Africa", artistName: "Toto" },
      "ITUNES_SONG::2": { title: "Africa", artistName: "Toto" },
    },
    linksByPlatform: {
      spotify: { url: "https://open.spotify.com/track/abc1234567", entityUniqueId: "SPOTIFY_SONG::abc1234567" },
      appleMusic: { url: "https://geo.music.apple.com/us/album/_/1?i=2&mt=1&app=music", entityUniqueId: "ITUNES_SONG::2" },
    },
  };

  it("converts an Apple Music link to Spotify through song.link", async () => {
    stubFetch({ "https://api.song.link/": odesli });
    const song = await resolveSong("https://music.apple.com/us/album/africa/1?i=2");
    expect(song.spotifyUrl).toBe("https://open.spotify.com/track/abc1234567");
    expect(song.appleMusicUrl).toBe("https://music.apple.com/us/album/_/1?i=2");
  });

  it("finds a Spotify song on Apple Music when song.link is down", async () => {
    stubFetch({
      "https://api.song.link/": null,
      "https://open.spotify.com/oembed": { title: "Africa" },
      "https://open.spotify.com/track/": '<meta property="og:description" content="Toto · Toto IV · Song · 1982"/>',
      "https://itunes.apple.com/search": {
        results: [{ kind: "song", trackName: "Africa", artistName: "TOTO", trackViewUrl: "https://music.apple.com/us/album/africa/9?i=8&uo=4" }],
      },
    });
    const song = await resolveSong("https://open.spotify.com/track/abc1234567?si=x");
    expect(song).toMatchObject({
      title: "Africa",
      artist: "Toto",
      spotifyUrl: "https://open.spotify.com/track/abc1234567",
      appleMusicUrl: "https://music.apple.com/us/album/africa/9?i=8",
    });
  });

  it("fills in a saved song's missing link later", async () => {
    stubFetch({ "https://api.song.link/": odesli });
    const found = await findMissingLinks({
      title: "Africa",
      artist: "Toto",
      spotifyUrl: null,
      appleMusicUrl: "https://music.apple.com/us/album/africa/1?i=2",
    });
    expect(found).toMatchObject({ spotifyUrl: "https://open.spotify.com/track/abc1234567", answered: true });
  });

  it("says when every lookup failed, so it's tried again soon", async () => {
    stubFetch({ "https://api.song.link/": null, "https://itunes.apple.com/": null });
    const found = await findMissingLinks({
      title: "Africa",
      artist: "Toto",
      spotifyUrl: "https://open.spotify.com/track/abc1234567",
      appleMusicUrl: null,
    });
    expect(found).toEqual({ spotifyUrl: null, appleMusicUrl: null, answered: false });
  });

  it("doesn't look up test songs that only have a search link", async () => {
    const fetchMock = stubFetch({});
    const found = await findMissingLinks({
      title: "Africa",
      artist: "Toto",
      spotifyUrl: "https://open.spotify.com/search/Africa%20Toto",
      appleMusicUrl: null,
    });
    expect(found.answered).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
