// The Quick actions menu itself (entries and copy). Loaded after first paint by quick-actions.tsx, which owns the
// trigger button; routes live in workspace.tsx.
import { useNavigate } from "react-router-dom";
import {
  BellRing,
  CalendarClock,
  FileText,
  Package,
  QrCode,
  Users,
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
import { pathFor } from "./ui";
import { quickActionsTrigger, type QuickActionsProps } from "./quick-actions";

export default function QuickActionsMenu({
  businessId,
  pageId,
  locale,
  runsPager,
  floating = false,
  defaultOpen,
}: QuickActionsProps & DeferredMenuProps) {
  const navigate = useNavigate();
  const en = locale === "en";
  const go = (leaf: string) => navigate(pathFor(businessId, pageId, leaf));
  const trigger = quickActionsTrigger(locale, floating);
  return (
    <DropdownMenu defaultOpen={defaultOpen}>
      <DropdownMenuTrigger render={trigger.button}>
        {trigger.content}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        side={floating ? "top" : "bottom"}
        className="min-w-56"
      >
        <DropdownMenuGroup>
          <DropdownMenuLabel>{en ? "Go to" : "انتقل إلى"}</DropdownMenuLabel>
          {runsPager && (
            <DropdownMenuItem onClick={() => go("pager-devices")}>
              <BellRing aria-hidden="true" />
              {en ? "Pager devices" : "أجهزة الاستدعاء"}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onClick={() => go("pages")}>
            <FileText aria-hidden="true" />
            {en ? "Edit profile" : "تحرير الملف"}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => go("share")}>
            <QrCode aria-hidden="true" />
            {en ? "Share & QR code" : "المشاركة ورمز QR"}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => go("catalog")}>
            <Package aria-hidden="true" />
            {en ? "Manage catalog" : "إدارة الكتالوج"}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => go("schedules")}>
            <CalendarClock aria-hidden="true" />
            {en ? "Review schedules" : "مراجعة الجداول"}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => go("leads")}>
            <Users aria-hidden="true" />
            {en ? "Open Leads" : "فتح العملاء المحتملين"}
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
