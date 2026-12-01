"use client";

import { useOptimistic, useState, useTransition } from "react";
import { AnimatePresence, motion } from "motion/react";
import { SmilePlus } from "lucide-react";
import { toggleReaction } from "@/app/reaction-actions";
import { EMOTES, summarizeReactions, toggledReactions, type Reaction } from "@/lib/reactions";
import { cn } from "@/lib/utils";

const who = (label: string, names: string[]) => `${label}: ${names.join(", ")}`;

/**
 * Emote reactions under a song. Tapping a chip adds or takes back your own; the
 * smiley opens the full set. On your own song you only see what others sent.
 */
export function EmoteBar({
  submissionId,
  reactions,
  meId,
  names,
  canReact,
}: {
  submissionId: string;
  /** This song's reactions. */
  reactions: Reaction[];
  meId: string;
  /** Player names by id, for the "who reacted" tooltips. */
  names: Record<string, string>;
  canReact: boolean;
}) {
  const [optimistic, tap] = useOptimistic(reactions, (current, emote: string) =>
    toggledReactions(current, { submissionId, playerId: meId, emote }),
  );
  const [, startTransition] = useTransition();
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const summary = summarizeReactions(optimistic, submissionId, meId, (id) => names[id] ?? "?");
  if (!canReact && summary.length === 0) return null;

  const react = (emote: string) => {
    setPicking(false);
    setError(null);
    startTransition(async () => {
      tap(emote);
      try {
        const result = await toggleReaction(submissionId, emote);
        if (result?.error) setError(result.error);
      } catch {
        setError("Couldn't save that reaction. Try again.");
      }
    });
  };

  return (
    <div className="mt-3 flex flex-col gap-2 border-t pt-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <AnimatePresence initial={false} mode="popLayout">
          {summary.map((s) => {
            const chip = (
              <>
                <span className="text-base leading-none">{s.emote}</span>
                <span className="font-mono tabular-nums">{s.count}</span>
              </>
            );
            const className = cn(
              "inline-flex h-7 items-center gap-1 rounded-full border px-2 text-xs font-medium",
              s.mine ? "border-primary/60 bg-primary/25 text-violet-100" : "bg-background/40 text-muted-foreground",
            );
            return (
              <motion.span
                key={s.emote}
                layout
                initial={{ scale: 0.4, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.4, opacity: 0 }}
                transition={{ type: "spring", stiffness: 500, damping: 26 }}
              >
                {canReact ? (
                  <motion.button
                    type="button"
                    whileTap={{ scale: 1.3 }}
                    onClick={() => react(s.emote)}
                    aria-pressed={s.mine}
                    title={who(s.label, s.names)}
                    aria-label={`${who(s.label, s.names)}. ${s.mine ? "Tap to take yours back" : "Tap to add yours"}`}
                    className={cn(className, "cursor-pointer transition-colors hover:border-primary/50 hover:text-foreground")}
                  >
                    {chip}
                  </motion.button>
                ) : (
                  <span className={className} title={who(s.label, s.names)} aria-label={who(s.label, s.names)}>
                    {chip}
                  </span>
                )}
              </motion.span>
            );
          })}
        </AnimatePresence>
        {canReact ? (
          <button
            type="button"
            onClick={() => setPicking((p) => !p)}
            aria-expanded={picking}
            aria-label="React with an emote"
            title="React"
            className={cn(
              "inline-flex size-7 cursor-pointer items-center justify-center rounded-full border border-dashed text-muted-foreground transition-colors hover:border-primary/60 hover:text-foreground",
              picking && "border-primary/60 bg-primary/15 text-foreground",
            )}
          >
            <SmilePlus className="size-4" />
          </button>
        ) : null}
      </div>
      <AnimatePresence initial={false}>
        {picking ? (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="overflow-hidden"
          >
            <div className="flex flex-wrap gap-1 rounded-xl border bg-background/60 p-1.5">
              {EMOTES.map((e, i) => {
                const mine = summary.some((s) => s.emote === e.emote && s.mine);
                return (
                  <motion.button
                    key={e.emote}
                    type="button"
                    initial={{ y: 6, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    transition={{ delay: i * 0.015 }}
                    whileHover={{ scale: 1.25, y: -2 }}
                    whileTap={{ scale: 0.9 }}
                    onClick={() => react(e.emote)}
                    title={e.label}
                    aria-label={`${e.label}${mine ? " (yours, tap to take back)" : ""}`}
                    className={cn(
                      "grid size-9 cursor-pointer place-items-center rounded-lg text-xl",
                      mine ? "bg-primary/25" : "hover:bg-accent/60",
                    )}
                  >
                    {e.emote}
                  </motion.button>
                );
              })}
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
      {error ? <p className="text-xs text-red-300">{error}</p> : null}
    </div>
  );
}
