"use client";

import { useState, useTransition } from "react";
import { Loader2, Lock } from "lucide-react";
import { lockInRatings, type FormState } from "@/app/actions";
import { FormMessage } from "./FormMessage";
import { Button } from "./ui/button";

/**
 * Locks in a solo or guest judge rater's ratings for a round, after a second
 * tap to confirm, so nothing counts until they mean it.
 */
export function LockInButton({ date, round, count }: { date: string; round: number; count: number }) {
  const [confirming, setConfirming] = useState(false);
  const [state, setState] = useState<FormState>(undefined);
  const [pending, start] = useTransition();
  const lock = () =>
    start(async () => {
      setState(await lockInRatings(date, round));
      setConfirming(false);
    });

  return (
    <div className="flex flex-col gap-2">
      {confirming ? (
        <div className="flex flex-col gap-2 rounded-lg border border-gold/50 bg-gold/10 p-3 text-sm">
          <p>
            <strong>Lock in your {count === 1 ? "rating" : `${count} ratings`}?</strong> Once you do, they count and
            you can&apos;t change them.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={lock} disabled={pending} className="bg-gold text-[#3b2300] hover:bg-gold/90">
              {pending ? <Loader2 className="animate-spin" /> : <Lock />}
              Yes, lock them in
            </Button>
            <Button variant="ghost" onClick={() => setConfirming(false)} disabled={pending}>
              Not yet
            </Button>
          </div>
        </div>
      ) : (
        <Button onClick={() => setConfirming(true)} className="self-start">
          <Lock />
          Lock in my ratings
        </Button>
      )}
      <FormMessage state={state} />
    </div>
  );
}
