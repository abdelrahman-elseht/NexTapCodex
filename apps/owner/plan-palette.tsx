// Owns the owner's one-time palette pick (owner decision 2026-12-15): while building the page, in the page editor and
// nowhere else, the owner taps a palette and the editor's own preview of their page repaints in it (paintPreview: the
// guest page's palette custom properties and icon rule, set on the same-origin preview frame, so nothing new loads);
// "Use these colors" saves it once. After that Plan & usage shows the colours with "contact NexTap to change"; NexTap
// staff change them from the staff app. Any tier. Excludes palette editing (staff) and publishing (the page editor).
import { useEffect, useState, type ReactNode } from "react";
import { OwnerConflictError, ownerBusinessRequest } from "@/apps/owner/api";
import { Alert } from "@/apps/shared/components/ui/alert";
import { Button } from "@/apps/shared/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/apps/shared/components/ui/card";
import { readablePair } from "@/workers/phase1-foundation/src/domain/palette-colors";
import { sitePalette } from "@/workers/phase1-foundation/src/profile-ui/site/site-palette";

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
    pickHint: "Tap a palette to see your page in it below. You pick once; after that NexTap changes them for you.",
    pickInEditor: "Pick your page colors in the page editor, while you build your page.",
    set: "Your colors are set. To change them, contact NexTap.",
    use: "Use these colors", saving: "Saving…", once: "You can pick only once. After that, contact NexTap to change them.",
    saved: "Colors saved. Publish your page to apply them.", saveFailed: "Colors could not be saved.",
    loadFailed: "Palettes could not be loaded.", retry: "Try again", preview: "Preview", cancel: "Cancel",
  },
  ar: {
    title: "ألوان الصفحة", pickTitle: "اختر ألوان صفحتك",
    pickHint: "اضغط على لوحة ألوان لترى صفحتك بها في الأسفل. تختار مرة واحدة، وبعدها تغيّرها NexTap لك.",
    pickInEditor: "اختر ألوان صفحتك من محرر الصفحة أثناء بنائها.",
    set: "ألوانك محددة. لتغييرها تواصل مع NexTap.",
    use: "استخدم هذه الألوان", saving: "جارٍ الحفظ…", once: "يمكنك الاختيار مرة واحدة فقط. بعدها تواصل مع NexTap لتغييرها.",
    saved: "تم حفظ الألوان. انشر صفحتك لتطبيقها.", saveFailed: "تعذر حفظ الألوان.",
    loadFailed: "تعذر تحميل لوحات الألوان.", retry: "حاول مرة أخرى", preview: "معاينة", cancel: "إلغاء",
  },
} as const;

export function saveOwnerPalette(businessId: string, paletteId: string, brand: Brand) {
  return ownerBusinessRequest<Brand>(businessId, "/palette", {
    method: "PUT",
    body: JSON.stringify({ paletteId, expectedRevision: brand.revision }),
  });
}

/** The colours guests get: a palette saved before the contrast check shows as its readable version (palette-colors.ts). */
const guestColours = (palette: Palette): Palette => {
  const shown = readablePair(palette.primaryColor, palette.secondaryColor);
  return { ...palette, primaryColor: shown.primary, secondaryColor: shown.accent };
};

const nameOf = (palette: Palette, locale: Locale) => (locale === "ar" ? palette.nameAr : palette.nameEn);

/** The palette custom properties the guest page can carry on its html tag (names only), from site-palette.ts's own list. */
const PALETTE_PROPERTIES = new Set(["background-color", ...sitePalette({ primary: "#0b3d5c", secondary: "#f2b33d" }).vars
  .split(";").map((declaration) => declaration.split(":")[0]!.trim())]);
const ORIGINAL_STYLE = "data-owner-style";
const PAINT_STYLE = "data-owner-palette";

/**
 * Paints a preview of the owner's page (a same-origin preview frame's document) in a palette, exactly as the guest page
 * renders it (site-palette.ts: colours on the html tag and the icon rule); null puts the page back as it loaded.
 */
export function paintPreview(doc: Document | null | undefined, palette: Pick<Palette, "primaryColor" | "secondaryColor"> | null) {
  const root = doc?.documentElement;
  if (!doc || !root) return;
  if (!root.hasAttribute(ORIGINAL_STYLE)) root.setAttribute(ORIGINAL_STYLE, root.getAttribute("style") ?? "");
  const original = root.getAttribute(ORIGINAL_STYLE) ?? "";
  doc.querySelectorAll(`style[${PAINT_STYLE}]`).forEach((style) => style.remove());
  if (!palette) {
    root.setAttribute("style", original);
    root.removeAttribute(ORIGINAL_STYLE);
    return;
  }
  const look = sitePalette({ primary: palette.primaryColor, secondary: palette.secondaryColor });
  const kept = original.split(";").filter((declaration) => declaration.trim() && !PALETTE_PROPERTIES.has(declaration.split(":")[0]!.trim()));
  root.setAttribute("style", [...kept, `background-color:${look.pageColor}`, ...(look.vars ? [look.vars] : [])].join(";"));
  if (look.css) {
    const style = doc.createElement("style");
    style.setAttribute(PAINT_STYLE, "");
    style.textContent = look.css.replace(/^<style>|<\/style>$/g, "");
    (doc.head || root).appendChild(style);
  }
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

/** The palette buttons; a tap shows the page in that palette. Pure, so it renders in static tests. */
export function PaletteChoices({ palettes, locale, selected, onSelect }: {
  palettes: Palette[];
  locale: Locale;
  selected?: string | undefined;
  onSelect: (palette: Palette) => void;
}) {
  const t = copy[locale];
  return (
    <div className="grid gap-2">
      <p className="text-sm text-muted-foreground">{t.pickHint}</p>
      <ul className="grid grid-cols-2 gap-2">
        {palettes.map((palette) => (
          <li key={palette.id}>
            <button type="button" data-palette={palette.id} aria-pressed={selected === palette.id}
              aria-label={`${t.preview}: ${nameOf(palette, locale)}`}
              className="flex min-h-11 w-full items-center gap-2 rounded-lg border p-2.5 text-start text-sm hover:border-primary aria-pressed:border-primary aria-pressed:ring-2 aria-pressed:ring-primary/40 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              onClick={() => onSelect(palette)}>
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
 * variant "editor": the page editor, the one place to pick. It shows the chooser until the pick, then nothing; a tapped
 * palette repaints the editor's preview through onPreview (null when it should go back). variant "card": Plan & usage,
 * the set colours after the pick, or a line pointing to the editor before it. Collaborators never see the chooser.
 */
export function OwnerPlanPalette({ businessId, locale, variant = "card", onChosen, onPreview }: {
  businessId: string;
  locale: Locale;
  variant?: "card" | "editor";
  onChosen?: () => void;
  onPreview?: (palette: Palette | null) => void;
}) {
  const t = copy[locale];
  const [options, setOptions] = useState<PaletteOptions | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [selected, setSelected] = useState<Palette | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const [savedNote, setSavedNote] = useState(false);

  useEffect(() => {
    const request = new AbortController();
    setLoadFailed(false);
    ownerBusinessRequest<PaletteOptions>(businessId, "/profile-palettes", { signal: request.signal })
      .then((fetched) => { if (!request.signal.aborted) setOptions(fetched); })
      .catch(() => { if (!request.signal.aborted) setLoadFailed(true); });
    return () => request.abort();
  }, [businessId, attempt]);

  function select(palette: Palette | null) {
    setError(undefined);
    setSelected(palette);
    onPreview?.(palette);
  }

  async function choose(palette: Palette, current: PaletteOptions) {
    setSaving(true);
    setError(undefined);
    try {
      const brand = await saveOwnerPalette(businessId, palette.id, current.brand);
      setOptions({ ...current, brand: { ...current.brand, ...brand, paletteId: palette.id, ownerPaletteChosenAt: brand.ownerPaletteChosenAt ?? new Date().toISOString() }, canChoose: false });
      setSavedNote(true);
      setSelected(null);
      onPreview?.(null);
      onChosen?.();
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
  // Right after the pick the editor says what to do next and that the choice is final (the same lock line as Plan & usage).
  const saved = savedNote && <p role="status" className="text-sm text-muted-foreground">{t.saved} {t.set}</p>;

  if (variant === "editor") {
    if (loadFailed || !options || (!canChoose && !savedNote)) return null;
    return (
      <section aria-label={t.pickTitle} className="grid shrink-0 gap-2 px-3 py-2 md:px-1">
        {canChoose && (
          <>
            <h2 className="text-sm font-semibold">{t.pickTitle}</h2>
            <PaletteChoices palettes={active} locale={locale} selected={selected?.id} onSelect={select} />
            {selected && (
              <div className="grid gap-2">
                <p className="text-xs text-muted-foreground">{t.once}</p>
                {error && <Alert variant="destructive" className="text-start">{error}</Alert>}
                <div className="flex gap-2">
                  <Button type="button" className="flex-1" disabled={saving} onClick={() => void choose(selected, options)}>{saving ? t.saving : t.use}</Button>
                  <Button type="button" variant="outline" disabled={saving} onClick={() => select(null)}>{t.cancel}</Button>
                </div>
              </div>
            )}
          </>
        )}
        {saved}
      </section>
    );
  }

  let body: ReactNode = null;
  if (loadFailed) {
    body = (
      <div className="flex items-center gap-3 text-sm">
        <p>{t.loadFailed}</p>
        <Button type="button" variant="outline" size="sm" onClick={() => setAttempt((value) => value + 1)}>{t.retry}</Button>
      </div>
    );
  } else if (!options) {
    return null;
  } else if (chosen) {
    body = <PaletteSet palette={options.palettes.find((palette) => palette.id === options.brand.paletteId)} locale={locale} />;
  } else if (canChoose) {
    body = <p className="text-sm text-muted-foreground">{t.pickInEditor}</p>;
  } else {
    return null;
  }
  return (
    <Card>
      <CardHeader><CardTitle role="heading" aria-level={2}>{t.title}</CardTitle></CardHeader>
      <CardContent className="grid gap-3">{body}</CardContent>
    </Card>
  );
}
