import Link from "next/link";
import type { Game, Me } from "@/lib/data";
import { formatScore, outcomeOn, shuffledForDisplay, type DayOutcome, type DayVoting, type RoundStatus } from "@/lib/game";
import { dayHref } from "@/lib/calendar";
import { hallOfFame } from "@/lib/hallOfFame";
import { formatDate } from "@/lib/time";
import { Award, Gavel, Headphones, Hourglass, Trophy } from "lucide-react";
import { ResultBanner, RevealRow, RevealRows, Stagger, StaggerItem, ThemeReveal } from "./motion";
import { RatingForm } from "./RatingForm";
import { SongCard } from "./SongCard";
import { SongEmotes } from "./SongEmotes";
import { WinConfetti } from "./WinConfetti";
import { Badge } from "./ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card";
import { Table, TableHead, TableHeader, TableRow } from "./ui/table";

export const names = (list: string[]) =>
  list.length <= 1 ? list.join("") : `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`;

export const roundLabel = (round: number) =>
  round === 1 ? "" : round === 2 ? "Tiebreak" : `Tiebreak ${round - 1}`;

const title = (status: RoundStatus) =>
  [formatDate(status.date), roundLabel(status.round)].filter(Boolean).join(" · ");

export function ThemeLine({ theme }: { theme?: string }) {
  return theme ? (
    <div>
      <ThemeReveal theme={theme} />
    </div>
  ) : null;
}

/** Says who rates on a solo or guest judge day. Nothing on a normal day. */
export function VotingNote({ voting, meId }: { voting: DayVoting; meId: string }) {
  if (voting.kind === "normal") return null;
  if (voting.kind === "solo") {
    const name = voting.player.name;
    return (
      <div className="flex gap-2.5 rounded-lg border border-primary/40 bg-primary/10 px-3 py-2 text-sm">
        <Headphones className="mt-0.5 size-4 shrink-0 text-violet-300" aria-hidden />
        {voting.player.id === meId ? (
          <span>
            <strong>Your solo day!</strong> You don&apos;t send a song. Everyone else picks one for you, and you&apos;re
            the only one who rates them.
          </span>
        ) : (
          <span>
            <strong>Solo day for {name}.</strong> Pick a song for {name}. Only {name} rates today, and doesn&apos;t send
            a song.
          </span>
        )}
      </div>
    );
  }
  const judging = voting.judges.some((j) => j.id === meId);
  const list = names(voting.judges.map((j) => j.name));
  const several = voting.judges.length > 1;
  return (
    <div className="flex gap-2.5 rounded-lg border border-gold/40 bg-gold/10 px-3 py-2 text-sm">
      <Gavel className="mt-0.5 size-4 shrink-0 text-gold" aria-hidden />
      {judging ? (
        <span>
          <strong>You&apos;re judging this day.</strong> Rate every song.
          {several ? ` Your ratings are averaged with ${names(voting.judges.filter((j) => j.id !== meId).map((j) => j.name))}'s.` : ""}
        </span>
      ) : (
        <span>
          <strong>Guest judge day.</strong> {list} {several ? "rate" : "rates"} every song
          {several ? ", and the average of their ratings decides it" : ""}. Players send songs but don&apos;t rate
          today.
        </span>
      )}
    </div>
  );
}

/** Who the round is waiting on. Public on purpose: slacking should be seen. */
export function WaitingOn({ status }: { status: RoundStatus }) {
  if (status.revealed) return null;
  const songs = status.missingSongs.map((p) => p.name);
  const raters = status.ratingsLeft.map(
    (x) => `${x.player.name} (${x.count} ${x.count === 1 ? "rating" : "ratings"})`,
  );
  return (
    <div className="flex gap-3 rounded-lg border border-warning/30 bg-warning/5 px-4 py-3 text-sm">
      <Hourglass className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
      <div className="grid gap-0.5">
        <strong className="text-warning">Waiting on</strong>
        {songs.length ? <p>No song yet: {names(songs)}</p> : null}
        {raters.length ? <p>Still rating: {names(raters)}</p> : null}
      </div>
    </div>
  );
}

/** A round that hasn't been revealed: anonymous songs, your ratings, and who's holding it up. */
export function OpenRound({
  game,
  me,
  status,
  voting,
}: {
  game: Game;
  me: Me;
  status: RoundStatus;
  voting: DayVoting;
}) {
  const rates = status.raters.some((p) => p.id === me.id);
  const mine = status.submissions.find((s) => s.playerId === me.id);
  const others = shuffledForDisplay(status.submissions.filter((s) => s.playerId !== me.id));
  const myScore = (submissionId: string) =>
    game.ratings.find((r) => r.submissionId === submissionId && r.raterId === me.id)?.score;

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          {me.role === "judge" ? (
            title(status)
          ) : (
            <Link href={dayHref(status.date)} scroll={false} className="no-underline hover:text-violet-200">
              {title(status)}
            </Link>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
      <ThemeLine theme={game.themes.get(status.date)} />
      <VotingNote voting={voting} meId={me.id} />
      {status.round > 1 ? (
        <p className="text-sm text-muted-foreground">
          {status.raters.every((r) => status.submitters.some((s) => s.id === r.id))
            ? "Everyone tied, so everyone sends another song and rates the rest."
            : `${names(status.submitters.map((p) => p.name))} tied. They each send another song, and ${names(
                status.raters.map((p) => p.name),
              )} ${status.raters.length === 1 ? "rates" : "rate"} them.`}
        </p>
      ) : null}
      <WaitingOn status={status} />
      {others.length === 0 ? <p className="text-sm text-muted-foreground">No songs to rate yet.</p> : null}
      <Stagger className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {others.map((s, i) => {
          const song = game.songs.get(s.songId);
          if (!song) return null;
          return (
            <StaggerItem key={s.id}>
              <SongCard song={song} service={me.service} label={`Song ${i + 1}`}>
                {rates ? <RatingForm submissionId={s.id} current={myScore(s.id)} /> : null}
                <SongEmotes game={game} me={me} submission={s} />
              </SongCard>
            </StaggerItem>
          );
        })}
        {mine && game.songs.get(mine.songId) ? (
          <StaggerItem>
            <SongCard song={game.songs.get(mine.songId)!} service={me.service} label="Your song">
              <SongEmotes game={game} me={me} submission={mine} />
            </SongCard>
          </StaggerItem>
        ) : null}
      </Stagger>
      </CardContent>
    </Card>
  );
}

/** A revealed round: every score, who gave what to whom, and how it ended. */
export function RoundResults({
  game,
  me,
  status,
  outcome,
}: {
  game: Game;
  me: Me;
  status: RoundStatus;
  outcome: DayOutcome;
}) {
  const results = status.results ?? [];
  const nameOf = (id: string) => game.players.find((p) => p.id === id)?.name ?? "?";
  const average = status.scoring === "average";
  const score = (raterId: string, submissionId: string) =>
    game.ratings.find((r) => r.raterId === raterId && r.submissionId === submissionId)?.score;
  const tie = status.leaders.length > 1;
  const isWinningRound = outcome.winner !== null && outcome.current === status;
  const famous = new Set(
    hallOfFame([outcome], game.ratings)
      .filter((e) => e.round === status.round)
      .map((e) => e.submission.id),
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <Trophy className="size-5 text-gold" aria-hidden />
          {title(status)} results
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
      <ThemeLine theme={game.themes.get(status.date)} />
      <VotingNote voting={outcome.voting} meId={me.id} />
      {tie ? (
        <ResultBanner kind="tie">
          Tie between {names(status.leaders.map((s) => nameOf(s.playerId)))}. On to a tiebreak!
        </ResultBanner>
      ) : isWinningRound ? (
        <>
          <ResultBanner kind="win">
            {nameOf(status.leaders[0].playerId)} wins {formatDate(status.date)}
            {status.round > 1 ? " in the tiebreak" : ""}!
          </ResultBanner>
          <WinConfetti id={`${status.date}:${status.leaders[0].id}`} />
        </>
      ) : null}

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Rank</TableHead>
            <TableHead>Song</TableHead>
            <TableHead>Sent by</TableHead>
            {status.raters.map((p) => (
              <TableHead key={p.id}>{p.name}</TableHead>
            ))}
            <TableHead>{average ? "Average" : "Total"}</TableHead>
          </TableRow>
        </TableHeader>
        <RevealRows>
          {results.map((r) => {
            const song = game.songs.get(r.submission.songId);
            return (
              <RevealRow key={r.submission.id} winner={r.rank === 1}>
                <td className="px-3 py-2.5">
                  {r.rank === 1 ? (
                    <span className="inline-flex items-center gap-1 font-semibold text-gold">
                      <Trophy className="size-3.5" />1
                    </span>
                  ) : (
                    <span className="text-muted-foreground">{r.rank}</span>
                  )}
                </td>
                <td className="px-3 py-2.5 whitespace-nowrap">
                  {song?.title}
                  <span className="text-muted-foreground"> {song?.artist}</span>
                </td>
                <td className="px-3 py-2.5 whitespace-nowrap">{nameOf(r.submission.playerId)}</td>
                {status.raters.map((p) => (
                  <td key={p.id} className="px-3 py-2.5 font-mono tabular-nums">
                    {p.id === r.submission.playerId ? (
                      <span className="text-muted-foreground">—</span>
                    ) : (
                      score(p.id, r.submission.id)?.toFixed(1) ?? <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                ))}
                <td className="px-3 py-2.5 font-mono font-bold tabular-nums text-violet-200">{formatScore(r.total)}</td>
              </RevealRow>
            );
          })}
        </RevealRows>
      </Table>
      <CardDescription>
        Columns show the rating each {outcome.voting.kind === "judges" ? "guest judge" : "player"} gave
        {average ? ", and songs are ranked by the judges' average" : ""}.
      </CardDescription>

      <Stagger className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {results.map((r) => {
          const song = game.songs.get(r.submission.songId);
          return song ? (
            <StaggerItem key={r.submission.id}>
              <SongCard
                song={song}
                service={me.service}
                highlight={r.rank === 1 && isWinningRound}
                label={`#${r.rank} · ${nameOf(r.submission.playerId)}`}
              >
                {famous.has(r.submission.id) ? (
                  <Link href="/hall-of-fame" className="mt-2 w-fit no-underline">
                    <Badge variant="gold">
                      <Award />
                      Hall of Fame
                    </Badge>
                  </Link>
                ) : null}
                <SongEmotes game={game} me={me} submission={r.submission} />
              </SongCard>
            </StaggerItem>
          ) : null;
        })}
      </Stagger>
      </CardContent>
    </Card>
  );
}

/** Every round of a day: the round still in play first, then results newest first. */
export function DayView({ game, me, date }: { game: Game; me: Me; date: string }) {
  const outcome = outcomeOn(game, date);
  return (
    <>
      {[...outcome.rounds].reverse().map((status) =>
        status.revealed ? (
          <RoundResults key={status.round} game={game} me={me} status={status} outcome={outcome} />
        ) : (
          <OpenRound key={status.round} game={game} me={me} status={status} voting={outcome.voting} />
        ),
      )}
    </>
  );
}
