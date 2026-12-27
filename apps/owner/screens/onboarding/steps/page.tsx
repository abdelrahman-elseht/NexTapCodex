// Owns which screen of the saved `page` step is on screen (page-screens.ts): name and area (name-area.tsx), opening hours and About
// (hours.tsx) and the page style (style.tsx). Excludes saving and moving between them (use-onboarding.ts).
import type { PageScreen } from "../types";
import { HoursScreen, type HoursScreenProps } from "./hours";
import { NameAreaScreen, type NameAreaProps } from "./name-area";
import { StyleScreen, type StyleScreenProps } from "./style";

export type PageStepProps = { screen: PageScreen; name: NameAreaProps; hours: HoursScreenProps; style: StyleScreenProps };

export function PageStep({ screen, name, hours, style }: PageStepProps) {
  if (screen === "name") return <NameAreaScreen {...name} />;
  if (screen === "hours") return <HoursScreen {...hours} />;
  return <StyleScreen {...style} />;
}
