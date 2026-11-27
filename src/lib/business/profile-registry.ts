import { templateValues, type TemplateValue } from "./content";

export type ProfileTemplateId = TemplateValue;

export type ProfileTemplate = {
  id: ProfileTemplateId;
  label: string;
  description: string;
  layout: {
    emphasis: "menu" | "services" | "identity" | "products";
    sectionOrder: readonly string[];
    density: "compact" | "balanced";
  };
  recommendedPaletteIds: readonly ProfilePaletteId[];
};

export type ProfilePaletteId = "olive-ink" | "terracotta" | "harbor" | "berry";

export type ProfilePalette = {
  id: ProfilePaletteId;
  label: string;
  tokens: {
    background: string;
    surface: string;
    text: string;
    mutedText: string;
    accent: string;
    accentText: string;
    border: string;
  };
};

export const profileTemplateIds = templateValues;

export function isProfileTemplateId(id: string): id is ProfileTemplateId {
  return (profileTemplateIds as readonly string[]).includes(id);
}

export const profileTemplates: readonly ProfileTemplate[] = [
  {
    id: "cafe",
    label: "Cafe",
    description: "A welcoming profile centered on visits, hours, and social links.",
    layout: { emphasis: "identity", sectionOrder: ["hero", "quick_actions", "hours", "contact", "social", "payments"], density: "balanced" },
    recommendedPaletteIds: ["olive-ink", "terracotta", "berry"],
  },
  {
    id: "restaurant",
    label: "Restaurant",
    description: "A menu-led profile with ordering, location, and opening hours close at hand.",
    layout: { emphasis: "menu", sectionOrder: ["hero", "quick_actions", "services", "hours", "contact", "social"], density: "compact" },
    recommendedPaletteIds: ["terracotta", "olive-ink", "harbor"],
  },
  {
    id: "salon",
    label: "Salon and Beauty",
    description: "A service-led profile for booking, contact, and social proof.",
    layout: { emphasis: "services", sectionOrder: ["hero", "quick_actions", "services", "reviews", "contact", "social"], density: "balanced" },
    recommendedPaletteIds: ["berry", "olive-ink", "terracotta"],
  },
  {
    id: "professional",
    label: "Professional",
    description: "A versatile profile that puts identity, contact, and useful links first.",
    layout: { emphasis: "identity", sectionOrder: ["hero", "quick_actions", "about", "contact", "links", "social"], density: "balanced" },
    recommendedPaletteIds: ["harbor", "olive-ink", "berry"],
  },
  {
    id: "retail",
    label: "Retail",
    description: "A product-led profile for shop details, contact, and customer links.",
    layout: { emphasis: "products", sectionOrder: ["hero", "quick_actions", "services", "about", "contact", "links"], density: "compact" },
    recommendedPaletteIds: ["olive-ink", "terracotta", "harbor"],
  },
];

export const defaultProfileTemplateId: ProfileTemplateId = "professional";

export const profilePalettes = [
  {
    id: "olive-ink",
    label: "Olive and Ink",
    tokens: { background: "#FFFFFF", surface: "#F4F7F3", text: "#1B261E", mutedText: "#46564A", accent: "#176B52", accentText: "#FFFFFF", border: "#C6D4C9" },
  },
  {
    id: "terracotta",
    label: "Terracotta",
    tokens: { background: "#FFFCFA", surface: "#F8EEE9", text: "#2B201D", mutedText: "#5A4540", accent: "#913A2A", accentText: "#FFFFFF", border: "#DDC8BF" },
  },
  {
    id: "harbor",
    label: "Harbor",
    tokens: { background: "#FFFFFF", surface: "#EFF4F7", text: "#17232B", mutedText: "#435661", accent: "#24566F", accentText: "#FFFFFF", border: "#C5D3DA" },
  },
  {
    id: "berry",
    label: "Berry",
    tokens: { background: "#FFFCFD", surface: "#F7EEF2", text: "#2B1C25", mutedText: "#59444F", accent: "#812C50", accentText: "#FFFFFF", border: "#DDC4D0" },
  },
] as const satisfies readonly ProfilePalette[];

export const defaultProfilePaletteId: ProfilePaletteId = "olive-ink";

export function isProfilePaletteId(id: string): id is ProfilePaletteId {
  return (profilePalettes as readonly ProfilePalette[]).some(palette => palette.id === id);
}

export function getProfileTemplate(id: string): ProfileTemplate | undefined {
  return profileTemplates.find(template => template.id === id);
}

export function getProfilePalette(id: string): ProfilePalette | undefined {
  return profilePalettes.find(palette => palette.id === id);
}

export function contrastRatio(firstColor: string, secondColor: string): number {
  const firstLuminance = relativeLuminance(firstColor);
  const secondLuminance = relativeLuminance(secondColor);
  const lighter = Math.max(firstLuminance, secondLuminance);
  const darker = Math.min(firstLuminance, secondLuminance);
  return (lighter + 0.05) / (darker + 0.05);
}

function relativeLuminance(color: string): number {
  const channels = color.match(/^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i);
  if (!channels) throw new Error(`Expected a six-digit hex color, received ${color}.`);
  const rgb = channels.slice(1).map(channel => parseInt(channel, 16) / 255);
  const linear = rgb.map(channel => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
}
