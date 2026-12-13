"use client";

import { useActionState } from "react";
import { Loader2, RotateCcw, Save } from "lucide-react";
import { setDayRanking, type FormState } from "@/app/actions";
import { FormMessage } from "./FormMessage";
import { Button } from "./ui/button";
import { NativeSelect } from "./ui/native-select";

export type RankableSong = {
  submissionId: string;
  title: string;
  artist: string;
  sender: string;
  /** The rank it has now: the admin's, or the one the ratings give. */
  rank: number;
};

const ordinal = (n: number) => `${n}${n === 1 ? "st" : n === 2 ? "nd" : n === 3 ? "rd" : "th"}`;

/**
 * The admin's control for ranking a day's songs by hand. Rank 1 is the day's
 * winner. Ties are fine below 1st.
 */
export function RankingOverrideForm({
  date,
  songs,
  overridden,
}: {
  date: string;
  songs: RankableSong[];
  overridden: boolean;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(setDayRanking, undefined);
  return (
    <details className="rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 open:pb-3" open={overridden || undefined}>
      <summary className="cursor-pointer text-xs font-semibold tracking-wider text-violet-300 uppercase">
        Admin · change the ranking{overridden ? " (set by hand)" : ""}
      </summary>
      <form action={action} className="mt-3 flex flex-col gap-3">
        <input type="hidden" name="date" value={date} />
        <p className="text-sm text-muted-foreground">
          Pick each song&apos;s place. 1st is the day&apos;s winner, and wins, Stats and the Hall of Fame follow
          this. The ratings stay as they were, and the wheel closes for this day.
        </p>
        <ul className="grid gap-2">
          {songs.map((s) => (
            <li key={s.submissionId} className="flex items-center gap-3 rounded-lg border bg-background/30 px-3 py-2">
              <NativeSelect
                name={`rank:${s.submissionId}`}
                defaultValue={String(s.rank)}
                aria-label={`Place for ${s.title}`}
                wrapperClassName="w-24 flex-none"
              >
                {songs.map((_, i) => (
                  <option key={i} value={i + 1}>
                    {ordinal(i + 1)}
                  </option>
                ))}
              </NativeSelect>
              <span className="min-w-0 text-sm">
                <strong className="block truncate">{s.title}</strong>
                <span className="block truncate text-muted-foreground">
                  {s.artist} · {s.sender}
                </span>
              </span>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={pending}>
            {pending ? <Loader2 className="animate-spin" /> : <Save />}
            Save ranking
          </Button>
          {overridden ? (
            <Button type="submit" name="clear" value="1" variant="secondary" disabled={pending}>
              <RotateCcw />
              Back to the ratings
            </Button>
          ) : null}
        </div>
        <FormMessage state={state} />
      </form>
    </details>
  );
}
