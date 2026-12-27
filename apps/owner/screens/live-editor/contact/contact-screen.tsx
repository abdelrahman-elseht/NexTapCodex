// Owns which of the four contact screens a view is, and which part of the page each one edits. The Pages screen
// (../live-editor-screen.tsx) only asks these and draws `ContactScreen`.
import type { ReactNode } from "react";
import type { EditorContext } from "../editors/photo-picker";
import type { ProfileModel } from "../profile-model";
import { NumbersScreen, type BarProps } from "./numbers-screen";
import { PageBottomScreen } from "./page-bottom-screen";
import { SavedContactScreen } from "./saved-contact-screen";
import type { Change } from "./use-contact-save";

export const CONTACT_VIEWS = ["contact", "payments", "saved-contact", "page-bottom"] as const;
export type ContactView = (typeof CONTACT_VIEWS)[number];

export const isContactView = (view: string): view is ContactView => (CONTACT_VIEWS as readonly string[]).includes(view);

const VIEWS: Record<string, ContactView> = {
  "contact-actions": "contact", "social-links": "contact", "add-contact": "saved-contact", "payment-options": "payments", "profile-footer": "page-bottom",
};
/** The screen a part of the page is changed on, or null when it has none here. */
export const contactViewOf = (section: string): ContactView | null => VIEWS[section] ?? null;

/** The part a screen's saves count as, for "… saved." above Publish. */
const SECTIONS: Record<ContactView, string> = { contact: "contact-actions", payments: "payment-options", "saved-contact": "add-contact", "page-bottom": "profile-footer" };

export function ContactScreen({ view, ctx, model, update, onSaved, onBack, onView, publishShown, bar, startAdding, onFooterLogo }: {
  view: ContactView;
  ctx: EditorContext;
  model: ProfileModel;
  update: (change: Change) => Promise<boolean>;
  onSaved: (section: string) => void;
  onBack: () => void;
  onView: (view: ContactView) => void;
  publishShown: boolean;
  bar: (saved: BarProps) => ReactNode;
  /** The owner pressed "+ Add" on the page. */
  startAdding?: boolean | undefined;
  onFooterLogo: () => void;
}) {
  const shared = { locale: ctx.locale, model, update, onSaved: () => onSaved(SECTIONS[view]), onBack, publishShown, bar };
  if (view === "saved-contact") return <SavedContactScreen {...shared} ctx={ctx} onLinks={() => onView("contact")} />;
  if (view === "page-bottom") return <PageBottomScreen {...shared} ctx={ctx} onFooterLogo={onFooterLogo} />;
  return <NumbersScreen key={view} {...shared} payments={view === "payments"} startAdding={startAdding} onPayments={() => onView("payments")} />;
}
