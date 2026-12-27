// Owns the on-screen number pad for cashier and manager PINs: big keys, no phone keyboard (which hides fields on
// iPhone), and the PIN never shown. Used by cashier-app.tsx, and by the owner's "Give a new PIN" (loyalty-parts/staff-shared.tsx).
import { useRef, useState } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { arCount, enCount } from "@/apps/shared/plural";

/** note: a line under the title; ok: the words on the last key instead of "OK". */
type Props = { ar: boolean; title: string; note?: string; ok?: string; message: string; busy: boolean; onCancel: () => void; onSubmit: (pin: string) => void | Promise<void> };

export function PinPad({ ar, title, note, ok, message, busy, onCancel, onSubmit }: Props) {
  const [pin, setPin] = useState("");
  // The dots on screen are the PIN already sent. A key pressed while the server answers starts the next one, and is kept.
  const sent = useRef(false);
  const press = (digit: string) => {
    const fresh = sent.current;
    sent.current = false;
    setPin((value) => (fresh ? digit : value.length < 6 ? value + digit : value));
  };
  const erase = () => {
    const fresh = sent.current;
    sent.current = false;
    setPin((value) => (fresh ? "" : value.slice(0, -1)));
  };
  const submit = async () => {
    if (pin.length < 4 || busy || sent.current) return;
    sent.current = true;
    try { await onSubmit(pin); } finally {
      if (sent.current) { sent.current = false; setPin(""); }
    }
  };
  return (
    <section className="grid gap-3" aria-label={title}>
      <h1 className="text-lg font-semibold">{title}</h1>
      {note && <p className="text-sm text-muted-foreground">{note}</p>}
      <p className="h-8 text-center text-2xl tracking-[0.5em]" aria-label={ar ? arCount(pin.length, ["رقم واحد", "رقمان", "أرقام", "رقمًا"]) : enCount(pin.length, "digit")} dir="ltr">
        {"•".repeat(pin.length) || <span className="text-base tracking-normal text-muted-foreground">{ar ? "٤ إلى ٦ أرقام" : "4 to 6 digits"}</span>}
      </p>
      {message && <p role="alert" className="text-center text-sm text-destructive">{message}</p>}
      <div className="grid grid-cols-3 gap-2" dir="ltr">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((digit) => (
          <Button key={digit} type="button" variant="outline" className="h-14 text-xl" onClick={() => press(digit)}>{digit}</Button>
        ))}
        <Button type="button" variant="ghost" className="h-14" aria-label={ar ? "مسح رقم" : "Delete a digit"} onClick={erase}>⌫</Button>
        <Button type="button" variant="outline" className="h-14 text-xl" onClick={() => press("0")}>0</Button>
        <Button type="button" className="h-14" disabled={busy || pin.length < 4} onClick={() => void submit()}>{ok ?? (ar ? "دخول" : "OK")}</Button>
      </div>
      <Button type="button" variant="ghost" onClick={onCancel}>{ar ? "رجوع" : "Back"}</Button>
    </section>
  );
}
