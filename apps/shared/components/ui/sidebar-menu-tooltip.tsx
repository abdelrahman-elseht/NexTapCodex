// The collapsed desktop sidebar's item tooltip. Loaded only when the sidebar is collapsed (sidebar.tsx), so phones and
// the expanded sidebar never download the tooltip and positioning code.
import * as React from "react"

import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/apps/shared/components/ui/tooltip"

export default function SidebarMenuTooltip({
  trigger,
  tooltip,
}: {
  trigger: React.ReactElement
  tooltip: string | React.ComponentProps<typeof TooltipContent>
}) {
  const content = typeof tooltip === "string" ? { children: tooltip } : tooltip
  return (
    <Tooltip>
      <TooltipTrigger render={trigger} />
      <TooltipContent side="right" align="center" {...content} />
    </Tooltip>
  )
}
