import { CalendarDays, Clock, Gavel } from "lucide-react";
import type { Game, Me } from "@/lib/data";
import { outcomeOn, votingOn } from "@/lib/game";
import { formatDate, seasonDates } from "@/lib/time";
import { OpenRound, RoundResults } from "./DayView";
import { Badge } from "./ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card";

/**
 * A guest judge's whole app: the days they judge, the songs waiting on their
 * ratings, and the results of days they've judged.
 */
export function JudgeHome({ game, me }: { game: Game; me: Me }) {
  const myDays = seasonDates(game.season).filter((d) => {
    const voting = votingOn(d, game);
    return voting.kind === "judges" && voting.judges.some((j) => j.id === me.id);
  });
  const opened = myDays.filter((d) => d <= game.today).reverse();
  const upcoming = myDays.filter((d) => d > game.today);
  const outcomes = opened.map((d) => outcomeOn(game, d));
  const toRate = outcomes.filter((o) => !o.current.revealed);
  const finished = outcomes.filter((o) => o.current.revealed);

  return (
    <>
      <Card className="glow">
        <CardHeader>
          <CardTitle className="text-2xl">
            <Gavel className="size-6 text-gold" aria-hidden />
            Welcome, judge {me.display_name}
          </CardTitle>
          <CardDescription className="text-base">
            You&apos;re a guest judge for DJ December. You don&apos;t send songs: on the days you&apos;re brought in,
            the players each send a song and you rate every one from 1 to 10. Your ratings decide who wins the day.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {myDays.length === 0 ? (
            <p className="text-muted-foreground">You haven&apos;t been given a day to judge yet. Check back soon.</p>
          ) : null}
          {upcoming.length > 0 ? (
            <div className="flex flex-col gap-2">
              <h2 className="text-sm font-semibold tracking-wider text-violet-300 uppercase">Coming up</h2>
              <ul className="grid gap-2">
                {upcoming.map((d) => (
                  <li key={d} className="flex flex-wrap items-center gap-2 rounded-lg border bg-background/30 px-3 py-2">
                    <CalendarDays className="size-4 text-violet-300" aria-hidden />
                    <strong>{formatDate(d)}</strong>
                    <Badge variant="secondary">
                      <Clock />
                      Opens 5 AM MST
                    </Badge>
                    {game.themes.get(d) ? <Badge>{game.themes.get(d)}</Badge> : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {toRate.length > 0 ? <h2 className="mt-2 text-2xl font-bold tracking-tight">To rate</h2> : null}
      {toRate.map((o) => (
        <OpenRound key={o.date} game={game} me={me} status={o.current} voting={o.voting} />
      ))}

      {finished.length > 0 ? <h2 className="mt-2 text-2xl font-bold tracking-tight">Days you judged</h2> : null}
      {finished.map((o) => (
        <RoundResults key={o.date} game={game} me={me} status={o.current} outcome={o} />
      ))}
    </>
  );
}
