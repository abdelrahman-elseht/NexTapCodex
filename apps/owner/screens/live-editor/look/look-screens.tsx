// Owns which "Page style and words" screen is open, and what they share: saving by itself with Undo, which stays offered as
// the owner moves between them. Excludes each screen.
import { lazy, Suspense, type ReactNode } from "react";
import { LoadingState } from "@/apps/shared/data-state";
import { pick } from "../copy";
import type { EditorContext } from "../editors/photo-picker";
import type { PageView } from "../home/page-view";
import type { ProfileModel } from "../profile-model";
import type { BarOptions } from "./frame";
import { LanguageScreen } from "./language-screen";
import { LookHome } from "./look-home";
import { MessagesScreen } from "./messages-screen";
import { useSavedChange, type Update } from "./use-saved-change";
import type { StyleChoice } from "./use-style-choice";
import { WordsScreen } from "./words-screen";
import { ZoneScreen } from "./zone-screen";

const PageStyleScreen = lazy(() => import("./style-screen"));

export const LOOK_VIEWS = ["look", "style", "language", "words", "messages", "zone"] as const;
export type LookView = (typeof LOOK_VIEWS)[number];
export const isLookView = (view: string): view is LookView => (LOOK_VIEWS as readonly string[]).includes(view);

export function LookScreens({ view, ctx, model, update, choice, onView, publishShown, troubled, bar, onSaved, onChosen, onProducts }: {
  view: LookView; ctx: EditorContext; model: ProfileModel; update: Update; choice: StyleChoice;
  onView: (view: PageView | "back") => void; publishShown: boolean; troubled: boolean; bar: (options: BarOptions) => ReactNode;
  /** Names what was saved last, for the line above Publish. */
  onSaved: (what: string) => void;
  onChosen: () => void;
  onProducts?: (() => void) | undefined;
}) {
  const saved = useSavedChange(model, update, onSaved);
  const props = { ctx, model, saved, publishShown, troubled, bar, onBack: () => onView("back") };
  const onSee = () => onView("see");
  if (view === "style") {
    return (
      <Suspense fallback={<div className="grid h-full place-content-center"><LoadingState label={pick(ctx.locale, "Loading", "جارٍ التحميل")} /></div>}>
        <PageStyleScreen ctx={ctx} model={model} choice={choice} onBack={props.onBack} onChosen={onChosen} />
      </Suspense>
    );
  }
  if (view === "language") return <LanguageScreen {...props} onSee={onSee} onProducts={onProducts} />;
  if (view === "words") return <WordsScreen {...props} onSee={onSee} />;
  if (view === "messages") return <MessagesScreen {...props} onSee={onSee} />;
  if (view === "zone") return <ZoneScreen {...props} onSee={onSee} />;
  return <LookHome {...props} choice={choice} onView={onView} />;
}
