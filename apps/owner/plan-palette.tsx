// Owns the owner's one-time palette pick (owner decision 2026-12-15): while building the page the owner taps a palette,
// sees a quick demo of the page in it inside a morph dialog, and picks it once. After that the owner app shows the
// colours with "contact NexTap to change"; NexTap staff change them from the staff app. Any tier.
// Excludes palette editing (staff) and publishing (the page editor); the demo is a light mock, not the real page.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { OwnerConflictError, ownerBusinessRequest } from "@/apps/owner/api";
import { Alert } from "@/apps/shared/components/ui/alert";
import { Button } from "@/apps/shared/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/apps/shared/components/ui/card";
import { MorphDialog } from "@/apps/owner/screens/live-editor/morph-dialog";
import type { PreviewRect } from "@/apps/owner/screens/live-editor/bridge-messages";
import { readablePair } from "@/workers/phase1-foundation/src/domain/palette-colors";
import "./plan-palette.css";

export interface Palette {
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
  ownerPaletteChosenAt?: string | null;
}

export interface PaletteOptions {
  palettes: Palette[];
  brand: Brand;
  /** True while the owner has not made their one pick (false for collaborators and after the pick). */
  canChoose?: boolean;
}

type Locale = "en" | "ar";

const copy = {
  en: {
    title: "Page colors", pickTitle: "Pick your page colors",
    pickHint: "Tap a palette to see your page in it. You pick once; after that NexTap changes them for you.",
    set: "Your colors are set. To change them, contact NexTap.",
    use: "Use these colors", saving: "Saving…", once: "You can pick only once. After that, contact NexTap to change them.",
    saved: "Colors saved. Publish your page to apply them.", saveFailed: "Colors could not be saved.",
    loadFailed: "Palettes could not be loaded.", retry: "Try again", preview: "Preview",
    demoName: "Your café", demoTagline: "Fresh every morning", picks: "Top picks", order: "Order now",
    items: ["Latte", "Croissant", "Iced mocha"], prices: ["65", "45", "80"], menu: "Menu",
  },
  ar: {
    title: "ألوان الصفحة", pickTitle: "اختر ألوان صفحتك",
    pickHint: "اضغط على لوحة ألوان لترى صفحتك بها. تختار مرة واحدة، وبعدها تغيّرها NexTap لك.",
    set: "ألوانك محددة. لتغييرها تواصل مع NexTap.",
    use: "استخدم هذه الألوان", saving: "جارٍ الحفظ…", once: "يمكنك الاختيار مرة واحدة فقط. بعدها تواصل مع NexTap لتغييرها.",
    saved: "تم حفظ الألوان. انشر صفحتك لتطبيقها.", saveFailed: "تعذر حفظ الألوان.",
    loadFailed: "تعذر تحميل لوحات الألوان.", retry: "حاول مرة أخرى", preview: "معاينة",
    demoName: "مقهاك", demoTagline: "طازج كل صباح", picks: "الأكثر طلباً", order: "اطلب الآن",
    items: ["لاتيه", "كرواسون", "موكا مثلجة"], prices: ["65", "45", "80"], menu: "القائمة",
  },
} as const;

export function saveOwnerPalette(businessId: string, paletteId: string, brand: Brand) {
  return ownerBusinessRequest<Brand>(businessId, "/palette", {
    method: "PUT",
    body: JSON.stringify({ paletteId, expectedRevision: brand.revision }),
  });
}

/** Black or white, whichever reads better on the colour (WCAG relative luminance). */
export function readableTextOn(hex: string): "#111111" | "#ffffff" {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return "#ffffff";
  const value = parseInt(match[1]!, 16);
  const channel = (shift: number) => {
    const c = ((value >> shift) & 255) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * channel(16) + 0.7152 * channel(8) + 0.0722 * channel(0);
  return luminance > 0.179 ? "#111111" : "#ffffff";
}

/** The colours guests get: a palette saved before the contrast check shows as its readable version (palette-colors.ts). */
const guestColours = (palette: Palette): Palette => {
  const shown = readablePair(palette.primaryColor, palette.secondaryColor);
  return { ...palette, primaryColor: shown.primary, secondaryColor: shown.accent };
};

const nameOf = (palette: Palette, locale: Locale) => (locale === "ar" ? palette.nameAr : palette.nameEn);

/** A small mock of the guest page in the palette: header in the primary colour, top picks on the secondary, menu, order button. */
export function PalettePreview({ palette: stored, locale }: { palette: Palette; locale: Locale }) {
  const t = copy[locale];
  const palette = guestColours(stored);
  const onPrimary = readableTextOn(palette.primaryColor);
  const onSecondary = readableTextOn(palette.secondaryColor);
  return (
    <div dir={locale === "ar" ? "rtl" : "ltr"} aria-label={`${t.preview}: ${nameOf(palette, locale)}`} role="img"
      className="pp-demo mx-auto grid w-full max-w-[300px] gap-2 overflow-hidden rounded-2xl border bg-white p-2 text-[#1f1f1f] shadow-sm">
      <div className="rounded-xl px-3 py-4" style={{ backgroundColor: palette.primaryColor, color: onPrimary }}>
        <div className="mb-2 size-9 rounded-full border-2" style={{ borderColor: onPrimary }} />
        <p className="text-base font-semibold">{t.demoName}</p>
        <p className="text-xs opacity-80">{t.demoTagline}</p>
      </div>
      <div className="rounded-xl px-3 py-2" style={{ backgroundColor: palette.secondaryColor, color: onSecondary }}>
        <p className="mb-1.5 text-xs font-semibold">{t.picks}</p>
        <div className="grid grid-cols-3 gap-1.5">
          {t.items.map((item) => <div key={item} className="h-10 rounded-md bg-white/70" />)}
        </div>
      </div>
      <div className="grid gap-1 px-1">
        <p className="text-xs font-semibold" style={{ color: palette.primaryColor }}>{t.menu}</p>
        {t.items.map((item, index) => (
          <div key={item} className="flex items-center justify-between border-b py-1 text-xs last:border-0">
            <span>{item}</span><span className="font-medium">{t.prices[index]}</span>
          </div>
        ))}
      </div>
      <div className="rounded-full py-2 text-center text-sm font-semibold" style={{ backgroundColor: palette.primaryColor, color: onPrimary }}>{t.order}</div>
      <div aria-hidden="true" />
    </div>
  );
}

function Swatches({ palette: stored }: { palette: Palette }) {
  const palette = guestColours(stored);
  return (
    <span aria-hidden="true" className="flex shrink-0 -space-x-1.5 rtl:space-x-reverse">
      <span className="inline-block size-6 rounded-full border-2 border-background" style={{ backgroundColor: palette.primaryColor }} />
      <span className="inline-block size-6 rounded-full border-2 border-background" style={{ backgroundColor: palette.secondaryColor }} />
    </span>
  );
}

/** The palette buttons; each opens its preview. Pure, so it renders in static tests. */
export function PaletteChoices({ palettes, locale, onOpen }: {
  palettes: Palette[];
  locale: Locale;
  onOpen: (palette: Palette, origin: PreviewRect) => void;
}) {
  const t = copy[locale];
  return (
    <div className="grid gap-2">
      <p className="text-sm text-muted-foreground">{t.pickHint}</p>
      <ul className="grid grid-cols-2 gap-2">
        {palettes.map((palette) => (
          <li key={palette.id}>
            <button type="button" data-palette={palette.id}
              aria-label={`${t.preview}: ${nameOf(palette, locale)}`}
              className="flex min-h-11 w-full items-center gap-2 rounded-lg border p-2.5 text-start text-sm hover:border-primary focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              onClick={(event) => {
                const box = event.currentTarget.getBoundingClientRect();
                onOpen(palette, { x: box.left, y: box.top, width: box.width, height: box.height });
              }}>
              <Swatches palette={palette} />
              <span className="min-w-0 truncate">{nameOf(palette, locale)}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The state after the pick: current colours and the contact line. */
export function PaletteSet({ palette, locale }: { palette: Palette | undefined; locale: Locale }) {
  return (
    <div className="flex items-center gap-3 text-sm">
      {palette && <Swatches palette={palette} />}
      <p role="status">{palette ? `${nameOf(palette, locale)}. ` : ""}{copy[locale].set}</p>
    </div>
  );
}

/**
 * variant "card": Plan & usage, shows the chooser or the set colours. variant "editor": the page editor, shows the
 * chooser only until the pick, then nothing. Collaborators never see the chooser.
 */
export function OwnerPlanPalette({ businessId, locale, variant = "card", onChosen }: {
  businessId: string;
  locale: Locale;
  variant?: "card" | "editor";
  onChosen?: () => void;
}) {
  const t = copy[locale];
  const [options, setOptions] = useState<PaletteOptions | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [open, setOpen] = useState<{ palette: Palette; origin: PreviewRect } | null>(null);
  const [showing, setShowing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const [savedNote, setSavedNote] = useState(false);
  const chosenRef = useRef(false);

  useEffect(() => {
    const request = new AbortController();
    setLoadFailed(false);
    ownerBusinessRequest<PaletteOptions>(businessId, "/profile-palettes", { signal: request.signal })
      .then((fetched) => { if (!request.signal.aborted) setOptions(fetched); })
      .catch(() => { if (!request.signal.aborted) setLoadFailed(true); });
    return () => request.abort();
  }, [businessId, attempt]);

  async function choose(palette: Palette, current: PaletteOptions) {
    setSaving(true);
    setError(undefined);
    try {
      const brand = await saveOwnerPalette(businessId, palette.id, current.brand);
      chosenRef.current = true;
      setOptions({ ...current, brand: { ...current.brand, ...brand, paletteId: palette.id, ownerPaletteChosenAt: brand.ownerPaletteChosenAt ?? new Date().toISOString() }, canChoose: false });
      setSavedNote(true);
      setShowing(false);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : t.saveFailed);
      if (failure instanceof OwnerConflictError) setAttempt((value) => value + 1);
    } finally {
      setSaving(false);
    }
  }

  const active = options?.palettes.filter((palette) => palette.status === "active") ?? [];
  const canChoose = options?.canChoose === true && active.length > 0;
  const chosen = Boolean(options?.brand.ownerPaletteChosenAt);

  let body: ReactNode = null;
  if (loadFailed) {
    if (variant === "editor") return null;
    body = (
      <div className="flex items-center gap-3 text-sm">
        <p>{t.loadFailed}</p>
        <Button type="button" variant="outline" size="sm" onClick={() => setAttempt((value) => value + 1)}>{t.retry}</Button>
      </div>
    );
  } else if (!options) {
    return null;
  } else if (canChoose) {
    body = <PaletteChoices palettes={active} locale={locale} onOpen={(palette, origin) => { setError(undefined); setOpen({ palette, origin }); setShowing(true); }} />;
  } else if (variant === "card" && chosen) {
    body = <PaletteSet palette={options.palettes.find((palette) => palette.id === options.brand.paletteId)} locale={locale} />;
  } else if (!savedNote) {
    return null;
  }

  const dialog = open && options && (
    <MorphDialog open={showing} origin={open.origin} title={nameOf(open.palette, locale)} locale={locale}
      onRequestClose={() => { if (!saving) setShowing(false); }}
      onClosed={() => {
        setOpen(null);
        if (chosenRef.current) { chosenRef.current = false; onChosen?.(); }
      }}>
      <div className="grid gap-3 overflow-y-auto p-4">
        <PalettePreview palette={open.palette} locale={locale} />
        <p className="text-xs text-muted-foreground">{t.once}</p>
        {error && <Alert variant="destructive" className="text-start">{error}</Alert>}
        <Button type="button" disabled={saving} onClick={() => void choose(open.palette, options)}>{saving ? t.saving : t.use}</Button>
      </div>
    </MorphDialog>
  );

  const saved = savedNote && <p role="status" className="text-sm text-muted-foreground">{t.saved}</p>;

  if (variant === "editor") {
    return (
      <section aria-label={t.pickTitle} className="grid shrink-0 gap-2 px-3 py-2 md:px-1">
        {canChoose && <h2 className="text-sm font-semibold">{t.pickTitle}</h2>}
        {body}{saved}{dialog}
      </section>
    );
  }
  return (
    <Card>
      <CardHeader><CardTitle role="heading" aria-level={2}>{canChoose ? t.pickTitle : t.title}</CardTitle></CardHeader>
      <CardContent className="grid gap-3">{body}{saved}{dialog}</CardContent>
    </Card>
  );
}
