// Owns the "Page presses" screen on its own route, for those who cannot reach it inside Sales: a page that takes no orders,
// or a member with "See analytics" and no page editing (workspace.tsx sends everyone else to Sales). The content is
// ../order-history/presses.tsx.
import { PressesContent, pressesCopy, usePresses } from "../order-history/presses";
import { labels, PageHeader } from "../ui";
import type { ContextProps } from "../types";

export default function Analytics(props: ContextProps) {
  const { locale } = props;
  const state = usePresses(props);
  // The tour says how presses are counted only where the plan counts them.
  const counted = state.requiredTier !== undefined ? {} : { help: "tour.stats.about" as const };
  return <div data-testid="owner-main" data-page="owner-analytics" className="mx-auto max-w-2xl">
    <PageHeader title={labels[locale].analytics} data-help={counted.help} description={pressesCopy[locale].under} />
    <PressesContent {...state} locale={locale} />
  </div>;
}
