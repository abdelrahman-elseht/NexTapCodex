// Owns the step that follows taking a helper's order access away (docs/specs/ui-refactor/TEAM_SIGNIN_SCREEN.md): a connected
// phone is not tied to a person, so the page's other phones are listed, each with Remove. Opens only when there is one.
import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { SheetTitle } from "@/apps/shared/components/ui/sheet";
import { BottomSheet } from "../catalog/sheet-parts";
import { listPagerDevices, pagerErrorCode, removePagerDevice, type PagerDevice } from "../../pager-devices";
import { phoneName } from "../pager-sections";

type Locale = "en" | "ar";

/** Saving these grants in place of those leaves the helper without the page's orders (`page:edit`). */
export const takesOrdersAway = (before: readonly string[], after: readonly string[]): boolean =>
  before.includes("page:edit") && !after.includes("page:edit");

const copy = {
  en: { saved: "Access saved", title: "Remove their phone", body: "It keeps getting orders until you remove it here.",
    yours: "Your phone", stays: "Stays connected", connected: "Connected", quiet: "Does not ring on your plan", remove: "Remove",
    removing: "Removing…", removed: "Removed", failed: "Not removed. Try again.", done: "Done",
    loadFailed: "Connected phones could not be read. A phone of theirs may still get orders.", retry: "Try again" },
  ar: { saved: "تم حفظ الصلاحيات", title: "احذف هاتفه", body: "سيستمر في استقبال الطلبات حتى تحذفه من هنا.",
    yours: "هاتفك", stays: "يبقى مرتبطًا", connected: "مرتبط منذ", quiet: "لا يرن في خطتك", remove: "حذف",
    removing: "جارٍ الحذف…", removed: "تم الحذف", failed: "لم يُحذف. حاول مرة أخرى.", done: "تم",
    loadFailed: "تعذرت قراءة الهواتف المرتبطة. قد يظل هاتفه يستقبل الطلبات.", retry: "حاول مرة أخرى" },
} as const;

export function RemovePhones({ businessId, pageId, locale, onClose }: { businessId: string; pageId: string; locale: Locale; onClose: () => void }) {
  const t = copy[locale];
  const [devices, setDevices] = useState<PagerDevice[] | null>(null);
  const [unread, setUnread] = useState(false);
  const [state, setState] = useState<Record<string, "removing" | "removed" | "failed">>({});

  async function read() {
    setUnread(false);
    try {
      const list = (await listPagerDevices(businessId, pageId)).devices;
      if (list.every((device) => device.thisDevice)) return onClose();
      setDevices(list);
    } catch (error) {
      // A main page of a business with branches rings no phone of its own, so there is none to remove.
      if (pagerErrorCode(error) === "pager_branch_pages") return onClose();
      setUnread(true);
    }
  }
  useEffect(() => { void read(); }, [businessId, pageId]);

  async function remove(id: string) {
    setState((all) => ({ ...all, [id]: "removing" }));
    try {
      await removePagerDevice(businessId, pageId, id);
      setState((all) => ({ ...all, [id]: "removed" }));
    } catch {
      setState((all) => ({ ...all, [id]: "failed" }));
    }
  }

  if (!devices && !unread) return null;
  return <BottomSheet locale={locale} onClose={onClose}>
    <div data-testid="remove-phones" className="flex max-h-[88dvh] min-h-0 flex-col">
      <div className="grid gap-1 px-4 pt-4 pb-2">
        <p role="status" className="flex items-center gap-1 text-sm text-muted-foreground">{t.saved}<Check aria-hidden="true" className="size-4" /></p>
        <SheetTitle className="text-lg font-semibold">{t.title}</SheetTitle>
        <p className="text-sm">{unread ? t.loadFailed : t.body}</p>
      </div>
      {devices && <ul className="min-h-0 overflow-y-auto overscroll-contain px-4">
        {devices.map((device, index) => (
          <li key={device.id} data-phone={device.id} className="flex min-h-16 items-center justify-between gap-3 border-b py-2">
            <span className="grid min-w-0 gap-0.5">
              <span className="truncate font-medium"><bdi>{device.thisDevice ? t.yours : phoneName(device, index, locale)}</bdi></span>
              <span className="text-sm text-muted-foreground">
                {device.thisDevice ? t.stays
                  : [`${t.connected} ${new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", { day: "numeric", month: "short" }).format(new Date(device.createdAt))}`, ...(device.quiet ? [t.quiet] : [])].join(" · ")}
              </span>
              {state[device.id] === "failed" && <span role="alert" className="text-sm text-destructive">{t.failed}</span>}
            </span>
            {device.thisDevice ? null : state[device.id] === "removed"
              ? <span role="status" className="flex shrink-0 items-center gap-1 text-sm font-semibold">{t.removed}<Check aria-hidden="true" className="size-4" /></span>
              : <Button type="button" variant="secondary" size="touch" className="shrink-0 font-semibold text-destructive"
                  disabled={state[device.id] === "removing"} onClick={() => void remove(device.id)}>
                  {state[device.id] === "removing" ? t.removing : t.remove}
                </Button>}
          </li>
        ))}
      </ul>}
      <div className="grid gap-2 px-4 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        {unread && <Button type="button" variant="secondary" size="touch" className="h-12 w-full" onClick={() => void read()}>{t.retry}</Button>}
        <Button type="button" size="touch" className="h-12 w-full text-base" onClick={onClose}>{t.done}</Button>
      </div>
    </div>
  </BottomSheet>;
}
