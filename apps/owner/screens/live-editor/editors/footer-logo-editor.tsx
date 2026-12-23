// Owns the footer logo editor: one photo for the page footer. Excludes the hero logo (hero-editor.tsx) and saving (the screen commits the profile model).
import { pick } from "../copy";
import type { ProfileModel } from "../profile-model";
import { PhotoPicker } from "./photo-picker";
import type { EditorProps } from "./types";

export function FooterLogoEditor({ ctx, model, onChange }: EditorProps) {
  const { locale } = ctx;
  const logo = model.footerLogo;
  return (
    <PhotoPicker
      ctx={ctx}
      slot="logo"
      label={pick(locale, "Footer logo", "شعار التذييل")}
      alt={model.businessName}
      image={logo?.src || logo?.mediaAssetId ? logo : null}
      onChange={(next) => onChange({ ...model, footerLogo: next } as ProfileModel)}
    />
  );
}
