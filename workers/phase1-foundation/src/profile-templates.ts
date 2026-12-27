// Owns profile template selection and renderer dispatch; excludes page model construction and persistence.
import type { BusinessProfileViewModel } from "./profile-ui/profile-view-model";
import { renderSitePage } from "./profile-ui/site/render-site-page";
import type { PublishedCatalog } from "./domain/catalog";

export interface ProfileTemplate {
  id: string;
  renderProfile(model: BusinessProfileViewModel, options?: { editor?: boolean; catalog?: PublishedCatalog | null; publicPageSlug?: string | null; pageUrl?: string | null; version?: boolean; siteTemplateId?: string | null; asGuests?: boolean }): string;
}

const templates: Readonly<Record<string, ProfileTemplate>> = {
  "profile-default": {
    id: "profile-default",
    renderProfile: (model, options) => renderSitePage(model, options),
  },
};

export function getProfileTemplate(templateId: string): ProfileTemplate | null {
  return templates[templateId] ?? null;
}
