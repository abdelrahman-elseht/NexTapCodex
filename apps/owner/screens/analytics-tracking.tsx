// Owns the Analytics "What to track" card: loads the tracking options, holds the unsaved selection, and saves it revision-fenced.
// Excludes report queries and option rendering (tracking/ owns the groups, rows, progress, and model rules).
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/apps/shared/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/apps/shared/components/ui/card";
import { ownerGet, ownerPut, OwnerConflictError, ownerPath } from "../api";
import { asError, pathFor } from "../ui";
import type { Locale } from "./catalog/catalog-model";
import { GROUP_ORDER, saveTrackingRequest, selectionChanged, selectionFrom, toggleOption, trackingCount, type TrackingOption, type TrackingOptions, type TrackingSelection } from "./tracking/tracking-model";
import { TrackingGroupCard } from "./tracking/tracking-group";
import { TrackingProgress } from "./tracking/tracking-progress";

const copy = (locale: Locale, en: string, ar: string) => (locale === "en" ? en : ar);

export function AnalyticsTracking({ businessId, pageId, locale }: { businessId: string; pageId: string; locale: Locale }) {
  const navigate = useNavigate();
  const [options, setOptions] = useState<TrackingOptions | null>(null);
  const [draft, setDraft] = useState<TrackingSelection | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);

  async function load() {
    setError("");
    try {
      const value = await ownerGet<TrackingOptions>(businessId, pageId, "/tracking");
      setOptions(value);
      setDraft(selectionFrom(value));
    } catch (reason) {
      setError(asError(reason).message);
    }
  }
  useEffect(() => { void load(); }, [businessId, pageId]);

  const groups = useMemo(
    () => (options ? GROUP_ORDER.map((id) => options.groups.find((group) => group.id === id)).filter((group) => group && group.options.length > 0) : []),
    [options],
  );
  const selected = draft ? trackingCount(draft) : 0;
  const cap = options?.cap ?? 0;
  const changed = Boolean(options && draft && selectionChanged(draft, selectionFrom(options)));

  const isChecked = (option: TrackingOption) => (draft ? (option.kind === "product" ? draft.productIds : draft.actions).includes(option.id) : false);
  function toggle(option: TrackingOption, checked: boolean) {
    setNotice("");
    setDraft((current) => (current ? toggleOption(current, option, checked) : current));
  }
  function thumbnailUrl(option: TrackingOption): string | null {
    const thumbnail = option.thumbnail;
    if (!thumbnail) return null;
    const extension = thumbnail.contentType === "image/webp" ? "webp" : "avif";
    return ownerPath(businessId, pageId, `/preview/media/${encodeURIComponent(thumbnail.mediaAssetId)}.${extension}`);
  }

  async function save() {
    if (!options || !draft) return;
    setSaving(true);
    setNotice("");
    setError("");
    try {
      await saveTrackingRequest((path, body) => ownerPut(businessId, pageId, path, body), options.revision, draft);
      await load();
      setNotice(copy(locale, "Tracking saved. It applies after you publish.", "تم حفظ التتبع. يُطبَّق بعد النشر."));
    } catch (reason) {
      if (reason instanceof OwnerConflictError) {
        await load();
        setError(copy(locale, "This list changed somewhere else, so we reloaded it. Please make your selection again.", "تغيّرت هذه القائمة في مكان آخر، لذلك أعدنا تحميلها. يرجى اختيار العناصر مرة أخرى."));
      } else if (asError(reason).message.toLowerCase().includes("tracking_selection_limit")) {
        setError(copy(locale, "You reached your plan's tracking limit. Unselect an item or upgrade your plan.", "وصلت إلى حد التتبع في خطتك. ألغِ تحديد عنصر أو قم بترقية خطتك."));
      } else {
        setError(asError(reason).message);
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{copy(locale, "What to track", "ما الذي يتم تتبعه")}</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4">
        <p className="text-sm text-muted-foreground">
          {copy(locale, "Taps on what you pick are counted. Items count when a customer opens or adds them.", "يتم احتساب النقرات على ما تختاره. تُحتسب العناصر عندما يفتحها العميل أو يضيفها.")}
        </p>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {!options || !draft ? (
          !error && <p className="text-sm">{copy(locale, "Loading tracking settings…", "جارٍ تحميل إعدادات التتبع…")}</p>
        ) : groups.length === 0 ? (
          <div className="grid justify-items-start gap-3 rounded-xl border border-dashed p-4">
            <p className="text-sm">
              {copy(locale, "Nothing to track yet. Add contact details, branches, social links, payment methods or a catalog, then come back here.", "لا يوجد ما يمكن تتبعه بعد. أضف بيانات التواصل أو الفروع أو روابط التواصل الاجتماعي أو طرق الدفع أو الكتالوج، ثم عُد إلى هنا.")}
            </p>
            <Button type="button" variant="outline" className="min-h-11" onClick={() => navigate(pathFor(businessId, pageId, "pages"))}>
              {copy(locale, "Open the Pages editor", "فتح محرر الصفحات")}
            </Button>
          </div>
        ) : (
          <>
            <TrackingProgress locale={locale} selected={selected} cap={cap} />
            {groups.map((group) => group && (
              <TrackingGroupCard
                key={group.id}
                group={group}
                locale={locale}
                selected={selected}
                cap={cap}
                isChecked={isChecked}
                thumbnailUrl={thumbnailUrl}
                onToggle={toggle}
              />
            ))}
            <div className="sticky bottom-0 -mx-3 flex flex-wrap items-center gap-3 border-t bg-background px-3 py-3 md:static md:mx-0 md:border-0 md:bg-transparent md:p-0">
              <Button type="button" className="min-h-11 w-full md:w-auto" disabled={!changed || saving} onClick={() => void save()}>
                {saving ? copy(locale, "Saving…", "جارٍ الحفظ…") : copy(locale, "Save tracking", "حفظ التتبع")}
              </Button>
              {notice && <p role="status" className="text-sm">{notice}</p>}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
