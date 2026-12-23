// Owns the wizard's confirm sheet: a bottom sheet with a title, one sentence and two or three buttons.
// Excludes what each confirmation does (onboarding-screen.tsx decides).
import { Button } from "@/apps/shared/components/ui/button";
import { Sheet, SheetContent } from "@/apps/shared/components/ui/sheet";

export type ConfirmAction = { label: string; onPress: () => void; variant?: "default" | "outline" | "ghost"; disabled?: boolean };
type BodyProps = { title: string; body: string; actions: ConfirmAction[]; error?: string };

/** The sheet's content on its own, so it renders (and is tested) without the dialog around it. */
export function ConfirmBody({ title, body, actions, error }: BodyProps) {
  return (
    <div className="grid gap-3 p-5 pb-6" data-testid="confirm-sheet">
      <h2 id="ob-sheet-title" className="text-lg font-semibold">{title}</h2>
      <p id="ob-sheet-body" className="text-sm leading-relaxed text-muted-foreground">{body}</p>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <div className="mt-1 grid gap-2">
        {actions.map((action) => (
          <Button key={action.label} type="button" size="touch" variant={action.variant ?? "default"} className="h-12 text-base" disabled={action.disabled} onClick={action.onPress}>
            {action.label}
          </Button>
        ))}
      </div>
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
