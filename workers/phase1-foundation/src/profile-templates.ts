import {
  renderCartPage,
  renderCatalogPage,
  renderProfilePage,
  type BusinessProfileViewModel,
  type CatalogViewModel,
  type CartViewModel,
} from "./profile-ui/profile-renderer";

export interface ProfileTemplate {
  id: string;
  renderProfile(model: BusinessProfileViewModel): string;
  renderCatalog(model: CatalogViewModel): string;
  renderCart(model: CartViewModel): string;
}

const templates: Readonly<Record<string, ProfileTemplate>> = {
  "profile-default": {
    id: "profile-default",
    renderProfile: renderProfilePage,
    renderCatalog: renderCatalogPage,
    renderCart: renderCartPage,
  },
};

export function getProfileTemplate(templateId: string): ProfileTemplate | null {
  return templates[templateId] ?? null;
}
