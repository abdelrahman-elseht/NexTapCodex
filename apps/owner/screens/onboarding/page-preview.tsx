// Owns the two small previews the wizard shows in the page's template colours: the page header (cover, logo, name, tagline)
// and the page's buttons strip (book button, menu button, hours). Excludes the fields and the real page renderer.
import { siteTemplate } from "@/workers/phase1-foundation/src/domain/site-templates";

type Header = { templateId: string | null; name: string; tagline: string; logoUrl: string; coverUrl: string };

export function HeaderPreview({ templateId, name, tagline, logoUrl, coverUrl }: Header) {
  const { main, accent, page, muted } = siteTemplate(templateId).colors;
  return (
    <div data-testid="header-preview" className="overflow-hidden rounded-[14px] border" style={{ backgroundColor: page }}>
      <div className="h-[86px] w-full" style={{ backgroundColor: main, opacity: coverUrl ? 1 : 0.85 }}>
        {coverUrl && <img src={coverUrl} alt="" className="size-full object-cover" />}
      </div>
      <div className="-mt-[22px] flex items-end gap-2.5 px-3 pb-3">
        <span className="flex size-[52px] shrink-0 items-center justify-center overflow-hidden rounded-full border-[3px] text-xl font-bold" style={{ backgroundColor: accent, color: main, borderColor: page }}>
          {logoUrl ? <img src={logoUrl} alt="" className="size-full object-cover" /> : [...name][0] ?? ""}
        </span>
        <span className="grid min-w-0 gap-0.5 pt-5">
          <span className="truncate text-base font-bold" style={{ color: main }}>{name || "\u00a0"}</span>
          <span className="truncate text-xs" style={{ color: muted }}>{tagline || "\u00a0"}</span>
        </span>
      </div>
    </div>
  );
}

export function ButtonsPreview({ templateId, bookLabel, menuLabel, hoursLine }: { templateId: string | null; bookLabel: string; menuLabel: string; hoursLine: string }) {
  const { main, onMain, page, ink } = siteTemplate(templateId).colors;
  return (
    <div data-testid="buttons-preview" className="grid gap-2 rounded-[14px] border p-3" style={{ backgroundColor: page }}>
      <div className="flex gap-1.5">
        <span className="flex h-10 flex-1 items-center justify-center rounded-[10px] text-[13px] font-semibold" style={{ backgroundColor: main, color: onMain }}>{bookLabel}</span>
        <span className="flex h-10 flex-1 items-center justify-center rounded-[10px] border text-[13px]" style={{ borderColor: main, color: main }}>{menuLabel}</span>
      </div>
      <span className="text-xs" style={{ color: ink }}>{hoursLine}</span>
    </div>
  );
}
