// A number box for a form that keeps numbers, not text: it shows what was typed, hands a value up only while the text is
// that number, and otherwise shows the box's error and says so (onBad), so the form does not save an older number.
// Excludes how text is read (number-text.ts).
import { useEffect, useState, type ComponentProps } from "react";
import { Input } from "@/apps/shared/components/ui/input";
import { plainDigits } from "./number-text";

type Props = Omit<ComponentProps<typeof Input>, "value" | "onChange" | "type"> & {
  /** The stored number as the box shows it. */
  value: string;
  /** null: an empty box; undefined: text this box does not take. */
  read: (text: string) => number | null | undefined;
  onValue: (value: number | null) => void;
  error: string;
  onBad: (bad: boolean) => void;
};

export function NumberInput({ value, read, onValue, error, onBad, onBlur, ...props }: Props) {
  const [typed, setTyped] = useState<string | null>(null);
  const bad = typed !== null && read(typed) === undefined;
  useEffect(() => {
    onBad(bad);
    return () => onBad(false);
  }, [bad]);
  return <>
    <Input inputMode="decimal" {...props} value={typed ?? value} aria-invalid={bad}
      onChange={(event) => {
        const next = plainDigits(event.target.value);
        setTyped(next);
        const number = read(next);
        if (number !== undefined) onValue(number);
      }}
      // Leaving a good box shows the stored number again, written the usual way.
      onBlur={(event) => { if (!bad) setTyped(null); onBlur?.(event); }} />
    {bad && <span role="alert" className="text-destructive">{error}</span>}
  </>;
}
