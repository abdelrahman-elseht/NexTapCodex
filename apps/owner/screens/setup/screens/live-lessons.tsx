// The rows under "You are live": piece O of docs/specs/ui-refactor/ONBOARDING.md adds the short lessons. Until then, the way to Help.
import { ChevronRight, CircleHelp } from "lucide-react";
import { Link } from "react-router-dom";
import { pathFor } from "@/apps/owner/ui";
import { setupCopy } from "../copy";
import { useSetup } from "../step";

export function LiveLessons() {
  const { businessId, pageId, locale } = useSetup();
  return (
    <Link to={pathFor(businessId, pageId, "help")} className="flex min-h-14 w-full items-center gap-3 border-b text-start">
      <CircleHelp aria-hidden="true" className="size-5" />
      <span className="flex-1 text-sm font-medium">{setupCopy(locale).live.lessons}</span>
      <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground rtl:rotate-180" />
    </Link>
  );
}
