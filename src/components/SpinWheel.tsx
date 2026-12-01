"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import confetti from "canvas-confetti";
import { AnimatePresence, motion } from "motion/react";
import { Dices, Skull, Sparkles } from "lucide-react";
import { spinLanded, spinWheel } from "@/app/actions";
import { formatDate } from "@/lib/time";
import { cn } from "@/lib/utils";
import { Button } from "./ui/button";

/** Ten slices, three of them winners, spread around the wheel. */
const SLICES = 10;
const WIN_SLICES = [0, 3, 6];
const SLICE_DEG = 360 / SLICES;

/** Top speed while waiting on the server, in degrees per second. */
const TOP_SPEED = 900;
const SPIN_UP_MS = 500;
/** The wheel turns at least this far after the result is known. */
const MIN_COAST_DEG = 3 * 360;

type Result = { won: boolean; penaltyDate: string | null; tookTheDay?: boolean };

/** Rotation that puts the middle of a slice under the pointer at the top, plus a little wobble. */
function restingAngle(slice: number, wobble = 0) {
  return (360 - (slice * SLICE_DEG + SLICE_DEG / 2) + wobble + 360) % 360;
}

function pickSlice(won: boolean) {
  const options = Array.from({ length: SLICES }, (_, i) => i).filter((i) => WIN_SLICES.includes(i) === won);
  return options[Math.floor(Math.random() * options.length)];
}

const confettiColors = ["#facc15", "#fde68a", "#a855f7", "#c084fc", "#d946ef"];

function celebrate() {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  confetti({ particleCount: 160, spread: 110, startVelocity: 48, origin: { y: 0.45 }, colors: confettiColors });
  setTimeout(
    () => confetti({ particleCount: 90, spread: 140, startVelocity: 30, origin: { y: 0.4 }, colors: confettiColors }),
    350,
  );
}

function Wheel({ angleRef }: { angleRef: React.RefObject<SVGGElement | null> }) {
  const r = 100;
  const point = (deg: number, radius = r) => {
    const rad = ((deg - 90) * Math.PI) / 180;
    // Rounded so the server's and the browser's maths give the same markup.
    const round = (n: number) => Math.round(n * 100) / 100;
    return [round(110 + radius * Math.cos(rad)), round(110 + radius * Math.sin(rad))];
  };
  return (
    <svg viewBox="0 0 220 220" className="size-full drop-shadow-[0_12px_30px_rgba(124,58,237,0.45)]" aria-hidden>
      <defs>
        <radialGradient id="wheel-hub" cx="50%" cy="40%" r="60%">
          <stop offset="0%" stopColor="#f5f3ff" />
          <stop offset="100%" stopColor="#a78bfa" />
        </radialGradient>
      </defs>
      <circle cx="110" cy="110" r="108" fill="#1e1035" stroke="var(--gold)" strokeWidth="3" />
      <g ref={angleRef} style={{ transformOrigin: "110px 110px" }}>
        {Array.from({ length: SLICES }, (_, i) => {
          const win = WIN_SLICES.includes(i);
          const [x1, y1] = point(i * SLICE_DEG);
          const [x2, y2] = point((i + 1) * SLICE_DEG);
          const mid = i * SLICE_DEG + SLICE_DEG / 2;
          const [tx, ty] = point(mid, 68);
          return (
            <g key={i}>
              <path
                d={`M110,110 L${x1},${y1} A${r},${r} 0 0,1 ${x2},${y2} Z`}
                fill={win ? "var(--gold)" : i % 2 ? "#6d28d9" : "#4c1d95"}
                stroke="#1e1035"
                strokeWidth="1.5"
              />
              <text
                x={tx}
                y={ty}
                transform={`rotate(${mid} ${tx} ${ty})`}
                textAnchor="middle"
                dominantBaseline="central"
                className="font-mono text-[15px] font-bold"
                fill={win ? "#3b2300" : "#e9d5ff"}
              >
                {win ? "+1" : "−1"}
              </text>
            </g>
          );
        })}
        {Array.from({ length: SLICES }, (_, i) => {
          const [x, y] = point(i * SLICE_DEG, 104);
          return <circle key={i} cx={x} cy={y} r="2.5" fill="#fef3c7" />;
        })}
      </g>
      <circle cx="110" cy="110" r="20" fill="url(#wheel-hub)" stroke="#1e1035" strokeWidth="2" />
      {/* The pointer, at the top. */}
      <path d="M110,26 L99,4 L121,4 Z" fill="#fef3c7" stroke="#1e1035" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * The gambling wheel for one decided day. The server decides the result; the
 * wheel spins up while it asks, then coasts to a slice that matches.
 */
export function SpinWheel({
  date,
  penaltyDate,
  spun,
}: {
  date: string;
  /** Where a loss would land, while the player can still spin. */
  penaltyDate: string | null;
  /** The player's spin for this day, if they've taken it. */
  spun: Result | null;
}) {
  const wheel = useRef<SVGGElement>(null);
  const angle = useRef(spun ? restingAngle(pickSlice(spun.won)) : 0);
  const [phase, setPhase] = useState<"idle" | "spinning" | "landed">(spun ? "landed" : "idle");
  const [result, setResult] = useState<Result | null>(spun);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const draw = () => {
    if (wheel.current) wheel.current.style.transform = `rotate(${angle.current}deg)`;
  };
  useEffect(draw, []);

  // Someone else's change can refresh the page with this spin already saved.
  useEffect(() => {
    if (spun && phase === "idle") {
      angle.current = restingAngle(pickSlice(spun.won));
      draw();
      setResult(spun);
      setPhase("landed");
    }
  }, [spun, phase]);

  async function spin() {
    setPhase("spinning");
    setError(null);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let answer: Awaited<ReturnType<typeof spinWheel>> | null = null;
    const asking = spinWheel(date)
      .then((r) => (answer = r))
      .catch(() => (answer = { error: "The wheel jammed. Try again." }));

    const startedAt = performance.now();
    let last = startedAt;
    let target: number | null = null;
    let coast: { from: number; distance: number; start: number; duration: number } | null = null;

    await new Promise<void>((done) => {
      const frame = (now: number) => {
        const dt = (now - last) / 1000;
        last = now;
        if (coast) {
          // Ease out (cubic) from top speed to a stop on the chosen slice.
          const t = Math.min(1, (now - coast.start) / coast.duration);
          angle.current = coast.from + coast.distance * (1 - (1 - t) ** 3);
          draw();
          if (t < 1) requestAnimationFrame(frame);
          else done();
          return;
        }
        const speed = reduced ? 0 : TOP_SPEED * Math.min(1, (now - startedAt) / SPIN_UP_MS);
        angle.current += speed * dt;
        draw();
        const ready = answer !== null && (reduced || now - startedAt >= SPIN_UP_MS);
        if (ready) {
          if ("error" in answer!) return done();
          target = restingAngle(pickSlice(answer!.won), (Math.random() - 0.5) * SLICE_DEG * 0.6);
          if (reduced) {
            angle.current = target;
            draw();
            return done();
          }
          const from = angle.current;
          let distance = (((target - from) % 360) + 360) % 360;
          while (distance < MIN_COAST_DEG) distance += 360;
          // Starting the ease-out at top speed: a cubic's opening speed is 3 × distance / duration.
          coast = { from, distance, start: now, duration: ((3 * distance) / TOP_SPEED) * 1000 };
        }
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });
    await asking;

    const final = answer as Awaited<ReturnType<typeof spinWheel>> | null;
    if (!final || "error" in final) {
      setError(final?.error ?? "The wheel jammed. Try again.");
      setPhase("idle");
      return;
    }
    angle.current %= 360;
    draw();
    setResult(final);
    setPhase("landed");
    if (final.won) celebrate();
    startTransition(() => spinLanded());
  }

  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-center sm:gap-8">
      <motion.div
        className="relative size-56 shrink-0 sm:size-64"
        animate={
          phase === "landed" && result && !result.won
            ? { x: [0, -8, 8, -6, 6, -3, 0] }
            : phase === "landed" && result?.won
              ? { scale: [1, 1.06, 1] }
              : {}
        }
        transition={{ duration: 0.6 }}
      >
        <Wheel angleRef={wheel} />
      </motion.div>

      <div className="flex min-h-28 flex-col items-center gap-3 text-center sm:items-start sm:text-left">
        <AnimatePresence mode="wait">
          {phase === "landed" && result ? (
            <motion.div
              key="result"
              initial={{ opacity: 0, y: 10, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              className={cn(
                "flex items-start gap-3 rounded-xl border px-4 py-3",
                result.won ? "border-gold/50 bg-gold/10" : "border-destructive/50 bg-destructive/10",
              )}
            >
              {result.won ? (
                <Sparkles className="mt-0.5 size-5 shrink-0 text-gold" aria-hidden />
              ) : (
                <Skull className="mt-0.5 size-5 shrink-0 text-red-300" aria-hidden />
              )}
              <div className="grid gap-0.5">
                <strong className={result.won ? "text-gold" : "text-red-200"}>
                  {result.won ? "Winner! +1 for today" : "Ouch. You lost the spin"}
                </strong>
                <span className="text-sm text-muted-foreground">
                  {result.won
                    ? result.tookTheDay
                      ? "That's enough to take the day!"
                      : "Your score for this day goes up by 1."
                    : result.penaltyDate
                      ? `Your song for ${formatDate(result.penaltyDate)} loses 1 point.`
                      : "Your next song loses 1 point."}
                </span>
              </div>
            </motion.div>
          ) : (
            <motion.div key="cta" exit={{ opacity: 0 }} className="flex flex-col items-center gap-3 sm:items-start">
              <p className="max-w-xs text-sm text-muted-foreground">
                One spin. 3 in 10 land on <strong className="text-gold">+1</strong> for today, which can steal the
                win. The rest cost you a point
                {penaltyDate ? ` on ${formatDate(penaltyDate)}` : " tomorrow"}.
              </p>
              <Button size="lg" onClick={spin} disabled={phase === "spinning"}>
                <Dices className={phase === "spinning" ? "animate-spin" : undefined} />
                {phase === "spinning" ? "Spinning…" : "Spin the wheel"}
              </Button>
            </motion.div>
          )}
        </AnimatePresence>
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
      </div>
    </div>
  );
}
