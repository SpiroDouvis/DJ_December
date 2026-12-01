"use client";

import { useActionState, useState } from "react";
import { Loader2, Save } from "lucide-react";
import { setDaySpecial, type FormState } from "@/app/actions";
import { FormMessage } from "./FormMessage";
import { Button } from "./ui/button";
import { NativeSelect } from "./ui/native-select";

type Person = { id: string; name: string };
export type SpecialMode = "normal" | "solo" | "judges";

/**
 * The admin's controls for who rates a day: everyone (normal), one player on
 * their own (solo day), or guest judges.
 */
export function DaySpecialPicker({
  date,
  mode: currentMode,
  soloPlayerId,
  judgeIds,
  players,
  judges,
  hasQueuedSong,
}: {
  date: string;
  mode: SpecialMode;
  soloPlayerId: string | null;
  judgeIds: string[];
  /** Players taking part that day. */
  players: Person[];
  judges: Person[];
  /** Players with a song queued for this day, by id, so the admin knows picking them drops it. */
  hasQueuedSong: string[];
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(setDaySpecial, undefined);
  const [mode, setMode] = useState<SpecialMode>(currentMode);
  const [solo, setSolo] = useState(soloPlayerId ?? players[0]?.id ?? "");
  const options: { value: SpecialMode; label: string }[] = [
    { value: "normal", label: "Normal" },
    { value: "solo", label: "Solo day" },
    { value: "judges", label: "Guest judges" },
  ];

  return (
    <form action={action} className="flex flex-col gap-3 rounded-lg border border-primary/30 bg-primary/5 p-3">
      <input type="hidden" name="date" value={date} />
      <span className="text-xs font-semibold tracking-wider text-violet-300 uppercase">Admin · who rates this day</span>
      <div role="radiogroup" className="flex flex-wrap gap-1 rounded-full border bg-background/40 p-1 self-start">
        {options.map((o) => (
          <label
            key={o.value}
            className={
              mode === o.value
                ? "cursor-pointer rounded-full bg-primary px-3 py-1 text-sm font-medium text-primary-foreground"
                : "cursor-pointer rounded-full px-3 py-1 text-sm font-medium text-muted-foreground hover:text-foreground"
            }
          >
            <input
              type="radio"
              name="mode"
              value={o.value}
              checked={mode === o.value}
              onChange={() => setMode(o.value)}
              className="sr-only"
            />
            {o.label}
          </label>
        ))}
      </div>

      {mode === "solo" ? (
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`solo-${date}`} className="text-sm text-muted-foreground">
            The player who rates. They don&apos;t send a song; everyone else sends one for them.
          </label>
          <NativeSelect
            id={`solo-${date}`}
            name="soloPlayer"
            value={solo}
            onChange={(e) => setSolo(e.target.value)}
            wrapperClassName="max-w-xs"
          >
            {players.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </NativeSelect>
          {hasQueuedSong.includes(solo) && solo !== soloPlayerId ? (
            <p className="text-xs text-muted-foreground">Their song queued for this day will be removed.</p>
          ) : null}
        </div>
      ) : null}

      {mode === "judges" ? (
        judges.length === 0 ? (
          <p className="text-sm text-muted-foreground">No guest judges yet. Add them on the Admin page.</p>
        ) : (
          <fieldset className="flex flex-col gap-1.5">
            <legend className="mb-1 text-sm text-muted-foreground">
              Pick one or more judges. Players send songs as usual, but only the judges rate, and with several judges
              their average decides.
            </legend>
            {judges.map((j) => (
              <label key={j.id} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  name="judge"
                  value={j.id}
                  defaultChecked={judgeIds.includes(j.id)}
                  className="size-4 accent-[var(--primary)]"
                />
                {j.name}
              </label>
            ))}
          </fieldset>
        )
      ) : null}

      <Button type="submit" disabled={pending} className="self-start">
        {pending ? <Loader2 className="animate-spin" /> : <Save />}
        Save
      </Button>
      <FormMessage state={state} />
    </form>
  );
}
