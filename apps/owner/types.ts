import type { OwnerScheduleKind } from "./schedule-editor";
// Shared owner route and API types.
export type Section = {
  kind: string;
  position: number;
  enabled: boolean;
  content: unknown;
};
export type Draft = {
  pageId: string;
  /** The page's business type (profile-presentation.ts); absent on older responses. */
  businessTypePresetId?: string | null;
  draftRevision: number;
  direction: "ltr" | "rtl";
  sections: Section[];
  /** The live publication's version; null before the first publish. */
  publishedRevision?: number | null;
  /** Saved changes (or a page never published) that customers do not see yet; absent from an older Worker. */
  unpublishedChanges?: boolean;
  /** The page's own news as last published; null when it had none, absent before the first publish or from an older Worker. */
  publishedUpdate?: unknown;
  /** The café's time zone, which times on the page run on. */
  timezone?: string;
};
export type Lead = {
  id: string;
  formId?: string;
  values: Record<string, string>;
  createdAt: string;
  expiresAt: string;
};
export type Schedule = {
  /** Listed schedules only: guests see it on the live page now. */
  onPage?: boolean;
  id: string;
  kind: OwnerScheduleKind;
  pageId: string;
  state: string;
  revision: number;
  generation: number;
  timezone: string;
  allDay: boolean;
  localStart: string | null;
  localEnd: string | null;
  selectedUtcOffset: string | null;
  startsAtUtc: string | null;
  endsAtUtc: string | null;
  draft: unknown;
};

export type DiscoveryPage = {
  pageId: string;
  pageKind: string;
  /** True when the pager runs on this page: every branch, or the main page while the business has no branches. */
  operatesInStore?: boolean;
  /** A team member's grants on this page (absent for the owner). */
  capabilities?: string[];
  title: string;
  slug: string;
  /** Where the page's public profile opens (a path when local); null or absent: no public address. */
  url?: string | null;
  /** The page's business type (restaurant, pharmacy, ...), for the staff phone list. */
  businessTypePresetId?: string | null;
};
export type DiscoveryBusiness = {
  businessId: string;
  name: string;
  membershipKind: "owner" | "staff";
  fences?: { grantRevision: number; serviceRevision: number; pageGrantRevisions?: Record<string, number> };
  pages: DiscoveryPage[];
};


/** Who is signed in here, from `/owner/discovery`. `name` is what they typed about themselves, if anything. */
export type Me = { name: string | null; email: string };

export type ContextProps = { businessId: string; pageId: string; locale: "en" | "ar" };
