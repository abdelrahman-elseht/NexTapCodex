// The "ready-time" screen of the new setup (piece M of docs/specs/ui-refactor/ONBOARDING.md): "When is an order ready?".
// A worked example from two menu items, the extra minutes, the time when no item has one and, with staff extras, when an
// order turns red and the limits against fake orders. A choice is saved as it is made. A plan without the countdown sees
// the item times its guests see, and that the countdown comes with a bigger plan. Excludes the rules
// (ready-time-model.ts), the saving (ready-time-settings.ts), the drawn pieces (ready-time-parts.tsx) and the words
// (ready-time-copy.ts).
import { useEffect, useRef, useState } from "react";
import { Info, Shield } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { LoadingState } from "@/apps/shared/data-state";
import type { CatalogDraft } from "@/apps/owner/screens/catalog/catalog-model";
import { loadCatalog } from "@/apps/owner/screens/live-editor/editors/catalog-api";
import { useSetup, useStepFrame } from "../step";
import { readyCopy } from "./ready-time-copy";
import { EXTRA_CHIPS, exampleItems, RED_CHIPS, untimedChips, withTyped } from "./ready-time-model";
import { Example, LimitsSheet, Question } from "./ready-time-parts";
import { useReadySettings } from "./ready-time-settings";
import { SetupRow } from "./setup-row";

export default function Screen() {
  const { locale, businessId, pageId, ctx, plan } = useSetup();
  const t = readyCopy(locale);
  const settings = useReadySettings(businessId, pageId, { countdown: plan.ringing, staff: plan.ringing && plan.staffExtras });
  const { values } = settings;

  // undefined while it is read; null when it cannot be
  const [menu, setMenu] = useState<CatalogDraft | null | undefined>(undefined);
  const context = useRef(ctx);
  context.current = ctx;
  useEffect(() => {
    let current = true;
    loadCatalog(context.current).then((value) => { if (current) setMenu(value); }, () => { if (current) setMenu(null); });
    return () => { current = false; };
  }, [businessId, pageId]);

  const [limits, setLimits] = useState(false);
  const [hint, setHint] = useState<"check" | null>(null);
  useEffect(() => { setHint(null); }, [values?.extra, values?.untimed, values?.red, settings.typed]);

  useStepFrame({
    ...(values ? { primary: t.use } : {}),
    disabled: plan.ringing && !values && !settings.failed,
    hint: hint === "check" ? t.check : settings.notSaved ? t.notSaved : "",
    onPrimary: async () => {
      if (await settings.flush()) return true;
      setHint("check");
      return false;
    },
    keep: () => { void settings.flush(); },
  });

  const items = exampleItems(menu ?? null, locale);
  const shown = values && withTyped(values, settings.typed);
  return (
    <div className="grid gap-3" data-ready-time>
      <div className="grid gap-1">
        <h1 className="text-2xl font-semibold">{t.title}</h1>
        <p className="text-sm text-muted-foreground">{plan.ringing ? t.sub : t.smallSub}</p>
      </div>
      {menu === undefined || (plan.ringing && !values && !settings.failed) ? <LoadingState />
        : menu && (!plan.ringing || values) && <Example t={t} items={items} countdown={shown ? { extra: shown.extra!, untimed: shown.untimed! } : null} />}

      {!plan.ringing && <p className="flex items-start gap-2 rounded-2xl bg-muted px-3 py-3 text-sm"><Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />{t.bigger}</p>}

      {settings.failed === "branches" && <p className="text-sm">{t.branches}</p>}
      {settings.failed === "read" && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p role="alert" className="text-sm text-destructive">{t.failed}</p>
          <Button type="button" variant="secondary" size="touch" onClick={settings.retry}>{t.tryAgain}</Button>
        </div>
      )}

      {values && (
        <>
          <Question t={t} name="extra" title={t.extra} note={t.extraNote(shown!.extra!)} chips={EXTRA_CHIPS} chipText={String} settings={settings} />
          <Question t={t} name="untimed" title={t.untimed} chips={untimedChips(settings.saved!.untimed)} chipText={t.short} off={{ value: 0, label: t.noCountdown }} settings={settings} />
          {values.red !== undefined && <Question t={t} name="red" title={t.red} chips={RED_CHIPS} chipText={t.short} settings={settings} />}
          {values.table !== undefined && values.gap !== undefined && (
            <SetupRow icon={Shield} testId="limits" help="tour.setup.ready-time.limits" wrap open={false} title={t.limits} sub={t.limitsNow(values.table, values.gap)} onPress={() => setLimits(true)} />
          )}
          <LimitsSheet t={t} locale={locale} open={limits} settings={settings} onClose={() => setLimits(false)} />
        </>
      )}
    </div>
  );
}
