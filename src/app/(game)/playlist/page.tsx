import Link from "next/link";
import { EyeOff, ExternalLink, ListMusic, Music, Search, Trophy } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { roundLabel } from "@/components/DayView";
import { dayHref } from "@/lib/calendar";
import { loadGame, requirePlayer } from "@/lib/data";
import { listenLink, SERVICE_NAMES } from "@/lib/music";
import { buildPlaylist } from "@/lib/playlist";
import { formatDate } from "@/lib/time";

export const dynamic = "force-dynamic";

const ordinal = (n: number) => `${n}${n === 1 ? "st" : n === 2 ? "nd" : n === 3 ? "rd" : "th"}`;

export default async function PlaylistPage() {
  const me = await requirePlayer();
  const game = await loadGame();
  const days = buildPlaylist(game, game.open, me.id);
  const count = days.reduce((n, d) => n + d.entries.length, 0);
  const nameOf = (id: string) => (id === me.id ? "You" : (game.players.find((p) => p.id === id)?.name ?? "?"));

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
          <ListMusic className="size-6 text-violet-300" aria-hidden />
          Playlist
        </h1>
        <p className="text-sm text-muted-foreground">
          {count === 0
            ? "No songs yet. They show up here as each day's songs come in."
            : `All ${count} ${count === 1 ? "song" : "songs"} sent so far, newest day first. Who sent a song stays hidden until that day's results are out.`}
        </p>
      </div>

      {days.map((day) => {
        const theme = game.themes.get(day.date);
        return (
          <Card key={day.date}>
            <CardHeader>
              <CardTitle className="flex-wrap">
                <Link href={dayHref(day.date)} className="no-underline hover:text-violet-200">
                  {formatDate(day.date)}
                </Link>
                {theme ? <Badge>{theme}</Badge> : null}
                {day.entries.some((e) => !e.revealed) ? (
                  <Badge variant="warning">
                    <EyeOff />
                    In play
                  </Badge>
                ) : null}
              </CardTitle>
              {day.entries.some((e) => e.round > 1) ? (
                <CardDescription>Includes tiebreak songs.</CardDescription>
              ) : null}
            </CardHeader>
            <CardContent>
              <ol className="grid gap-2">
                {day.entries.map((e) => {
                  const song = game.songs.get(e.submission.songId);
                  if (!song) return null;
                  const link = listenLink(song, me.service);
                  return (
                    <li
                      key={e.submission.id}
                      className={
                        e.winner
                          ? "flex items-center gap-3 rounded-lg border border-gold/50 bg-gold/5 px-3 py-2"
                          : "flex items-center gap-3 rounded-lg border bg-background/30 px-3 py-2"
                      }
                    >
                      {song.artworkUrl ? (
                        <img src={song.artworkUrl} alt="" width={40} height={40} className="size-10 flex-none rounded-md object-cover" />
                      ) : (
                        <div className="grid size-10 flex-none place-items-center rounded-md bg-gradient-to-br from-primary/40 to-fuchsia-500/30">
                          <Music className="size-4 text-violet-200" />
                        </div>
                      )}
                      <div className="grid min-w-0 flex-1">
                        <strong className="truncate">{song.title}</strong>
                        <span className="truncate text-sm text-muted-foreground">
                          {song.artist}
                          {" · "}
                          {e.senderId ? nameOf(e.senderId) : "sender hidden"}
                          {e.round > 1 ? ` · ${roundLabel(e.round)}` : ""}
                        </span>
                      </div>
                      {e.winner ? (
                        <Badge variant="gold">
                          <Trophy />
                          Winner
                        </Badge>
                      ) : e.rank ? (
                        <span className="hidden text-xs text-muted-foreground sm:inline">{ordinal(e.rank)}</span>
                      ) : null}
                      <a
                        href={link.url}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`${link.exact ? "Open" : "Search"} ${song.title} on ${SERVICE_NAMES[link.service]}`}
                        className="inline-flex flex-none items-center gap-1 rounded-full bg-primary/20 px-3 py-1 text-xs font-medium text-violet-100 no-underline transition-colors hover:bg-primary/35 hover:text-white"
                      >
                        <span className="hidden sm:inline">{SERVICE_NAMES[link.service]}</span>
                        {link.exact ? <ExternalLink className="size-3" /> : <Search className="size-3" />}
                      </a>
                    </li>
                  );
                })}
              </ol>
            </CardContent>
          </Card>
        );
      })}
    </>
  );
}
