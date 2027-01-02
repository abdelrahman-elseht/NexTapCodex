// The copy buttons of the open order: a small grey one at the end of a line, and a customer's detail whose whole row copies.
// After a press the button says "Copied" for two seconds, to screen readers too, or that the phone refused. What each writes
// is copy-text.ts and order-money.ts.
import { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { cn } from "@/apps/shared/utils";

const SAID_MS = 2000, FAILED_MS = 4000;
type Said = "copied" | "failed" | null;
const words = (said: Said, ar: boolean) => said === "copied" ? (ar ? "تم النسخ" : "Copied") : said === "failed" ? (ar ? "لم يُنسخ. حاول مرة أخرى." : "Not copied. Try again.") : "";

export function useCopy() {
  const [said, setSaid] = useState<Said>(null);
  const timer = useRef(0), gone = useRef(false);
  useEffect(() => { gone.current = false; return () => { gone.current = true; window.clearTimeout(timer.current); }; }, []);
  const copy = async (text: string) => {
    let result: Said = "copied";
    // no clipboard at all on an old phone: the same answer as a refusal
    try { await navigator.clipboard.writeText(text); } catch { result = "failed"; }
    if (gone.current) return;
    setSaid(result);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setSaid(null), result === "copied" ? SAID_MS : FAILED_MS);
  };
  return { said, copy };
}

const Announced = ({ said, ar }: { said: Said; ar: boolean }) => <span className="sr-only" aria-live="polite">{words(said, ar)}</span>;
const tone = (said: Said) => said === "failed" ? "text-destructive" : "text-success-foreground";

type Line = { ar: boolean; /** What it copies, for screen readers: "the discount". */ name: string; text: string; testid: string };

/** `copying`: the state, when the line beside the button shows it too. */
export function CopyButton({ ar, name, text, testid, copying }: Line & { copying?: ReturnType<typeof useCopy> }) {
  const own = useCopy(), { said, copy } = copying ?? own;
  return <span className="shrink-0">
    <Button type="button" variant={said ? "ghost" : "secondary"} size={said ? "touch" : "touch-icon"} data-testid={testid} aria-label={ar ? `نسخ ${name}` : `Copy ${name}`}
      className={said ? cn("max-w-32 px-0 text-start font-semibold whitespace-normal", tone(said)) : "text-muted-foreground"} onClick={() => void copy(text)}>
      {said === "copied" ? <Check aria-hidden="true" /> : !said && <Copy aria-hidden="true" className="size-5" />}{words(said, ar)}
    </Button>
    <Announced said={said} ar={ar} />
  </span>;
}

/** One of the customer's details: its label over its value, the whole row a button. Nothing moves when it says "Copied". */
export function CopyField({ ar, name, text, testid }: Line) {
  const { said, copy } = useCopy();
  return <div className="max-w-full min-w-0 flex-auto">
    <button type="button" data-testid={testid} onClick={() => void copy(text)}
      className="flex min-h-11 w-full min-w-0 items-center gap-2 rounded-lg px-3 py-1 text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
      <span className="min-w-0 flex-1">
        <span className="relative block text-xs leading-4">
          <span className="sr-only">{ar ? "نسخ " : "Copy "}</span><span className={said ? "opacity-0" : "text-muted-foreground"}>{name}</span>
          {said && <span aria-hidden="true" className={cn("absolute start-0 top-0 font-semibold whitespace-nowrap", tone(said))}>{words(said, ar)}</span>}
        </span>
        <span className="block text-base leading-5 font-medium [overflow-wrap:anywhere]"><bdi>{text}</bdi></span>
      </span>
      {said === "copied" ? <Check aria-hidden="true" className="size-4 shrink-0 text-success" /> : <Copy aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />}
    </button>
    <Announced said={said} ar={ar} />
  </div>;
}
