// The business and page switcher menu. Loaded after first paint by business-switcher.tsx, which owns its trigger.
import { useNavigate } from "react-router-dom";
import { Building2, FileText, LogOut } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/apps/shared/components/ui/dropdown-menu";
import type { DeferredMenuProps } from "@/apps/shared/deferred-menu";
import { pathFor, roleLabel } from "./ui";
import { useSignOut } from "./sign-out/use-sign-out";
import {
  businessSwitcherButton,
  businessSwitcherLabel,
  type BusinessSwitcherProps,
} from "./business-switcher";

export default function BusinessSwitcherMenu({
  discovery,
  businessId,
  activeName,
  locale,
  showRetry,
  onRetry,
  heading,
  pageName,
  defaultOpen,
}: BusinessSwitcherProps & DeferredMenuProps) {
  const navigate = useNavigate();
  const { signOut, sheet } = useSignOut(locale);
  return (<>
    <DropdownMenu defaultOpen={defaultOpen}>
      <DropdownMenuTrigger render={businessSwitcherButton(locale, heading)}>
        {businessSwitcherLabel(activeName, locale, pageName)}
      </DropdownMenuTrigger>
      <DropdownMenuContent align={heading ? "start" : "end"} className="min-w-64">
        <DropdownMenuGroup>
          <DropdownMenuLabel>
            {locale === "en" ? "Accessible businesses" : "الأنشطة المتاحة"}
          </DropdownMenuLabel>
          {discovery.map((business) => (
            <DropdownMenuGroup key={business.businessId}>
              <DropdownMenuItem
                onClick={() => {
                  const page = business.pages[0];
                  if (page)
                    navigate(
                      pathFor(business.businessId, page.pageId, "overview"),
                    );
                }}
              >
                <Building2 aria-hidden="true" />
                {business.name}
                <span className="ms-auto text-xs text-muted-foreground">
                  {roleLabel(business.membershipKind, locale)}
                </span>
              </DropdownMenuItem>
              {business.businessId === businessId &&
                business.pages.map((page) => (
                  <DropdownMenuItem
                    key={page.pageId}
                    onClick={() =>
                      navigate(
                        pathFor(business.businessId, page.pageId, "overview"),
                      )
                    }
                  >
                    <FileText aria-hidden="true" />
                    {page.title}
                  </DropdownMenuItem>
                ))}
            </DropdownMenuGroup>
          ))}
        </DropdownMenuGroup>
        {showRetry && (
          <DropdownMenuItem onClick={onRetry}>
            {locale === "en" ? "Retry access list" : "إعادة تحميل قائمة الوصول"}
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={signOut}>
          <LogOut aria-hidden="true" />
          {locale === "en" ? "Sign out" : "تسجيل الخروج"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
    {sheet}
  </>);
}
