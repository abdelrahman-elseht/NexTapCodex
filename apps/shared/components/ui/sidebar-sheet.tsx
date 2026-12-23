// The sidebar's phone menu (a Sheet). Loaded by sidebar.tsx after first paint or on the first tap of the menu button,
// so the dialog and focus-trap code stay out of the apps' first download.
import * as React from "react"

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/apps/shared/components/ui/sheet"

// The phone menu is a little wider than the desktop sidebar.
const SIDEBAR_WIDTH_MOBILE = "18rem"

export default function SidebarSheet({
  open,
  onOpenChange,
  side,
  dir,
  children,
  ...props
}: Omit<React.ComponentProps<"div">, "dir"> & {
  open: boolean
  onOpenChange: (open: boolean) => void
  side: "left" | "right"
  dir?: string | undefined
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange} {...props}>
      <SheetContent
        dir={dir}
        data-sidebar="sidebar"
        data-slot="sidebar"
        data-mobile="true"
        className="w-(--sidebar-width) bg-sidebar p-0 text-sidebar-foreground [&>button]:hidden"
        style={
          {
            "--sidebar-width": SIDEBAR_WIDTH_MOBILE,
          } as React.CSSProperties
        }
        side={side}
      >
        <SheetHeader className="sr-only">
          <SheetTitle>Sidebar</SheetTitle>
          <SheetDescription>Displays the mobile sidebar.</SheetDescription>
        </SheetHeader>
        <div className="flex h-full w-full flex-col">{children}</div>
      </SheetContent>
    </Sheet>
  )
}
