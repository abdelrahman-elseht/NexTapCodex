// The cashier phone's two doors: who is at the counter (name, then PIN), and leaving cashier mode with a manager's PIN.
import { useState } from "react";
import { Button } from "@/apps/shared/components/ui/button";
import { counterCall, type CounterState } from "./counter-api";
import { PinPad } from "./pin-pad";
import { problem } from "./problem";

export function SignInPanel({ ar, base, state, onSignedIn, onLeave }: { ar: boolean; base: string; state: CounterState; onSignedIn: () => void; onLeave: () => void }) {
  const [picked, setPicked] = useState<{ id: string; name: string } | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const tr = (en: string, arabic: string) => (ar ? arabic : en);
  if (!state.cashiers.length) return <p className="text-sm">{tr("No cashiers yet. The owner adds them in Loyalty stamps.", "لا يوجد كاشير بعد. يضيفهم المالك من أختام الولاء.")}</p>;
  if (!picked) {
    return (
      <section className="grid gap-3" aria-label={tr("Who is at the counter?", "من على الكاشير؟")}>
        <h1 className="text-lg font-semibold">{tr("Who is at the counter?", "من على الكاشير؟")}</h1>
        {state.cashiers.map((cashier) => (
          <Button key={cashier.id} type="button" variant="outline" className="h-12 justify-start text-base" onClick={() => { setMessage(""); setPicked(cashier); }}>{cashier.name}</Button>
        ))}
        <Button type="button" variant="ghost" size="touch" className="mt-4" onClick={onLeave}>{tr("Leave cashier mode", "الخروج من وضع الكاشير")}</Button>
      </section>
    );
  }
  return (
    <PinPad ar={ar} title={tr(`PIN for ${picked.name}`, `الرقم السري لـ ${picked.name}`)} message={message} busy={busy}
      onCancel={() => setPicked(null)}
      onSubmit={async (pin) => {
        setBusy(true);
        const answer = await counterCall(base + "/sign-in", { cashierId: picked.id, pin });
        setBusy(false);
        if (answer.ok) onSignedIn(); else setMessage(problem(answer, ar, ""));
      }} />
  );
}

export function LeavePanel({ ar, base, managers, onCancel, onLeft }: { ar: boolean; base: string; managers: Array<{ id: string; name: string }>; onCancel: () => void; onLeft: () => void }) {
  const [picked, setPicked] = useState(managers.length === 1 ? managers[0]! : null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const tr = (en: string, arabic: string) => (ar ? arabic : en);
  if (!picked) {
    return (
      <section className="grid gap-3">
        <h1 className="text-lg font-semibold">{tr("Which manager?", "أي مدير؟")}</h1>
        {managers.length ? managers.map((manager) => (
          <Button key={manager.id} type="button" variant="outline" className="h-12 justify-start text-base" onClick={() => setPicked(manager)}>{manager.name}</Button>
        )) : <p className="text-sm">{tr("No manager is set up. The owner can turn cashier mode off from another phone.", "لا يوجد مدير. يمكن للمالك إيقاف وضع الكاشير من هاتف آخر.")}</p>}
        <Button type="button" variant="ghost" size="touch" onClick={onCancel}>{tr("Back", "رجوع")}</Button>
      </section>
    );
  }
  return (
    <PinPad ar={ar} title={tr(`Manager PIN for ${picked.name}`, `رقم المدير السري لـ ${picked.name}`)} message={message} busy={busy} onCancel={onCancel}
      onSubmit={async (pin) => {
        setBusy(true);
        const answer = await counterCall(base + "/unlock", { cashierId: picked.id, pin });
        setBusy(false);
        if (answer.ok) onLeft(); else setMessage(problem(answer, ar, ""));
      }} />
  );
}
