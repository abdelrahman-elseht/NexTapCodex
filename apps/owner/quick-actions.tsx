// Owner "Quick actions" menu: a button in the context bar on wider screens, and a floating round button on phones so it
// stays in thumb reach without crowding the bar. Owns the menu's entries and copy only; routes live in workspace.tsx.
import { useNavigate } from "react-router-dom";
import { BellRing, CalendarClock, FileText, Package, Plus, Users } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/apps/shared/components/ui/dropdown-menu";
import { pathFor } from "./ui";

type Props = { businessId: string; pageId: string; locale: "en" | "ar"; runsPager: boolean; floating?: boolean };

export function QuickActions({ businessId, pageId, locale, runsPager, floating = false }: Props) {
  const navigate = useNavigate();
  const en = locale === "en";
  const go = (leaf: string) => navigate(pathFor(businessId, pageId, leaf));
  const label = en ? "Quick actions" : "إجراءات سريعة";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          floating ? (
            <Button
              type="button"
              size="icon"
              aria-label={en ? "Open quick actions" : "فتح الإجراءات السريعة"}
              className="fixed end-4 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-30 size-14 rounded-full shadow-lg md:hidden"
            />
          ) : (
            <Button
              type="button"
              size="touch"
              variant="outline"
              aria-label={en ? "Open quick actions" : "فتح الإجراءات السريعة"}
              className="hidden md:inline-flex"
            />
          )
        }
      >
        <Plus aria-hidden="true" className={floating ? "size-6" : undefined} />
        {!floating && label}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" side={floating ? "top" : "bottom"} className="min-w-56">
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
