// Owns the social link editor: choose a platform from icon chips, then paste the profile link.
// Excludes add and delete (dialog footer) and URL rules (validation.ts). Platform icons are the bundled profile-assets files.
import { Input } from "@/apps/shared/components/ui/input";
import { pick, type Locale } from "../copy";
import { replaceItem } from "../model-updates";
import type { ProfileLink } from "../profile-model";
import { Field, Segmented } from "./controls";
import type { EditorProps } from "./types";

export const SOCIAL_PLATFORMS = [
  { value: "instagram", label: "Instagram", icon: "/profile-assets/site/assets/icon-instagram.svg", placeholder: "https://instagram.com/your-page" },
  { value: "facebook", label: "Facebook", icon: "/profile-assets/site/assets/icon-facebook.svg", placeholder: "https://facebook.com/your-page" },
  { value: "tiktok", label: "TikTok", icon: "/profile-assets/site/assets/icon-tiktok.svg", placeholder: "https://tiktok.com/@your-page" },
  { value: "other", label: "", icon: undefined, placeholder: "https://" },
] as const;

type PlatformValue = (typeof SOCIAL_PLATFORMS)[number]["value"];

/** Maps a saved link back to a platform chip so existing links open with the right chip selected. */
export function platformOf(link: ProfileLink): PlatformValue {
  const known = SOCIAL_PLATFORMS.find((platform) => platform.icon && platform.icon === link.icon);
  if (known) return known.value;
  const byLabel = SOCIAL_PLATFORMS.find((platform) => platform.label && platform.label.toUpperCase() === link.label.toUpperCase());
  return byLabel?.value ?? "other";
}

function platformLabel(locale: Locale, value: PlatformValue): string {
  return value === "other" ? pick(locale, "Other", "أخرى") : SOCIAL_PLATFORMS.find((platform) => platform.value === value)!.label;
}

export function SocialEditor({ ctx, model, index, onChange }: EditorProps) {
  const { locale } = ctx;
  const link = index === null ? undefined : model.socialLinks[index];
  if (index === null || !link) return null;
  const platform = platformOf(link);
  const chosen = SOCIAL_PLATFORMS.find((entry) => entry.value === platform)!;
  const patch = (next: Partial<ProfileLink>) => onChange(replaceItem(model, "social-links", index, { ...link, ...next }));
  return (
    <div className="grid gap-5">
      <div className="grid gap-2">
        <span className="text-sm font-medium">{pick(locale, "Platform", "المنصة")}</span>
        <Segmented<PlatformValue>
          label={pick(locale, "Platform", "المنصة")}
          value={platform}
          options={SOCIAL_PLATFORMS.map((entry) => ({
            value: entry.value,
            label: platformLabel(locale, entry.value),
            icon: entry.icon,
          }))}
          onChange={(next) => {
            const target = SOCIAL_PLATFORMS.find((entry) => entry.value === next)!;
            patch({ icon: target.icon, label: target.label || link.label });
          }}
        />
      </div>
      {platform === "other" && (
        <Field id="social-other-label" label={pick(locale, "Name shown to customers", "الاسم الذي يراه العملاء")}>
          <Input id="social-other-label" className="h-11 text-base" value={link.label} onChange={(event) => patch({ label: event.target.value })} />
        </Field>
      )}
      <Field id="social-handle" label={pick(locale, "Handle (optional)", "اسم الحساب (اختياري)")} hint={pick(locale, "Shown on the tile, for example @yourpage. Up to 60 characters.", "يظهر على البطاقة، مثل @yourpage. حتى 60 حرفاً.")}>
        <Input id="social-handle" className="h-11 text-base" maxLength={60} autoComplete="off" value={link.handle ?? ""} onChange={(event) => patch({ handle: event.target.value })} />
      </Field>
      <Field id="social-link" label={pick(locale, "Paste your link", "الصق الرابط")} hint={pick(locale, "Copy it from the app or browser and paste it here.", "انسخه من التطبيق أو المتصفح والصقه هنا.")}>
        <Input
          id="social-link"
          type="url"
          inputMode="url"
          dir="ltr"
          autoComplete="off"
          className="h-11 text-base"
          placeholder={chosen.placeholder}
          value={link.href}
          onChange={(event) => patch({ href: event.target.value })}
        />
      </Field>
    </div>
  );
}
