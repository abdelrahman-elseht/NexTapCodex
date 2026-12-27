// The Team page for someone who is not the business's owner (the Worker refuses them everything on it): who may do this
// and how to ask, with the words and button a helper reads when their access was turned off (access-off/). No form.
import { Lock } from "lucide-react";
import { AskOwnerButton } from "../../access-off/panel";
import { words } from "../../access-off/words";
import { ownerEmail } from "../../session";
import type { Locale } from "./model";
import { teamWords } from "./words";

export function OwnerOnly({ locale }: { locale: Locale }) {
  const t = teamWords[locale];
  return (
    <div data-testid="owner-team-owner-only" className="mx-auto grid w-full max-w-sm justify-items-center gap-3 py-8 text-center">
      <span className="mb-2 grid size-16 place-items-center rounded-2xl bg-muted" aria-hidden="true"><Lock className="size-7" /></span>
      <h1 className="text-2xl font-bold">{t.ownerOnly}</h1>
      <p className="mb-3 text-base leading-relaxed">{t.ownerOnlyBody}</p>
      <AskOwnerButton locale={locale} name={null} email={ownerEmail() ?? ""} message={t.ownerOnlyMessage(ownerEmail())} />
      <p className="text-sm text-muted-foreground">{words[locale].askHint}</p>
    </div>
  );
}
