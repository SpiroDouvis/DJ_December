import Link from "next/link";
import { Award, Crown, Sparkles } from "lucide-react";
import type { Game, Me } from "@/lib/data";
import { dayHref } from "@/lib/calendar";
import { dayOutcome } from "@/lib/game";
import { HALL_OF_FAME_MIN, hallOfFame } from "@/lib/hallOfFame";
import { formatDate } from "@/lib/time";
import { roundLabel } from "./DayView";
import { FadeIn, Stagger, StaggerItem } from "./motion";
import { SongCard } from "./SongCard";
import { SongEmotes } from "./SongEmotes";
import { Badge } from "./ui/badge";
import { Card, CardDescription, CardHeader, CardTitle } from "./ui/card";

export function HallOfFameView({ game, me }: { game: Game; me: Me }) {
  const outcomes = game.open.map((d) => dayOutcome(d, game.players, game.submissions, game.ratings));
  const entries = hallOfFame(outcomes, game.ratings);
  const nameOf = (id: string) => game.players.find((p) => p.id === id)?.name ?? "?";

  return (
    <>
      <Card className="glow">
        <CardHeader>
          <CardTitle className="text-2xl">
            <Award className="size-6 text-gold" aria-hidden />
            Hall of Fame
          </CardTitle>
          <CardDescription className="text-base">
            Songs that averaged {HALL_OF_FAME_MIN} or higher from everyone who rated them. A song gets in
            automatically when its day&apos;s results come out.
          </CardDescription>
        </CardHeader>
      </Card>

      {entries.length === 0 ? (
        <FadeIn>
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-gold/30 bg-gold/5 px-6 py-14 text-center">
            <div className="grid size-16 place-items-center rounded-full bg-gold/10">
              <Sparkles className="size-8 text-gold" aria-hidden />
            </div>
            <h2 className="text-xl font-bold tracking-tight">Nobody&apos;s made it yet</h2>
            <p className="max-w-sm text-muted-foreground">
              Send a song that averages {HALL_OF_FAME_MIN} or more on its day and it&apos;ll be the first one up here.
            </p>
          </div>
        </FadeIn>
      ) : (
        <Stagger className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {entries.map((e, i) => {
            const song = game.songs.get(e.submission.songId);
            if (!song) return null;
            const theme = game.themes.get(e.date);
            return (
              <StaggerItem key={e.submission.id}>
                <SongCard
                  song={song}
                  service={me.service}
                  highlight={i === 0}
                  label={`${e.average.toFixed(2)} avg · ${nameOf(e.submission.playerId)}`}
                >
                  <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
                    <Link href={dayHref(e.date)} className="no-underline">
                      <Badge variant="outline">
                        {[formatDate(e.date), roundLabel(e.round)].filter(Boolean).join(" · ")}
                      </Badge>
                    </Link>
                    {e.winner ? (
                      <Badge variant="gold">
                        <Crown />
                        Day winner
                      </Badge>
                    ) : null}
                    {theme ? <Badge variant="secondary">{theme}</Badge> : null}
                    <span className="text-muted-foreground">
                      {e.ratingCount} {e.ratingCount === 1 ? "rating" : "ratings"}
                    </span>
                  </div>
                  <SongEmotes game={game} me={me} submission={e.submission} />
                </SongCard>
              </StaggerItem>
            );
          })}
        </Stagger>
      )}
    </>
  );
}
