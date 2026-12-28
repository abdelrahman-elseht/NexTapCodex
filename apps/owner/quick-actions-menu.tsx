// The + quick actions menu itself (entries and copy). Loaded after first paint by quick-actions.tsx, which owns the
// trigger button; routes live in workspace.tsx. The entries follow the screen you are on: app-wide moves stay in the
// top Actions menu (workspace.tsx), so the two menus never repeat each other. An entry either opens another screen or
// uses a control on this one, found by its data-quick-action attribute; an entry whose control is not on the screen
// (not loaded yet, or not allowed for this person) is left out when the menu opens.
import { useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  BellRing,
  CalendarClock,
  CalendarPlus,
  Copy,
  Download,
  FileText,
  FolderPlus,
  ImagePlus,
  Package,
  PackagePlus,
  QrCode,
  ReceiptText,
  Smartphone,
  Sun,
  Ban,
  UserPlus,
  Users,
  Wifi,
  Bell,
  Store,
  type LucideIcon,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/apps/shared/components/ui/dropdown-menu";
import type { DeferredMenuProps } from "@/apps/shared/deferred-menu";
import { mayUse, type Access } from "./destinations";
import { pathFor } from "./ui";
import { quickActionsTrigger, type QuickActionsProps } from "./quick-actions";

/** One quick action: `press` uses the control marked data-quick-action="…" on this screen, `go` opens another screen. */
export type QuickAction = { id: string; en: string; ar: string; icon: LucideIcon } & ({ press: string } | { go: string });

const pagerOnly = new Set(["pager-devices", "order-history", "loyalty"]);
const go = (id: string, en: string, ar: string, icon: LucideIcon): QuickAction => ({ id: `go-${id}`, en, ar, icon, go: id });
const press = (id: string, en: string, ar: string, icon: LucideIcon): QuickAction => ({ id, en, ar, icon, press: id });

const toPager = go("pager-devices", "Pager devices", "أجهزة الاستدعاء", BellRing);
const toCatalog = go("catalog", "Manage catalog", "إدارة الكتالوج", Package);
const toShare = go("share", "Share & QR code", "المشاركة ورمز QR", QrCode);
const toProfile = go("pages", "Edit profile", "تحرير الملف", FileText);

const byScreen: Record<string, QuickAction[]> = {
  overview: [press("copy-link", "Copy workspace link", "نسخ رابط مساحة العمل", Copy), toProfile, toShare],
  share: [toProfile, toCatalog],
  catalog: [
    press("add-product", "Add product", "إضافة منتج", PackagePlus),
    press("sold-out", "Mark items sold out", "تحديد الأصناف النافدة", Ban),
    press("add-category", "Add category", "إضافة فئة", FolderPlus),
    go("schedules", "Schedule an offer", "جدولة عرض", CalendarClock),
  ],
  schedules: [press("new-schedule", "New schedule", "جدول جديد", CalendarPlus), toCatalog],
  media: [go("catalog", "Add an item photo", "إضافة صورة صنف", ImagePlus), go("pages", "Change cover or logo", "تغيير الغلاف أو الشعار", FileText)],
  analytics: [toShare, go("leads", "Open leads", "فتح العملاء المحتملين", Users)],
  leads: [press("export-leads", "Export CSV", "تصدير CSV", Download), go("wifi", "Guest Wi-Fi form", "نموذج Wi-Fi للعملاء", Wifi)],
  wifi: [go("leads", "Open leads", "فتح العملاء المحتملين", Users)],
  "pager-devices": [
    press("connect-device", "Connect this device", "ربط هذا الجهاز", Smartphone),
    press("test-ring", "Send test ring", "إرسال رنة تجريبية", Bell),
    press("counter-mode", "Counter mode", "وضع الكاونتر", Store),
    go("order-history", "Order history", "سجل الطلبات", ReceiptText),
  ],
  "order-history": [
    press("export-csv", "Download orders", "تنزيل الطلبات", Download),
    press("today", "Show today", "عرض اليوم", Sun),
    toPager,
  ],
  loyalty: [go("order-history", "Order history", "سجل الطلبات", ReceiptText), toPager],
  collaborators: [press("invite", "Invite collaborator", "دعوة متعاون", UserPlus)],
};

/** The screen's own entries; a screen without any gets a short list of the screens owners open most. */
export function screenQuickActions(screen: string, runsPager: boolean, access: Access = null): QuickAction[] {
  const own = byScreen[screen] ?? [toPager, toCatalog, toShare];
  return own.filter((action) => !("go" in action) || ((runsPager || !pagerOnly.has(action.go)) && mayUse(action.go, access)));
}

/** The screen part of an owner path: "catalog" in /owner/businesses/b/pages/p/catalog. */
export function screenFromPath(pathname: string): string {
  return /\/pages\/[^/]+\/([^/?#]+)/.exec(pathname)?.[1] ?? "overview";
}

function control(id: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-quick-action="${id}"]`);
}

/** Uses the screen's own control: a button is pressed now, inside the tap, so copying and notification prompts work;
 *  a form or section is brought into view once the menu has closed, with its first field focused. */
function use(id: string) {
  const target = control(id);
  if (!target) return;
  if (target instanceof HTMLButtonElement) { target.click(); return; }
  window.setTimeout(() => {
    target.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    target.querySelector<HTMLElement>("input,textarea,button,[role=switch]")?.focus({ preventScroll: true });
  }, 60);
}

function Entries({ actions, en, onGo, onPress }: { actions: QuickAction[]; en: boolean; onGo: (leaf: string) => void; onPress: (id: string) => void }) {
  // Rendered only while the menu is open, so the check sees the screen as it is now.
  const shown = actions.filter((action) => !("press" in action) || control(action.press)?.matches(":not([disabled])"));
  return shown.map((action) => {
    const Icon = action.icon;
    return (
      <DropdownMenuItem key={action.id} onClick={() => ("go" in action ? onGo(action.go) : onPress(action.press))}>
        <Icon aria-hidden="true" />
        {en ? action.en : action.ar}
      </DropdownMenuItem>
    );
  });
}

export default function QuickActionsMenu({
  businessId,
  pageId,
  locale,
  runsPager,
  access = null,
  defaultOpen,
}: QuickActionsProps & DeferredMenuProps) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const pressed = useRef(false);
  const en = locale === "en";
  const trigger = quickActionsTrigger(locale);
  const actions = screenQuickActions(screenFromPath(pathname), runsPager, access);
  return (
    <DropdownMenu defaultOpen={defaultOpen} onOpenChange={(open) => { if (open) pressed.current = false; }}>
      <DropdownMenuTrigger render={trigger.button}>
        {trigger.content}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        side="bottom"
        className="min-w-56"
        // After an entry used a control on the screen, focus stays there instead of jumping back to the + button.
        finalFocus={() => !pressed.current}
      >
        <DropdownMenuGroup>
          <DropdownMenuLabel>{en ? "On this screen" : "في هذه الشاشة"}</DropdownMenuLabel>
          <Entries
            actions={actions}
            en={en}
            onGo={(leaf) => navigate(pathFor(businessId, pageId, leaf))}
            onPress={(id) => { pressed.current = true; use(id); }}
          />
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
