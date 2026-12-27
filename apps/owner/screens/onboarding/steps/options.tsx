// Owns the options step ("want to add options?"): the add-on groups the assistant suggests per menu section as checkbox cards that expand
// inline once ticked (the group's name, its choices and an optional extra price for each), and the owner's own groups. Suggestions are
// shown as suggestions; nothing is added to the menu until the owner ticks and continues. Excludes the rules (options.ts) and the state (use-options.ts).
import { useEffect, useRef } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { parseCatalogPriceMinor } from "@/apps/owner/screens/catalog/catalog-model";
import { plainBox } from "@/apps/owner/number-text";
import { CheckCard, INPUT_CLASS, Labeled } from "../check-card";
import type { OnboardingCopy } from "../copy";
import { pickOneTitle, type AddOnCard } from "../options";
import type { PrepRow } from "../prep-times";
import { PrepTimes } from "./prep-times";
import type { OptionsError, OptionsPhase } from "../use-options";

type Props = {
  t: OnboardingCopy; phase: OptionsPhase; cards: AddOnCard[]; sections: Array<{ key: string; title: string }>; saving: boolean; error: OptionsError; canAdd: boolean;
  /** The suggestions call failed (run 3, P4): Try again instead of the endless "preparing" or a silent "no suggestions". */
  suggestions?: { failed: boolean; retrying: boolean; onRetry: () => void };
  /** The "ready in" time per section and its changes; left out, the block is not shown. */
  prep?: { rows: PrepRow[]; onMinutes: (key: string, minutes: number) => void; onConfirm: (key: string) => void; onItem: (key: string, id: string, minutes: number | null) => void };
  onTick: (uid: string, ticked: boolean) => void; onEdit: (uid: string, patch: Partial<AddOnCard>) => void; onMove: (uid: string, key: string) => void; onRemove: (uid: string) => void; onAdd: () => void;
};

const put = <T,>(list: T[], index: number, value: T): T[] => list.map((item, at) => (at === index ? value : item));

function Body({ t, card, sections, onEdit, onMove }: { t: OnboardingCopy; card: AddOnCard; sections: Props["sections"]; onEdit: Props["onEdit"]; onMove: Props["onMove"] }) {
  const o = t.options;
  return (
    <>
      {card.own && sections.length > 1 && (
        <Labeled label={o.fields.section}>
          <select value={card.categoryKey} className={`${INPUT_CLASS} border border-input bg-background`} onChange={(event) => onMove(card.uid, event.target.value)}>
            {sections.map((section) => <option key={section.key} value={section.key}>{section.title}</option>)}
          </select>
        </Labeled>
      )}
      <Labeled label={o.fields.title}><Input dir="auto" value={card.title} className={INPUT_CLASS} onChange={(event) => onEdit(card.uid, { title: event.target.value, ...(card.pickSet ? {} : { pickOne: pickOneTitle(event.target.value) }) })} /></Labeled>
      <div role="radiogroup" aria-label={o.pick.label} className="grid gap-1 text-sm">
        <span className="text-muted-foreground">{o.pick.label}</span>
        <div className="grid grid-cols-2 gap-2">
          {([true, false] as const).map((one) => (
            <button key={String(one)} type="button" role="radio" aria-checked={card.pickOne === one} onClick={() => onEdit(card.uid, { pickOne: one, pickSet: true })}
              className={`min-h-12 rounded-[10px] border px-3 ${card.pickOne === one ? "border-2 border-primary bg-primary/10 font-medium" : "bg-background"}`}>{one ? o.pick.one : o.pick.several}</button>
          ))}
        </div>
      </div>
      {card.names.map((name, index) => {
        const badPrice = (card.prices[index] ?? "").trim() !== "" && parseCatalogPriceMinor(card.prices[index] ?? "") === undefined;
        return (
          <div key={index} className="grid grid-cols-[1fr_6rem_auto] items-end gap-2" data-choice>
            <Labeled label={o.fields.choice}><Input dir="auto" value={name} className={INPUT_CLASS} onChange={(event) => onEdit(card.uid, { names: put(card.names, index, event.target.value) })} /></Labeled>
            <Labeled label={o.fields.price}><Input dir="ltr" inputMode="decimal" value={card.prices[index] ?? ""} aria-invalid={badPrice} className={`${INPUT_CLASS} ${badPrice ? "border-2 border-red-600 bg-red-50" : ""}`}
              onChange={(event) => onEdit(card.uid, { prices: put(card.prices, index, plainBox(event.target)) })} /></Labeled>
            <button type="button" aria-label={o.removeChoice} disabled={card.names.length <= 1} onClick={() => onEdit(card.uid, { names: card.names.filter((_, at) => at !== index), prices: card.prices.filter((_, at) => at !== index) })}
              className="flex size-12 items-center justify-center rounded-[10px] border text-muted-foreground disabled:opacity-40"><Trash2 aria-hidden="true" className="size-4" /></button>
          </div>
        );
      })}
      <Button type="button" variant="outline" size="touch" className="w-full border-dashed" disabled={card.names.length >= 8} onClick={() => onEdit(card.uid, { names: [...card.names, ""], prices: [...card.prices, ""] })}>{o.addChoice}</Button>
    </>
  );
}

export function OptionsStep({ t, phase, cards, sections, saving, error, canAdd, prep, suggestions, onTick, onEdit, onMove, onRemove, onAdd }: Props) {
  const o = t.options;
  // a failed save is shown where the owner looks: the step can be longer than a phone screen, and Continue sits below it (browser test 851aa6d)
  const alert = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (error) alert.current?.scrollIntoView?.({ block: "center", behavior: "smooth" }); }, [error]);
  return (
    <div className="grid gap-3">
      <h1 className="text-xl font-semibold leading-snug">{o.title}</h1>
      {(phase === "loading" || suggestions?.retrying) && <p role="status" className="text-sm text-muted-foreground">{o.loading}</p>}
      {phase === "ready" && suggestions?.failed && !suggestions.retrying && (
        <div role="alert" className="grid gap-2 rounded-xl border p-3">
          <p className="text-sm">{o.suggestFailed}</p>
          <Button type="button" variant="outline" size="touch" className="justify-self-start" onClick={suggestions.onRetry}>{o.retry}</Button>
        </div>
      )}
      {phase === "ready" && !suggestions?.failed && !suggestions?.retrying && cards.length === 0 && <p className="text-sm text-muted-foreground">{o.nothing}</p>}
      {cards.map((card) => (
        <CheckCard key={card.uid} id={card.uid} checked={card.ticked} onChange={(ticked) => onTick(card.uid, ticked)} title={card.title || o.fields.title}
          note={[card.own ? "" : o.noteSuggested, card.sectionTitle ? o.inSection(card.sectionTitle) : "", card.applyTo.length ? o.appliesTo(card.applyTo.length) : ""].filter(Boolean).join(" · ")}>
          <Body t={t} card={card} sections={sections} onEdit={onEdit} onMove={onMove} />
          {card.own && <Button type="button" variant="ghost" size="touch" className="justify-self-start text-red-800" onClick={() => onRemove(card.uid)}><Trash2 aria-hidden="true" />{t.remove}</Button>}
        </CheckCard>
      ))}
      {canAdd && <Button type="button" variant="outline" size="touch" className="w-full border-dashed" onClick={onAdd}>{o.own}</Button>}
      {prep && <PrepTimes t={t} rows={prep.rows} onMinutes={prep.onMinutes} onConfirm={prep.onConfirm} onItem={prep.onItem} />}
      {saving && <p role="status" className="text-sm text-muted-foreground">{o.saving}</p>}
      {error && <p ref={alert} role="alert" className="text-sm text-red-700">{o.saveFailed}</p>}
    </div>
  );
}
