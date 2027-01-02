// Owns the app's own "Wi-Fi" address (from More and Home): the same screens the Pages route opens, with the page's draft
// read for the picture and for the revision a network save needs. Excludes those screens (wifi-screen.tsx).
import { useState } from "react";
import { ErrorState, LoadingState } from "@/apps/shared/data-state";
import type { ContextProps } from "@/apps/owner/types";
import type { Access } from "@/apps/owner/destinations";
import { TourButton } from "@/apps/owner/ui";
import { pick } from "../copy";
import { DoneReport } from "../editors/done-result";
import type { ProfileModel } from "../profile-model";
import { MayPublish } from "../question-screen/question-screen";
import { useProfileDraft } from "../use-profile-draft";
import { wifiWrites } from "./wifi-writes";
import { WifiScreen } from "./wifi-screen";

export default function WifiRoute({ businessId, pageId, locale, access = null }: ContextProps & { access?: Access }) {
  const draft = useProfileDraft({ businessId, pageId, locale, onDraftChanged: () => undefined });
  const [asking, setAsking] = useState(false);
  return (
    <div data-testid="owner-main" data-page="owner-wifi" className="relative -m-4 flex h-[calc(100dvh-var(--nx-bar,0px))] min-h-0 flex-col sm:-m-6 md:h-[calc(100dvh-3.5rem)]">
      {draft.loadError ? (
        <div className="flex flex-1 items-center justify-center p-4"><ErrorState error={{ code: "draft_load_failed", message: draft.loadError.message }} onRetry={() => void draft.reload()} /></div>
      ) : !draft.model ? (
        <div className="flex flex-1 items-center justify-center p-4"><LoadingState label={pick(locale, "Loading Wi-Fi", "جارٍ تحميل الواي فاي")} /></div>
      ) : (
        <MayPublish.Provider value={!access || access.has("page:publish")}>
        <WifiScreen ctx={{ businessId, pageId, locale, presetId: draft.draft?.businessTypePresetId ?? null }} model={draft.model as ProfileModel}
          writes={wifiWrites(draft, () => draft.model)} asking={asking} onAsk={() => setAsking(true)} onBackFromAsk={() => setAsking(false)}
          onSaved={() => undefined} corner={<TourButton />} askCorner={<TourButton sub="wifi-ask" />} />
        </MayPublish.Provider>
      )}
      <DoneReport />
    </div>
  );
}
