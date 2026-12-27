// The "place" screen of the new setup (piece F of docs/specs/ui-refactor/ONBOARDING.md): "Show people your place". The
// real About part with a pencil, the gallery's photos (several at once) and what customers say. Everything is the page's
// own, saved with the draft. The parts are place-about.tsx, place-photos.tsx and place-reviews.tsx.
import { pick } from "@/apps/owner/screens/live-editor/copy";
import { useSetup, useStepFrame } from "../step";
import { PlaceAbout } from "./place-about";
import { PlacePhotos } from "./place-photos";
import { PlaceReviews } from "./place-reviews";

export default function Screen() {
  const { locale } = useSetup();
  // everything here is on the page as soon as it is written: Continue only moves on
  useStepFrame({});
  return (
    <>
      <h1 className="text-2xl font-bold tracking-tight">{pick(locale, "Show people your place", "عرّف العملاء بمكانك")}</h1>
      <PlaceAbout />
      <PlacePhotos />
      <PlaceReviews />
    </>
  );
}
