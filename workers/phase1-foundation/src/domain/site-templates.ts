// Owns the guest site's 16 owner-approved visual templates and their copied font metadata.
// Converted from docs/mockups/guest-templates/data/templates-v2.json; rendering lives in profile-ui/site/site-template.ts.
// The template data itself is in site-templates-data-1.ts (templates 1 to 8) and site-templates-data-2.ts (9 to 16).
import { siteTemplatesPart1 } from "./site-templates-data-1";
import { siteTemplatesPart2 } from "./site-templates-data-2";
export type SiteTemplateGroup = "calm" | "bold" | "street" | "bright";
export interface SiteTemplate { id:string; group:SiteTemplateGroup; nameEn:string; nameAr:string; colors:{main:string;onMain:string;page:string;accent:string;ink:string;muted:string}; tokens:Record<string,string>; touches:Record<string,string|number>; latin:{file:string;sizeAdjust:number;ascent?:number;descent?:number}|null; arabic:{file:string;sizeAdjust:number}|null; contrast:Record<string,number>; }
export const siteTemplates: SiteTemplate[] = [...siteTemplatesPart1, ...siteTemplatesPart2];
const classic = siteTemplates.find((item) => item.id === "classic")!;
export function siteTemplate(id?:string|null):SiteTemplate { return siteTemplates.find((item)=>item.id===id) ?? classic; }
