import Link from "next/link";
import { outcomeOf, penaltyDateIn, type Game, type Me } from "@/lib/data";
import {
  formatScore,
  lockKey,
  shuffledForDisplay,
  spinChance,
  SPIN_WIN_PERCENT,
  type DayOutcome,
  type DayVoting,
  type RoundStatus,
} from "@/lib/game";
import { dayHref } from "@/lib/calendar";
import { hallOfFame } from "@/lib/hallOfFame";
import { formatDate } from "@/lib/time";
import { Award, Dices, Gavel, Headphones, Hourglass, Lock, ShieldCheck, Trophy } from "lucide-react";
import { ResultBanner, RevealRow, RevealRows, Stagger, StaggerItem, ThemeReveal } from "./motion";
import { LockInButton } from "./LockInButton";
import { RatingForm } from "./RatingForm";
import { SongCard } from "./SongCard";
import { SongEmotes } from "./SongEmotes";
import { SpinWheel } from "./SpinWheel";
import { WinConfetti } from "./WinConfetti";
import { Badge } from "./ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./ui/table";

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
  const unlocked = new Set(status.notLockedIn.map((p) => p.id));
  const raters = status.ratingsLeft
    .filter((x) => !unlocked.has(x.player.id))
    .map((x) => `${x.player.name} (${x.count} ${x.count === 1 ? "rating" : "ratings"})`);
  const locking = status.notLockedIn.map((p) => p.name);
  return (
    <div className="flex gap-3 rounded-lg border border-warning/30 bg-warning/5 px-4 py-3 text-sm">
      <Hourglass className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
      <div className="grid gap-0.5">
        <strong className="text-warning">Waiting on</strong>
        {songs.length ? <p>No song yet: {names(songs)}</p> : null}
        {raters.length ? <p>Still rating: {names(raters)}</p> : null}
        {locking.length ? <p>Rated everything, not locked in yet: {names(locking)}</p> : null}
      </div>
    </div>
  );
}

/**
 * Where a solo or guest judge rater stands with locking in a round: their
 * ratings are drafts until they lock in, and only count after.
 */
function LockInPanel({ game, me, status }: { game: Game; me: Me; status: RoundStatus }) {
  const toRate = status.submissions.filter((s) => s.playerId !== me.id);
  const drafted = toRate.filter((s) => game.ratings.some((r) => r.submissionId === s.id && r.raterId === me.id));
  if (game.locks?.has(lockKey(status.date, status.round, me.id))) {
    return (
      <p className="flex items-center gap-2 rounded-lg border border-success/40 bg-success/10 px-3 py-2 text-sm">
        <Lock className="size-4 text-success" aria-hidden />
        <span>
          <strong>Locked in.</strong> Your ratings count now.
        </span>
      </p>
    );
  }
  const allIn = status.missingSongs.length === 0;
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-gold/40 bg-gold/5 px-3 py-3 text-sm">
      <p className="flex gap-2">
        <Lock className="mt-0.5 size-4 shrink-0 text-gold" aria-hidden />
        <span>
          Your ratings are drafts until you lock them in, so take your time and change them as much as you like. Nothing
          counts until you lock in.
          {!allIn
            ? " You can lock in once every song is here."
            : drafted.length < toRate.length
              ? ` Rate ${toRate.length - drafted.length} more ${toRate.length - drafted.length === 1 ? "song" : "songs"}, then lock in.`
              : ""}
        </span>
      </p>
      {allIn && toRate.length > 0 && drafted.length === toRate.length ? (
        <LockInButton date={status.date} round={status.round} count={toRate.length} />
      ) : null}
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
  const lockIn = rates && voting.kind !== "normal" && game.locks !== null;
  const locked = lockIn && (game.locks?.has(lockKey(status.date, status.round, me.id)) ?? false);
  const mine = status.submissions.find((s) => s.playerId === me.id);
  const others = shuffledForDisplay(status.submissions.filter((s) => s.playerId !== me.id));
  const myScore = (submissionId: string) =>
    game.ratings.find((r) => r.submissionId === submissionId && r.raterId === me.id)?.score;

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <Link href={dayHref(status.date)} scroll={false} className="no-underline hover:text-violet-200">
            {title(status)}
          </Link>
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
      {lockIn ? <LockInPanel game={game} me={me} status={status} /> : null}
      {others.length === 0 ? <p className="text-sm text-muted-foreground">No songs to rate yet.</p> : null}
      <Stagger className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {others.map((s, i) => {
          const song = game.songs.get(s.songId);
          if (!song) return null;
          return (
            <StaggerItem key={s.id}>
              <SongCard song={song} service={me.service} label={`Song ${i + 1}`}>
                {rates ? <RatingForm submissionId={s.id} current={myScore(s.id)} locked={locked} /> : null}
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
  // The main round shows the admin's ranking when they set one.
  const override = status.round === 1 ? outcome.override : null;
  const results = override
    ? [...(status.results ?? [])]
        .map((r) => ({ ...r, rank: override.get(r.submission.id) ?? r.rank }))
        .sort((a, b) => a.rank - b.rank)
    : (status.results ?? []);
  const nameOf = (id: string) => game.players.find((p) => p.id === id)?.name ?? "?";
  const average = status.scoring === "average";
  const score = (raterId: string, submissionId: string) =>
    game.ratings.find((r) => r.raterId === raterId && r.submissionId === submissionId)?.score;
  const tie = status.leaders.length > 1;
  const isWinningRound = outcome.roundWinner !== null && outcome.current === status;
  const stolen =
    !outcome.override && outcome.winner && outcome.roundWinner && outcome.winner.playerId !== outcome.roundWinner.playerId;
  const decidedByAdmin = outcome.override !== null && outcome.current === status;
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
      {decidedByAdmin ? (
        <>
          <ResultBanner kind="win">
            {nameOf(outcome.winner!.playerId)} wins {formatDate(status.date)}!
          </ResultBanner>
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <ShieldCheck className="size-4 text-violet-300" aria-hidden />
            An admin set this day&apos;s final ranking by hand.
          </p>
          <WinConfetti id={`${status.date}:override:${outcome.winner!.id}`} />
        </>
      ) : tie ? (
        <ResultBanner kind="tie">
          Tie between {names(status.leaders.map((s) => nameOf(s.playerId)))}. On to a tiebreak!
        </ResultBanner>
      ) : isWinningRound && stolen ? (
        <ResultBanner kind="tie">
          {nameOf(status.leaders[0].playerId)} topped the ratings
          {status.round > 1 ? " after a tiebreak" : ""}, but {nameOf(outcome.winner!.playerId)} stole the day on the
          wheel.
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
                <td className="px-3 py-2.5 font-mono font-bold whitespace-nowrap tabular-nums text-violet-200">
                  {formatScore(r.total)}
                  {r.adjustment ? (
                    <span
                      className="ml-1.5 text-xs font-medium text-red-300"
                      title="Lost a spin on the wheel the day before"
                    >
                      ({r.adjustment} spin)
                    </span>
                  ) : null}
                </td>
              </RevealRow>
            );
          })}
        </RevealRows>
      </Table>
      <CardDescription>
        Columns show the rating each {outcome.voting.kind === "judges" ? "guest judge" : "player"} gave
        {average ? ", and songs are ranked by the judges' average" : ""}.
        {results.some((r) => r.adjustment) ? " A lost spin on the wheel takes 1 off the next song's score." : ""}
        {override ? " Ranks were set by an admin." : ""}
      </CardDescription>

      <Stagger className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {results.map((r) => {
          const song = game.songs.get(r.submission.songId);
          return song ? (
            <StaggerItem key={r.submission.id}>
              <SongCard
                song={song}
                service={me.service}
                highlight={r.rank === 1 && (isWinningRound || decidedByAdmin)}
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

/**
 * The gambling wheel for a decided day: everyone's final score after spins, and
 * the wheel itself for a player who can spin or already has.
 */
export function GambleCard({ game, me, outcome }: { game: Game; me: Me; outcome: DayOutcome }) {
  if (!outcome.roundWinner || !outcome.winner) return null;
  if (outcome.override) {
    return outcome.spins.length ? (
      <p className="text-sm text-muted-foreground">
        An admin set {formatDate(outcome.date)}&apos;s ranking by hand, so the wheel is closed for it. Spins already
        taken still count toward the next day.
      </p>
    ) : null;
  }
  const nameOf = (id: string) => game.players.find((p) => p.id === id)?.name ?? "?";
  const chance = spinChance(me.id, outcome, penaltyDateIn(game, outcome.date));
  const spinOf = (playerId: string) => outcome.spins.find((s) => s.playerId === playerId);
  const stolen = outcome.winner.playerId !== outcome.roundWinner.playerId;
  const anySpins = outcome.spins.length > 0;

  return (
    <Card className={chance.kind === "can-spin" ? "border-gold/50 glow" : undefined}>
      <CardHeader>
        <CardTitle>
          <Dices className="size-5 text-gold" aria-hidden />
          {formatDate(outcome.date)} gamble
        </CardTitle>
        <CardDescription>
          Everyone who sent a song can spin once. {SPIN_WIN_PERCENT}% of spins add 1 to that day&apos;s score, and
          beating whoever holds the day takes it. The rest cost 1 point on your next song.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {stolen ? (
          <>
            <ResultBanner kind="win">
              {nameOf(outcome.winner.playerId)} stole {formatDate(outcome.date)} from{" "}
              {nameOf(outcome.roundWinner.playerId)} with a lucky spin!
            </ResultBanner>
            <WinConfetti id={`${outcome.date}:stolen:${outcome.winner.playerId}`} />
          </>
        ) : null}

        {chance.kind === "can-spin" || chance.kind === "spun" ? (
          <SpinWheel
            key={outcome.date}
            date={outcome.date}
            penaltyDate={chance.kind === "can-spin" ? chance.penaltyDate : null}
            spun={chance.kind === "spun" ? { won: chance.spin.won, penaltyDate: chance.spin.penaltyDate } : null}
          />
        ) : chance.kind === "no-stakes" ? (
          <p className="text-sm text-muted-foreground">
            The wheel is closed for you here: every later day&apos;s results are already out, so there&apos;s no next
            song to bet.
          </p>
        ) : null}

        {anySpins || stolen ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Player</TableHead>
                <TableHead>Ratings</TableHead>
                <TableHead>Spin</TableHead>
                <TableHead>Final</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {outcome.standings.map((s) => {
                const spin = spinOf(s.submission.playerId);
                const holds = s.submission.playerId === outcome.winner!.playerId;
                return (
                  <TableRow key={s.submission.id} data-state={holds ? "winner" : undefined} className="data-[state=winner]:bg-primary/15">
                    <TableCell className="whitespace-nowrap">
                      {holds ? <Trophy className="mr-1 inline size-3.5 text-gold" aria-label="Day winner" /> : null}
                      {nameOf(s.submission.playerId)}
                    </TableCell>
                    <TableCell className="font-mono tabular-nums">{formatScore(s.base)}</TableCell>
                    <TableCell>
                      {!spin ? (
                        <span className="text-muted-foreground">Not yet</span>
                      ) : spin.won ? (
                        <Badge variant="gold">+1</Badge>
                      ) : (
                        <Badge variant="destructive">−1 on {spin.penaltyDate ? formatDate(spin.penaltyDate) : "next day"}</Badge>
                      )}
                    </TableCell>
                    <TableCell className="font-mono font-bold tabular-nums text-violet-200">{formatScore(s.score)}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        ) : (
          <p className="text-sm text-muted-foreground">Nobody has spun yet.</p>
        )}
      </CardContent>
    </Card>
  );
}

/** Every round of a day: the round still in play first, then results newest first, with the gamble after the deciding round. */
export function DayView({ game, me, date }: { game: Game; me: Me; date: string }) {
  const outcome = outcomeOf(game, date);
  const rounds = [...outcome.rounds].reverse();
  return (
    <>
      {rounds.map((status, i) =>
        status.revealed ? (
          <div key={status.round} className="contents">
            <RoundResults game={game} me={me} status={status} outcome={outcome} />
            {i === 0 ? <GambleCard game={game} me={me} outcome={outcome} /> : null}
          </div>
        ) : (
          <OpenRound key={status.round} game={game} me={me} status={status} voting={outcome.voting} />
        ),
      )}
    </>
  );
}
