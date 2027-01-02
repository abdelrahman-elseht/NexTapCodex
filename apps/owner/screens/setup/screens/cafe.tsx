// The "cafe" screen of the new setup (piece B of docs/specs/ui-refactor/ONBOARDING.md): "Is this your café?". The real top
// of the page, and under it the name in both languages, the place, logo and cover and the rating. With nothing read, the
// boxes stand open ("Your café"). While the posts are read, the owner can already type. Every letter is kept as typed.
// Excludes the parts (cafe-parts.tsx), the name rules (cafe-name.ts) and the colours read here for "look".
import { useMemo, useState } from "react";
import { Loader2, MapPin, Star, Type } from "lucide-react";
import { plainBox } from "@/apps/owner/number-text";
import { pick } from "../../live-editor/copy";
import { typedRating } from "../../live-editor/identity/typed-rating";
import { PAGE_PARTS } from "../../live-editor/picture/page-parts";
import { PagePicture, type PicturePartSpec } from "../../live-editor/picture/page-picture";
import { TOP_CUT, type PictureCut } from "../../live-editor/picture/picture-html";
import { languagesShown, pageIn } from "../../live-editor/translations/language-view";
import { statusOf } from "../../onboarding/fields";
import { useReading, useUploads } from "../reading";
import { useSetup, useStepFrame } from "../step";
import { nameValue, placeValue, typeName, typePlace, type NameKey, type PlaceLanguage } from "./cafe-name";
import { Box, PhotoChoice, PhotoLead, Row, type Removed } from "./cafe-parts";
import { useLookColours } from "./use-look-colours";

type RowId = "name" | "place" | "photos" | "rating";
type Part = "cover" | "logo" | "name" | "location" | "rating";
const ROW_OF: Record<Part, RowId> = { cover: "photos", logo: "photos", name: "name", location: "place", rating: "rating" };
const BOX_OF: Partial<Record<RowId, string>> = { name: "nameEn", place: "areaEn", rating: "rating" };

const PENCIL = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#171717" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>';
/** The top of the page with a pencil on it: the whole picture can be pressed. */
const PENCIL_CUT: PictureCut = {
  ...TOP_CUT,
  adjust: (doc) => {
    const hero = doc.querySelector<HTMLElement>(PAGE_PARTS.hero);
    if (!hero) return;
    if (!hero.style.position) hero.style.position = "relative";
    const badge = doc.createElement("span");
    badge.setAttribute("aria-hidden", "true");
    badge.style.cssText = "position:absolute;bottom:34px;inset-inline-start:12px;z-index:5;display:flex;align-items:center;justify-content:center;width:44px;height:44px;border-radius:12px;background:#fff";
    badge.innerHTML = PENCIL;
    hero.appendChild(badge);
  },
};

export default function Screen() {
  const { locale, businessId, pageId, model, update, fields, setFields, confirm } = useSetup();
  const t = (en: string, ar: string) => pick(locale, en, ar);
  const reading = useReading();
  const uploads = useUploads();
  useLookColours();
  const [open, setOpen] = useState<RowId | null>(null);
  const [rating, setRating] = useState<string | null>(null);
  const [hint, setHint] = useState("");
  const [sending, setSending] = useState({ logo: false, cover: false });
  const [removed, setRemoved] = useState<Removed>({});
  const isRead = reading.socialBusy;
  // rows only for what photos filled: boxes being typed in never turn into rows under the fingers
  const found = (["nameAr", "nameEn", "area"] as const).some((key) => reading.found.includes(key));
  const typing = !isRead && !found;

  const values: Record<Exclude<NameKey, "area">, string> = { nameAr: nameValue(model, fields, "nameAr"), nameEn: nameValue(model, fields, "nameEn") };
  const places: Record<PlaceLanguage, string> = { en: placeValue(model, fields, "en"), ar: placeValue(model, fields, "ar") };
  // what is in a place box while it is typed in: Latin letters typed in the Arabic box stay there until it is left
  const [placing, setPlacing] = useState<{ language: PlaceLanguage; text: string } | null>(null);
  const typePlaceIn = (language: PlaceLanguage, text: string) => {
    setPlacing({ language, text });
    update((current) => typePlace(current, fields, language, text).model);
    setFields((current) => typePlace(model, current, language, text).fields);
    setHint("");
  };
  const type = (key: NameKey, value: string) => {
    update((current) => typeName(current, fields, key, value).model);
    setFields((current) => typeName(model, current, key, value).fields);
    setHint("");
  };
  const badRating = rating !== null && typedRating(rating) === null;
  const ratingProblem = t("Type a number from 1 to 5, such as 4.8.", "اكتب رقمًا من 1 إلى 5، مثل 4.8.");
  const typeRating = (input: HTMLInputElement) => {
    const text = plainBox(input);
    setRating(text);
    setHint("");
    const value = typedRating(text);
    if (value !== null) update((current) => ({ ...current, rating: value }));
  };

  const hasName = Boolean(values.nameAr.trim() || values.nameEn.trim());
  // a photo still on its way would be thrown away if the screen were left
  const onItsWay = sending.logo || sending.cover;
  useStepFrame({
    ...(found && !isRead && hasName ? { primary: t("Yes, that is us", "نعم، هذا مكاننا") } : {}),
    hint, busy: onItsWay,
    onPrimary: () => {
      if (badRating) { setOpen("rating"); setHint(ratingProblem); return false; }
      confirm(["nameAr", "nameEn", "area"]);
      return true;
    },
  });

  const unsure = (key: NameKey) => (statusOf(fields, key) === "unsure" ? t("Not sure: check it.", "لسنا متأكدين: راجعه.") : undefined);
  const box = (key: Exclude<NameKey, "area">, label: string, dir: "auto" | "ltr" | "rtl") => (
    <Box id={key} label={label} value={values[key]} dir={dir} unsure={unsure(key)} onChange={(input) => type(key, input.value)}
      onBlur={() => { if (values[key] !== values[key].trim()) type(key, values[key].trim()); }} />
  );
  const nameBoxes = <>{box("nameEn", t("Name in English", "الاسم بالإنجليزية"), "ltr")}{box("nameAr", t("Name in Arabic", "الاسم بالعربية"), "rtl")}</>;
  const placeBox = (language: PlaceLanguage, label: string, dir: "ltr" | "rtl") => {
    const value = placing?.language === language ? placing.text : places[language];
    return (
      <Box id={language === "en" ? "areaEn" : "areaAr"} label={label} value={value} dir={dir} unsure={unsure("area")} onChange={(input) => typePlaceIn(language, input.value)}
        onBlur={() => { if (value !== value.trim()) typePlaceIn(language, value.trim()); setPlacing(null); }} />
    );
  };
  const placeBoxes = <>{placeBox("en", t("Place in English", "المكان بالإنجليزية"), "ltr")}{placeBox("ar", t("Place in Arabic", "المكان بالعربية"), "rtl")}</>;
  const bothPlaces = [places[locale === "ar" ? "ar" : "en"], places[locale === "ar" ? "en" : "ar"]].filter(Boolean);
  const ratingBox = (
    <Box id="rating" label={t("Rating, from 1 to 5. Empty hides it.", "التقييم من 1 إلى 5. اتركه فارغًا لإخفائه.")} dir="ltr" mode="decimal" value={rating ?? String(model.rating ?? "")}
      error={badRating ? ratingProblem : undefined} onChange={typeRating} onBlur={() => { if (!badRating) setRating(null); }} />
  );

  const press = (row: RowId) => setOpen((current) => (current === row ? null : row));
  const uploading = uploads.logo?.state === "reading" || uploads.cover?.state === "reading";
  const shimmer = <span aria-hidden="true" className="mt-1 block h-3 w-48 max-w-full rounded-full bg-muted motion-safe:animate-pulse" />;
  const both = [values[locale === "ar" ? "nameAr" : "nameEn"], values[locale === "ar" ? "nameEn" : "nameAr"]].filter(Boolean);
  const nameRow = (
    <Row id="name" icon={Type} pencil={isRead} open={open === "name"} onPress={() => press("name")}
      title={both.length ? both.map((value, index) => <span key={index}>{index > 0 && " · "}<bdi>{value}</bdi></span>) : isRead ? <>{t("Name", "الاسم")}{shimmer}</> : t("Name", "الاسم")}
      sub={both.length ? t("Name, both languages", "الاسم باللغتين") : isRead ? undefined : t("Not written yet", "لم يُكتب بعد")} warn={unsure("nameAr") || unsure("nameEn")}>
      {nameBoxes}
    </Row>
  );
  const placeRow = (
    <Row id="place" icon={MapPin} pencil={isRead} open={open === "place"} onPress={() => press("place")}
      title={bothPlaces.length ? bothPlaces.map((value, index) => <span key={index}>{index > 0 && " · "}<bdi>{value}</bdi></span>) : isRead ? <>{t("Place", "المكان")}{shimmer}</> : t("Place", "المكان")}
      sub={bothPlaces.length ? t("Place under your name", "المكان تحت اسمك") : isRead ? undefined : t("Not written yet", "لم يُكتب بعد")} warn={unsure("area")}>
      {placeBoxes}
    </Row>
  );
  // Not offered while the posts are read, nor while a photo from the first screen is on its way: it would replace this pick.
  const photosRow = !isRead && (
    <Row id="photos" lead={<PhotoLead />} title={t("Logo and cover", "الشعار والغلاف")} sub={uploading || onItsWay ? t("Uploading", "جارٍ الرفع") : undefined}
      open={open === "photos" && !uploading} stays={onItsWay} onPress={() => press("photos")}>
      <PhotoChoice removed={removed} onRemoved={setRemoved} onSending={(slot, value) => setSending((now) => (now[slot] === value ? now : { ...now, [slot]: value }))} />
    </Row>
  );
  const ratingRow = (
    <Row id="rating" icon={Star} pencil={isRead} open={open === "rating"} onPress={() => press("rating")}
      title={model.rating ? <bdi>{model.rating}</bdi> : t("Rating", "التقييم")} sub={t("Your rating, if you want it", "تقييمك، إن أردت")} warn={badRating ? ratingProblem : undefined}>
      {ratingBox}
    </Row>
  );

  const shown = useMemo(() => (languagesShown(model).includes(locale) ? pageIn(model, locale) : model), [model, locale]);
  const parts: PicturePartSpec<Part>[] = [
    ...(isRead ? [] : [
      { part: "cover" as const, selector: PAGE_PARTS.hero, label: t("Change the logo and cover", "تغيير الشعار والغلاف"), inset: true },
      { part: "logo" as const, selector: PAGE_PARTS.heroLogo, label: t("Change the logo", "تغيير الشعار") },
    ]),
    { part: "name", selector: PAGE_PARTS.heroName, label: t("Change the name", "تغيير الاسم") },
    { part: "location", selector: PAGE_PARTS.place, label: t("Change the place", "تغيير المكان") },
    { part: "rating", selector: PAGE_PARTS.heroRating, label: t("Change the rating", "تغيير التقييم") },
  ];
  const pressPart = (part: Part) => {
    const row = ROW_OF[part];
    const input = typing ? document.getElementById(`cafe-${BOX_OF[row] ?? ""}`) : null;
    if (input) input.focus(); else setOpen(row);
  };

  return (
    <div className="grid gap-3">
      <div className="grid gap-1">
        <h1 className="text-2xl font-semibold">{typing ? t("Your café", "مقهاك") : t("Is this your café?", "هل هذا مقهاك؟")}</h1>
        {typing && (
          <p className="text-sm text-muted-foreground">
            {reading.socialFailed && reading.socialCount > 0 ? t("We could not read your posts: type it, watch the page fill.", "تعذّرت قراءة منشوراتك: اكتب وشاهد الصفحة تمتلئ.")
              : t("No photos read: type it, watch the page fill.", "بدون قراءة الصور: اكتب وشاهد الصفحة تمتلئ.")}
          </p>
        )}
      </div>
      <PagePicture businessId={businessId} pageId={pageId} locale={locale} model={shown} cut={isRead ? TOP_CUT : PENCIL_CUT} testId="setup-cafe-picture" help="list.picture"
        title={t("The top of your page", "أعلى صفحتك")} parts={parts} onPress={pressPart} marked={null} maxHeight={open || typing ? "min(30dvh, 15rem)" : "min(33dvh, 18rem)"} />
      {isRead && (
        <div role="status" className="flex items-center gap-3 rounded-2xl border p-3" data-reading>
          <Loader2 aria-hidden="true" className="size-6 shrink-0 motion-safe:animate-spin" />
          <span className="grid">
            <span className="font-semibold">{t("Reading your posts", "نقرأ منشوراتك")}</span>
            <span className="text-sm text-muted-foreground">{t("You can type now. We never change what you typed.", "يمكنك الكتابة الآن. لا نغيّر ما كتبته أبدًا.")}</span>
          </span>
        </div>
      )}
      {typing ? (
        <div className="grid gap-2">
          <div data-help="tour.setup.cafe.name" className="grid gap-2">{nameBoxes}</div>
          <div data-help="tour.setup.cafe.place" className="grid gap-2">{placeBoxes}</div>
          <div className="grid">{photosRow}{ratingRow}</div>
        </div>
      ) : (
        <div className="grid">{nameRow}{placeRow}{photosRow}{ratingRow}</div>
      )}
    </div>
  );
}
