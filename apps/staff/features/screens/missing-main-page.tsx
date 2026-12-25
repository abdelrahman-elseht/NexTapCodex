// Owns what a business's first screen says while it has no page, and the short form that adds its main page
// (docs/specs/ui-refactor/TASKS.md section 8). Excludes the first-time create form (../business-directory.tsx).
import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Plus } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/apps/shared/components/ui/sheet";
import { presetNames } from "../presentation";
import { staffApi } from "../staff-api";
import { failed } from "../staff-state";
import { NoRight, useAllowed } from "../staff-rights";
import { Field, StillNeeded } from "./shared";

const words = {
  en: {
    none: "This business has no page yet", why: "Customers have nothing to open.", add: "Add its main page",
    title: "Main page for ", type: "Business type", choose: "Choose a type", name: "Page name", address: "Page address",
    taken: "That address is used. Choose another.", invalid: "That address is not valid. Use lowercase letters, numbers and hyphens.",
    zone: "Time zone", create: "Create the page", creating: "Creating…", later: "Not now",
    main: "Main page", unpublished: "Not published yet", open: "Open the page", done: "Page created",
  },
  ar: {
    none: "هذا النشاط بلا صفحة بعد", why: "لا يوجد ما يفتحه العملاء.", add: "إضافة صفحته الرئيسية",
    title: "الصفحة الرئيسية لـ ", type: "نوع النشاط", choose: "اختر النوع", name: "اسم الصفحة", address: "عنوان الصفحة",
    taken: "هذا العنوان مستخدم. اختر غيره.", invalid: "هذا العنوان غير صالح. استخدم حروفًا إنجليزية صغيرة وأرقامًا وواصلات فقط.",
    zone: "المنطقة الزمنية", create: "إنشاء الصفحة", creating: "جارٍ الإنشاء…", later: "ليس الآن",
    main: "الصفحة الرئيسية", unpublished: "لم تُنشر بعد", open: "فتح الصفحة", done: "تم إنشاء الصفحة",
  },
};

/** Stays mounted across the overview's reload, so what it just created is still said. `missing` is null while unknown. */
export function MissingMainPage({ businessId, businessName, missing, locale, onCreated }: {
  businessId: string; businessName: string; missing: boolean | null; locale: "en" | "ar"; onCreated: () => void;
}) {
  const canEdit = useAllowed("edit");
  const [open, setOpen] = useState(false);
  const [preset, setPreset] = useState(""); const [title, setTitle] = useState(""); const [slug, setSlug] = useState("");
  const [timezone, setTimezone] = useState("Africa/Cairo");
  const [pending, setPending] = useState(false); const [error, setError] = useState(""); const [addressError, setAddressError] = useState("");
  const [made, setMade] = useState<{ pageId: string; slug: string } | null>(null);
  const [toast, setToast] = useState(false);
  const text = words[locale];
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(false), 4000);
    return () => clearTimeout(timer);
  }, [toast]);
  function start() { setTitle(title || businessName); setError(""); setAddressError(""); setOpen(true); }
  async function create(event: FormEvent) {
    event.preventDefault();
    setPending(true); setError(""); setAddressError("");
    const pageId = `page-${crypto.randomUUID()}`, address = slug.trim();
    try {
      await staffApi.createMainPage(businessId, { pageId, title: title.trim(), slug: address, language: locale, templateId: "profile-default",
        initialProfile: { businessName }, timezone: timezone.trim(), businessTypePresetId: preset });
      setMade({ pageId, slug: address }); setOpen(false); setToast(true); onCreated();
    } catch (cause) {
      const { code, message } = failed(cause, locale);
      if (code === "slug_reserved") setAddressError(text.taken);
      else if (code === "invalid_slug") setAddressError(text.invalid);
      else setError(message);
    } finally { setPending(false); }
  }
  if (!made && !missing) return null;
  return <section className="grid max-w-lg gap-3">
    {made ? <>
      <div className="grid gap-0.5 border-y py-3">
        <h2 className="font-semibold">{text.main}</h2>
        <p className="text-sm text-muted-foreground"><bdi dir="ltr">/{made.slug}</bdi> · {text.unpublished}</p>
      </div>
      <Button size="touch-lg" nativeButton={false} render={<Link to={`/business/${encodeURIComponent(businessId)}/profile?pageId=${encodeURIComponent(made.pageId)}`} />}>{text.open}</Button>
    </> : <>
      <div className="grid gap-0.5">
        <h2 className="text-lg font-semibold">{text.none}</h2>
        <p className="text-sm text-muted-foreground">{text.why}</p>
      </div>
      <Button type="button" size="touch-lg" disabled={!canEdit} onClick={start}><Plus aria-hidden="true" />{text.add}</Button>
      <NoRight right="edit" does={["add its main page", "بإضافة صفحته الرئيسية"]} locale={locale} />
    </>}
    {toast && <p role="status" className="fixed inset-x-4 bottom-4 z-40 mx-auto max-w-lg rounded-xl bg-foreground p-4 text-sm font-semibold text-background">{text.done}</p>}
    <Sheet open={open} onOpenChange={(next) => { if (!pending) setOpen(next); }}>
      <SheetContent side="bottom" showCloseButton={false} className="mx-auto max-h-[90dvh] max-w-lg overflow-y-auto rounded-t-2xl">
        <form className="grid gap-3 p-4" onSubmit={create}>
          <SheetTitle className="text-lg">{text.title}<bdi>{businessName}</bdi></SheetTitle>
          <label className="grid gap-1.5 text-sm font-medium" htmlFor="missing-page-type">{text.type}
            <select id="missing-page-type" value={preset} onChange={(event) => setPreset(event.target.value)} required className="h-11 rounded-md border bg-background px-3 text-sm font-normal">
              <option value="">{text.choose}</option>
              {Object.entries(presetNames).map(([id, name]) => <option key={id} value={id}>{locale === "ar" ? name.ar : name.en}</option>)}
            </select>
          </label>
          <Field id="missing-page-name" label={text.name} value={title} onChange={setTitle} required />
          <div className="grid gap-1">
            <Field id="missing-page-address" label={text.address} value={slug} onChange={(value) => { setSlug(value.toLowerCase()); setAddressError(""); }} required />
            {addressError && <p role="alert" className="text-sm text-destructive">{addressError}</p>}
          </div>
          <details className="border-b pb-2">
            <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-sm"><span>{text.zone}</span><bdi dir="ltr" className="text-muted-foreground">{timezone}</bdi></summary>
            <Field id="missing-page-zone" label={text.zone} value={timezone} onChange={setTimezone} required />
          </details>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <Button type="submit" size="touch-lg" disabled={pending || !preset || !title.trim() || !slug.trim() || !timezone.trim()}>{pending ? text.creating : text.create}</Button>
          {!pending && <StillNeeded locale={locale} items={[!preset && text.type.toLowerCase(), !title.trim() && text.name.toLowerCase(), !slug.trim() && text.address.toLowerCase(), !timezone.trim() && text.zone.toLowerCase()]} />}
          <Button type="button" size="touch-lg" variant="secondary" disabled={pending} onClick={() => setOpen(false)}>{text.later}</Button>
        </form>
      </SheetContent>
    </Sheet>
  </section>;
}
