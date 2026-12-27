import { useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { CircleUser, LayoutDashboard, LifeBuoy, LogOut } from "lucide-react";
import { ActionPalette, type PaletteAction } from "./action-palette";
import type { NavigationGroup, SessionIdentity } from "./types";
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent,
  SidebarGroupLabel, SidebarHeader, SidebarInset, SidebarMenu, SidebarMenuButton,
  SidebarMenuItem, SidebarProvider, SidebarTrigger,
} from "@/apps/shared/components/ui/sidebar";
import { Button } from "@/apps/shared/components/ui/button";
import { useIsMobile } from "./hooks/use-mobile";
import { useLocale } from "./locale";
import { cn } from "./utils";

export interface AppShellProps {
  applicationName: string;
  navigation: readonly NavigationGroup[];
  identity: SessionIdentity | null;
  actions?: readonly PaletteAction[];
  onSignOut?: () => void | Promise<void>;
  /** Controls at the end of the top bar, beside Actions (the owner app's language switch), so they stay on top on a phone. */
  headerEnd?: ReactNode;
  /** An app's own menu at the bottom of a phone screen (the owner app). With one, the phone's top bar holds `headerStart`
   *  and `headerEnd` alone: the side menu button and Actions stay on wider screens. */
  bottomBar?: ReactNode;
  headerStart?: ReactNode;
  /** A screen with a top bar of its own (the live page editor) takes the whole height on a phone. */
  bareOnPhone?: boolean;
  /** The link at the bottom of the side menu, opened in a new tab (the owner app's WhatsApp contact); without it, "Help" by email. */
  contact?: { href: string; label: string };
  /** The signed-in person's own page, at the bottom of the side menu. */
  account?: { href: string; label: string };
  children: ReactNode;
}

/** Responsive authenticated workspace chrome. Mobile uses the shipped sidebar Sheet. */
export function AppShell({ applicationName, navigation, identity, actions = [], onSignOut, headerEnd, bottomBar, headerStart, bareOnPhone, contact, account, children }: AppShellProps) {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const isMobile = useIsMobile();
  const location = useLocation();
  const ar = useLocale() === "ar";

  return (
    <SidebarProvider open={sidebarOpen && !isMobile} onOpenChange={setSidebarOpen}>
      <Sidebar collapsible="offcanvas" side={ar ? "right" : "left"}>
        <SidebarHeader className="gap-2 border-b p-4">
          <Link to="/" className="flex min-h-11 items-center gap-2 text-sm font-semibold tracking-tight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <span className="grid size-8 place-items-center rounded-md bg-primary text-primary-foreground" aria-hidden="true">N</span>
            <span>{applicationName}</span>
          </Link>
        </SidebarHeader>
        <SidebarContent>
          {navigation.map((group) => (
            <SidebarGroup key={group.id}>
              <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {group.items.map((item) => {
                    const active = location.pathname === item.href;
                    const Icon = item.icon ?? LayoutDashboard;
                    return (
                      <SidebarMenuItem key={item.id}>
                        <SidebarMenuButton render={<Link to={item.href} data-help={`nav.${item.id}`} aria-current={active ? "page" : undefined} />} isActive={active} tooltip={item.label} size="lg">
                          <Icon aria-hidden="true" />
                          <span>{item.label}</span>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    );
                  })}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          ))}
        </SidebarContent>
        <SidebarFooter className="border-t p-3">
          {identity && <p className="truncate px-2 text-xs text-muted-foreground">{identity.displayName ?? identity.email ?? identity.role}</p>}
          {account && <Link to={account.href} aria-current={location.pathname === account.href ? "page" : undefined} className="flex min-h-11 items-center gap-2 px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><CircleUser aria-hidden="true" className="size-4" />{account.label}</Link>}
          {onSignOut && <Button type="button" variant="ghost" className="w-full justify-start" onClick={onSignOut}><LogOut aria-hidden="true" />{ar ? "تسجيل الخروج" : "Sign out"}</Button>}
          <a href={contact?.href ?? "mailto:support@nextap.com"} {...(contact && { target: "_blank", rel: "noreferrer" })} className="flex min-h-11 items-center gap-2 px-2 text-sm text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><LifeBuoy aria-hidden="true" />{contact?.label ?? (ar ? "المساعدة" : "Help")}</a>
        </SidebarFooter>
      </Sidebar>
      <SidebarInset className="min-h-svh min-w-0">
        <header className={cn("sticky top-0 z-10 flex min-h-14 items-center justify-between gap-3 border-b bg-background/95 px-3 backdrop-blur supports-backdrop-filter:bg-background/80 sm:px-6", bottomBar && bareOnPhone && "max-md:hidden")}>
          <SidebarTrigger data-help="nav.menu" aria-label={ar ? "إظهار أو إخفاء القائمة" : "Toggle navigation"} className={bottomBar ? "max-md:hidden" : undefined} />
          {headerStart && <div className="flex min-w-0 flex-1 md:hidden">{headerStart}</div>}
          <div className="flex min-w-0 items-center gap-2">
            {headerEnd}
            <div className={bottomBar ? "max-md:hidden" : undefined}>
              <ActionPalette actions={actions} {...(ar ? { label: "فتح قائمة الإجراءات", triggerText: "الإجراءات" } : {})} />
            </div>
          </div>
        </header>
        <main id="main-content" className="min-w-0 flex-1 p-4 sm:p-6" tabIndex={-1}>{children}</main>
        {bottomBar}
      </SidebarInset>
    </SidebarProvider>
  );
}
