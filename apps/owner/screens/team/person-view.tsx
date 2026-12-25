// Owns one helper's page: the ready-made roles, a switch for each thing they can do, Save and Stop all access. It draws what
// the parent holds; the rules are model.ts and the request is the parent's (screens/collaborators.tsx).
import type { Ref } from "react";
import { Check, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { cn } from "@/apps/shared/utils";
import { Switch } from "../live-editor/editors/controls";
import { flip, pickRole, standing, SWITCHES, toSave, WIFI, type Draft, type Locale, type Role } from "./model";
import { capabilityLabel, standingText, teamWords } from "./words";

type Props = {
  locale: Locale; email: string; active: boolean; otherPages: boolean; draft: Draft; onDraft: (next: Draft) => void;
  changed: boolean; hasAccess: boolean; state: "idle" | "saving" | "saved" | "failed"; error: string; busy: boolean;
  headingRef: Ref<HTMLHeadingElement>; onBack: () => void; onSave: () => void; onStop: () => void;
};

const row = "flex min-h-11 items-center justify-between gap-3 border-b";
const hint = "block text-sm font-normal text-muted-foreground";

export function PersonView(p: Props) {
  const t = teamWords[p.locale];
  const Back = p.locale === "ar" ? ChevronRight : ChevronLeft;
  const chosen = toSave(p.draft), now = standing(chosen);
  const picked = now.kind === "none" || now.kind === "custom" ? null : now.kind;
  return (
    <section data-testid="team-person" data-busy={p.changed ? "" : undefined} className="mx-auto grid w-full max-w-lg gap-3">
      <button type="button" onClick={p.onBack} className="flex min-h-11 w-fit items-center gap-1 text-sm">
        <Back aria-hidden="true" className="size-5" />{t.title}
      </button>
      <h2 ref={p.headingRef} tabIndex={-1} className="break-all text-xl font-semibold outline-none"><bdi>{p.email}</bdi></h2>
      {!p.active ? <p className="text-sm">{t.inactive}</p> : <>
        <div data-help="collaborators.access" className="grid gap-2">
          <div role="radiogroup" aria-label={t.roles} className="grid grid-cols-3 gap-2">
            {(["admin", "menu", "look"] as const satisfies readonly Role[]).map((role) => (
              <button key={role} type="button" role="radio" aria-checked={picked === role} onClick={() => p.onDraft(pickRole(role))}
                className={cn("min-h-11 rounded-lg px-1 text-sm font-semibold transition-transform active:scale-[0.98]",
                  picked === role ? "bg-primary text-primary-foreground" : "bg-muted")}>{t[role]}</button>
            ))}
          </div>
          <p aria-live="polite" className="min-h-5 text-sm font-semibold" data-testid="team-standing">
            {now.kind === "none" ? t.what : standingText(now, chosen, p.locale)}
          </p>
          <ul className="grid">
            {SWITCHES.map((capability) => (
              <li key={capability} className={row}>
                <span className={cn("text-sm", capability === "page:edit" && "font-semibold")}>
                  {capabilityLabel(capability, p.locale)}
                  {capability === "page:edit" && <span className={hint}>{t.orderHint}</span>}
                  {capability === "loyalty:manage" && <span className={hint}>{t.loyaltyHint}</span>}
                </span>
                <Switch label={capabilityLabel(capability, p.locale)} checked={p.draft.on.has(capability)}
                  onCheckedChange={(on) => p.onDraft(flip(p.draft, capability, on))} />
              </li>
            ))}
            <li className={cn(row, "flex-wrap")}>
              <span className="text-sm">{t.wifi}<span className={hint}>{t.wifiHint}</span></span>
              <span className="flex gap-1.5">
                {WIFI.map((capability, index) => {
                  const on = p.draft.on.has(capability);
                  return <button key={capability} type="button" aria-pressed={on} aria-label={capabilityLabel(capability, p.locale)}
                    onClick={() => p.onDraft(flip(p.draft, capability, !on))}
                    className={cn("min-h-11 rounded-lg px-2.5 text-sm transition-transform active:scale-[0.98]", on ? "bg-primary text-primary-foreground" : "bg-muted")}>
                    {[t.see, t.download, t.remove][index]}
                  </button>;
                })}
              </span>
            </li>
          </ul>
        </div>
        {p.otherPages && <p className="text-sm text-muted-foreground">{t.otherPages}</p>}
        <div data-editor-footer className="sticky bottom-[var(--nx-bar,0px)] grid gap-1 bg-background py-2">
          {p.error && <p role="alert" className="text-sm text-destructive">{p.error}</p>}
          <Button type="button" size="touch-lg" className="w-full text-base" data-help="collaborators.access-save" data-help-state={p.state}
            disabled={p.busy || !p.changed} onClick={p.onSave}>
            {p.state === "saving" ? t.saving : p.state === "saved" && !p.changed ? <>{t.saved}<Check aria-hidden="true" /></> : t.save}
          </Button>
        </div>
        {p.hasAccess && <Button type="button" variant="link" size="touch" className="-mt-2 justify-self-center text-destructive" disabled={p.busy} onClick={p.onStop}>{t.stop}</Button>}
      </>}
    </section>
  );
}
