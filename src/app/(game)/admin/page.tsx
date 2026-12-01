import Link from "next/link";
import { removePlayer, setAdmin } from "@/app/actions";
import { AddJudgeForm } from "@/components/AddJudgeForm";
import { AddPlayerForm } from "@/components/AddPlayerForm";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Gavel, Headphones, Library, Sparkles, Trash2, UserPlus, Users } from "lucide-react";
import { loadGame, requireAdmin } from "@/lib/data";
import { formatDate } from "@/lib/time";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const me = await requireAdmin();
  const game = await loadGame();
  const defaultJoinedOn = game.today < game.season.start ? game.season.start : game.today;
  const specialDays = [...game.specials.entries()].sort(([a], [b]) => a.localeCompare(b));
  const judgeDays = (id: string) => specialDays.filter(([, s]) => s.judgeIds.includes(id)).map(([d]) => d);
  const soloCount = specialDays.filter(([, s]) => s.soloPlayerId).length;

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="text-xl">
            <Users className="size-5 text-violet-300" aria-hidden />
            Players
          </CardTitle>
          <CardDescription>
            Season: {formatDate(game.season.start)}, {game.season.days} days. Each day opens at 5 AM MST.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Plays from</TableHead>
                <TableHead>Admin</TableHead>
                <TableHead></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {game.playerRows.map((p) => (
                <TableRow key={p.id}>
                  <TableCell className="font-medium">{p.display_name}</TableCell>
                  <TableCell className="text-muted-foreground">{p.email}</TableCell>
                  <TableCell>{formatDate(p.joined_on)}</TableCell>
                  <TableCell>
                    <form action={setAdmin}>
                      <input type="hidden" name="id" value={p.id} />
                      <input type="hidden" name="isAdmin" value={String(!p.is_admin)} />
                      <Button type="submit" size="sm" variant={p.is_admin ? "default" : "secondary"} disabled={p.id === me.id}>
                        {p.is_admin ? "Admin ✓" : "Make admin"}
                      </Button>
                    </form>
                  </TableCell>
                  <TableCell>
                    {p.id !== me.id ? (
                      <form action={removePlayer}>
                        <input type="hidden" name="id" value={p.id} />
                        <Button type="submit" size="sm" variant="destructive">
                          <Trash2 />
                          Remove
                        </Button>
                      </form>
                    ) : null}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <CardDescription>Removing a player deletes their songs and ratings too.</CardDescription>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-xl">
            <UserPlus className="size-5 text-violet-300" aria-hidden />
            Add a player
          </CardTitle>
        </CardHeader>
        <CardContent>
          <AddPlayerForm defaultJoinedOn={defaultJoinedOn} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-xl">
            <Gavel className="size-5 text-gold" aria-hidden />
            Guest judges
          </CardTitle>
          <CardDescription>
            Guest judges aren&apos;t players. They never send songs; on the days you bring them in, they rate every
            song instead of the players, and with several judges on one day their average decides. Bring them in on
            the{" "}
            <Link href="/calendar" className="text-violet-200 underline hover:text-white">
              Calendar
            </Link>
            : tap a day and pick Guest judges. Add their email as a test user in Google OAuth too, the same as a
            player.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          {game.judgeRows.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>Judges on</TableHead>
                  <TableHead></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {game.judgeRows.map((j) => (
                  <TableRow key={j.id}>
                    <TableCell className="font-medium">{j.display_name}</TableCell>
                    <TableCell className="text-muted-foreground">{j.email}</TableCell>
                    <TableCell className="whitespace-normal">
                      {judgeDays(j.id).length ? (
                        judgeDays(j.id).map(formatDate).join(", ")
                      ) : (
                        <span className="text-muted-foreground">No days yet</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <form action={removePlayer}>
                        <input type="hidden" name="id" value={j.id} />
                        <Button type="submit" size="sm" variant="destructive">
                          <Trash2 />
                          Remove
                        </Button>
                      </form>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <p className="text-sm text-muted-foreground">No guest judges yet.</p>
          )}
          <AddJudgeForm />
          <CardDescription>Removing a judge deletes their ratings, and their days go back to normal.</CardDescription>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-xl">
            <Headphones className="size-5 text-violet-300" aria-hidden />
            Solo days
          </CardTitle>
          <CardDescription>
            On a solo day one player rates everyone else&apos;s songs on their own and doesn&apos;t send one. Set them
            up on the{" "}
            <Link href="/calendar" className="text-violet-200 underline hover:text-white">
              Calendar
            </Link>
            : tap a day, pick Solo day and choose the player. {soloCount} {soloCount === 1 ? "day is" : "days are"}{" "}
            solo so far.
          </CardDescription>
        </CardHeader>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-xl">
            <Sparkles className="size-5 text-violet-300" aria-hidden />
            Daily themes
          </CardTitle>
          <CardDescription>
            Only days you give a theme are themed. Assign themes on the{" "}
            <Link href="/calendar" className="text-violet-200 underline hover:text-white">
              Calendar
            </Link>
            : drag ideas onto days, or tap a day and pick from its list. Everyone sees the calendar update live.{" "}
            {game.themes.size} {game.themes.size === 1 ? "day has" : "days have"} a theme so far.
          </CardDescription>
        </CardHeader>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-xl">
            <Library className="size-5 text-violet-300" aria-hidden />
            Theme pool
          </CardTitle>
          <CardDescription>
            The pool is made of players&apos; ideas: {game.themePool.length} so far. The calendar's Random pick prefers
            ideas not used yet. As admin you can remove any idea on the{" "}
            <Link href="/ideas" className="text-violet-200 underline hover:text-white">
              Ideas page
            </Link>
            .
          </CardDescription>
        </CardHeader>
      </Card>
    </>
  );
}
