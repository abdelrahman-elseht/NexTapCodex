// Owns the confirm sheet (café setup and Home): a bottom sheet with a title, one sentence and two or three buttons.
// Excludes what each confirmation does (the screen that opens it decides).
import { Loader2 } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { useSlowPublish } from "@/apps/owner/publish-feedback";
import { Sheet, SheetContent } from "@/apps/shared/components/ui/sheet";

export type ConfirmAction = { label: string; onPress: () => void; variant?: "default" | "outline" | "ghost"; disabled?: boolean; /** Its work is running: the button shows a spinner. */ busy?: boolean; /** Lesson marker. */ help?: string };
type BodyProps = { title: string; body: string; actions: ConfirmAction[]; error?: string; /** Shown when a busy action takes long. */ slowText?: string; /** Lesson marker of the whole question. */ help?: string };

/** The sheet's content on its own, so it renders (and is tested) without the dialog around it. */
export function ConfirmBody({ title, body, actions, error, slowText, help }: BodyProps) {
  const slow = useSlowPublish(actions.some((action) => action.busy));
  return (
    <div className="grid gap-3 p-5 pb-6" data-testid="confirm-sheet" data-help={help}>
      <h2 id="ob-sheet-title" className="text-lg font-semibold">{title}</h2>
      <p id="ob-sheet-body" className="text-sm leading-relaxed text-muted-foreground">{body}</p>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <div className="mt-1 grid gap-2">
        {actions.map((action, index) => (
          // by place, not by words: the button keeps the focus when its words change to "Publishing…"
          <Button key={index} type="button" size="touch" variant={action.variant ?? "default"} className="h-12 text-base" data-help={action.help} disabled={action.disabled} aria-busy={action.busy} onClick={action.onPress}>
            {action.busy && <Loader2 aria-hidden="true" className="motion-safe:animate-spin" />}
            {action.label}
          </Button>
        ))}
      </div>
      {slow && slowText && <p role="status" className="text-center text-sm">{slowText}</p>}
    </div>
  );
}

export function ConfirmSheet({ open, onClose, ...body }: BodyProps & { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <SheetContent side="bottom" showCloseButton={false} aria-labelledby="ob-sheet-title" aria-describedby="ob-sheet-body" className="mx-auto w-full max-w-xl rounded-t-2xl p-0">
        <ConfirmBody {...body} />
      </SheetContent>
    </Sheet>
  );
}
