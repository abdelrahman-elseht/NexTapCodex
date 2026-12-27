// What a screen shows until its piece builds it: its name and one plain line. The frame's Continue and skip work on it.
import { setupCopy } from "../copy";
import type { SetupScreen } from "../flow";
import { useSetup, useStepFrame } from "../step";

export function NotBuilt({ id }: { id: SetupScreen }) {
  const t = setupCopy(useSetup().locale);
  useStepFrame({});
  return (
    <div className="grid gap-2" data-not-built={id}>
      <h1 className="text-2xl font-semibold">{t.screens[id]}</h1>
      <p className="text-sm text-muted-foreground">{t.notBuilt}</p>
    </div>
  );
}
