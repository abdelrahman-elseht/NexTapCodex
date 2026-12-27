// What the screen says when a helper's access was turned off: one main button, "Ask the owner". Used over an open page
// (cover.tsx) and on the first screen (screens/access.tsx).
import { useState } from "react";
import { Lock, MessageCircle } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { askUrl, whatsAppUrl, words, type Locale } from "./words";

export function AskOwnerButton({ locale, name, email, message }: { locale: Locale; name: string | null; email: string;
  /** Ready words for another reason to ask than lost access (screens/team/owner-only.tsx). */
  message?: string }) {
  return (
    <Button size="touch-lg" className="w-full gap-2 text-base" nativeButton={false}
      render={<a href={message ? whatsAppUrl(message) : askUrl(locale, name, email)} target="_blank" rel="noreferrer" />}>
      <MessageCircle aria-hidden="true" />{words[locale].ask}
    </Button>
  );
}

export type PanelProps = {
  locale: Locale;
  /** The business's name while it is still known; null when the app was opened again without it. */
  name: string | null;
  email: string;
  unsaved?: boolean;
  /** Reads the list again. Answers "still" while the access is off; "offline" when it could not be read. */
  onCheck: () => Promise<"back" | "still" | "offline">;
  onBack?: (() => void) | undefined;
  onOthers?: (() => void) | undefined;
  onSignOut: () => void;
  leaving: boolean;
};

export function AccessOffPanel({ locale, name, email, unsaved, onCheck, onBack, onOthers, onSignOut, leaving }: PanelProps) {
  const t = words[locale];
  const [state, setState] = useState<"idle" | "checking" | "still" | "offline">("idle");
  const check = async () => {
    setState("checking");
    const answer = await onCheck();
    setState(answer === "back" ? "idle" : answer);
  };
  const link = "min-h-11 px-2 text-sm font-medium underline underline-offset-4";
  return (
    <div className="mx-auto flex min-h-full w-full max-w-sm flex-col justify-center gap-3 px-5 py-8 text-center">
      <span className="mx-auto mb-2 grid size-16 place-items-center rounded-2xl bg-muted" aria-hidden="true"><Lock className="size-7" /></span>
      <h1 className="text-2xl font-bold">{name ? t.title : t.laterTitle}</h1>
      <p className="mb-3 text-base leading-relaxed">{name ? `${t.body(name)}${unsaved ? ` ${t.notSaved}` : ""}` : t.later(email)}</p>
      <AskOwnerButton locale={locale} name={name} email={email} />
      <p className="text-sm text-muted-foreground">{t.askHint}</p>
      <Button type="button" variant="secondary" size="touch-lg" className="w-full text-base" disabled={state === "checking"} onClick={() => void check()}>
        {state === "checking" ? t.checking : t.check}
      </Button>
      <p role="status" className="text-sm text-muted-foreground empty:hidden">{state === "still" ? t.still : state === "offline" ? t.offline : ""}</p>
      {onBack && <>
        <button type="button" className={link} onClick={onBack}>{t.back}</button>
        <p className="text-sm text-muted-foreground">{t.kept}</p>
      </>}
      <div className="mt-2 flex flex-wrap justify-center gap-x-4 text-muted-foreground">
        {onOthers && <button type="button" className={link} onClick={onOthers}>{t.others}</button>}
        <button type="button" className={link} disabled={leaving} onClick={onSignOut}>{t.signOut}</button>
      </div>
    </div>
  );
}
