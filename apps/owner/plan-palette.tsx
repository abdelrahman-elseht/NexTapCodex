// Owns selection of an existing palette for the business; publication stays in the page editor.
import { useEffect, useState, type FormEvent } from "react";
import { OwnerConflictError, ownerBusinessRequest } from "@/apps/owner/api";
import { Alert } from "@/apps/shared/components/ui/alert";
import { Button } from "@/apps/shared/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/apps/shared/components/ui/card";
import { AsyncRegion, EmptyState } from "@/apps/shared/data-state";
import type { AsyncState } from "@/apps/shared/types";

interface Palette {
  id: string;
  nameEn: string;
  nameAr: string;
  primaryColor: string;
  secondaryColor: string;
  status: "active" | "archived";
}

interface Brand {
  paletteId: string;
  revision: number;
}

interface PaletteOptions {
  palettes: Palette[];
  brand: Brand;
}

const copy = {
  en: {
    title: "Brand colors", empty: "No palettes available", primary: "Primary", secondary: "Secondary",
    save: "Save", saving: "Saving…", saved: "Colors saved. Publish your page to apply them.",
    loadFailed: "Palettes could not be loaded.", saveFailed: "Colors could not be saved.",
  },
  ar: {
    title: "ألوان العلامة التجارية", empty: "لا توجد لوحات ألوان متاحة", primary: "أساسي", secondary: "ثانوي",
    save: "حفظ", saving: "جارٍ الحفظ…", saved: "تم حفظ الألوان. انشر صفحتك لتطبيقها.",
    loadFailed: "تعذر تحميل لوحات الألوان.", saveFailed: "تعذر حفظ الألوان.",
  },
} as const;

export function saveOwnerPalette(businessId: string, paletteId: string, brand: Brand) {
  return ownerBusinessRequest<Brand>(businessId, "/palette", {
    method: "PUT",
    body: JSON.stringify({ paletteId, expectedRevision: brand.revision }),
  });
}

export function OwnerPlanPalette({ businessId, locale }: { businessId: string; locale: "en" | "ar" }) {
  const t = copy[locale];
  const [options, setOptions] = useState<AsyncState<PaletteOptions>>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [selection, setSelection] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "error" | "success"; message: string }>();

  function reload() {
    setOptions({ status: "loading" });
    setAttempt((previous) => previous + 1);
  }

  useEffect(() => {
    const request = new AbortController();
    ownerBusinessRequest<PaletteOptions>(businessId, "/profile-palettes", { signal: request.signal })
      .then((fetchedOptions) => { if (!request.signal.aborted) setOptions({ status: "success", data: fetchedOptions }); })
      .catch((error: unknown) => {
        if (!request.signal.aborted) {
          setOptions({ status: "error", error: { code: "palettes_unavailable", message: error instanceof Error ? error.message : t.loadFailed } });
        }
      });
    return () => request.abort();
  }, [businessId, attempt, t.loadFailed]);

  async function save(paletteId: string, options: PaletteOptions) {
    setSaving(true);
    setFeedback(undefined);
    try {
      const brand = await saveOwnerPalette(businessId, paletteId, options.brand);
      setOptions({ status: "success", data: { ...options, brand } });
      setSelection(undefined);
      setFeedback({ type: "success", message: t.saved });
    } catch (error) {
      setFeedback({ type: "error", message: error instanceof Error ? error.message : t.saveFailed });
      if (error instanceof OwnerConflictError) reload();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader><CardTitle role="heading" aria-level={2}>{t.title}</CardTitle></CardHeader>
      <CardContent className="grid gap-3">
        <AsyncRegion state={options} onRetry={reload} empty={<EmptyState title={t.empty} />}>
          {(options) => (
            <PaletteForm options={options} locale={locale} selection={selection} saving={saving}
              onChange={(paletteId) => { setSelection(paletteId); setFeedback(undefined); }}
              onSave={(paletteId) => void save(paletteId, options)} />
          )}
        </AsyncRegion>
        {feedback?.type === "error" && <Alert variant="destructive" className="text-start">{feedback.message}</Alert>}
        {feedback?.type === "success" && <p role="status" className="text-sm text-muted-foreground">{feedback.message}</p>}
      </CardContent>
    </Card>
  );
}

function PaletteForm({ options, locale, selection, saving, onChange, onSave }: {
  options: PaletteOptions;
  locale: "en" | "ar";
  selection: string | undefined;
  saving: boolean;
  onChange: (paletteId: string) => void;
  onSave: (paletteId: string) => void;
}) {
  const t = copy[locale];
  const palettes = options.palettes.filter((palette) => palette.status === "active");
  if (!palettes.length) return <EmptyState title={t.empty} />;

  const current = options.brand.paletteId;
  const selected = palettes.some((palette) => palette.id === selection) ? selection : current;
  const canSave = !saving && selected !== undefined && selected !== current;
  function submit(event: FormEvent) {
    event.preventDefault();
    if (canSave) onSave(selected);
  }

  return (
    <form className="grid justify-items-start gap-3" onSubmit={submit}>
      <fieldset className="grid w-full gap-2" disabled={saving}>
        <legend className="sr-only">{t.title}</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {palettes.map((palette) => (
            <label key={palette.id} className="flex cursor-pointer items-center gap-3 rounded-lg border p-3 text-sm has-[:checked]:border-primary has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50">
              <input type="radio" name="brand-palette" className="accent-primary" checked={selected === palette.id} onChange={() => onChange(palette.id)} />
              <span className="flex gap-1"><Swatch color={palette.primaryColor} label={t.primary} /><Swatch color={palette.secondaryColor} label={t.secondary} /></span>
              <span>{locale === "ar" ? palette.nameAr : palette.nameEn}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <Button type="submit" disabled={!canSave}>{saving ? t.saving : t.save}</Button>
    </form>
  );
}

function Swatch({ color, label }: { color: string; label: string }) {
  return <span role="img" aria-label={`${label} ${color}`} className="inline-block size-5 shrink-0 rounded-full border" style={{ backgroundColor: color }} />;
}
