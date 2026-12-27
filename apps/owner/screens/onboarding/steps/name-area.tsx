// Owns the page step's first screen: the top of the owner's real page, large (logo, full name, cover), and the name (Arabic and English)
// and area as rows that open in place, one at a time. A closed row says what it holds and whether it is from the photos, not sure (in red)
// or still to fill; an empty name starts open. Excludes saving (use-onboarding.ts) and the other screens (hours.tsx, style.tsx).
import { useState } from "react";
import type { ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import type { DrawOptions } from "../browser-preview";
import type { OnboardingCopy } from "../copy";
import { FieldRow } from "../field-row";
import { statusOf } from "../fields";
import { OpenRow, type RowTone } from "../open-row";
import { pageSrc, ScaledSiteFrame, type FrameTarget } from "../site-frame";
import type { FieldStatuses, TextFieldKey } from "../types";

/** The page's brand bar and hero: 66 px and 394 px of the 390 px wide page. */
const HERO_HEIGHT = 470;

export type NameAreaProps = {
  t: OnboardingCopy; model: ProfileModel; values: Record<TextFieldKey, string>; fields: FieldStatuses; aiFilled: ReadonlySet<TextFieldKey>; personName: string; foundByAi: boolean;
  templateId: string | null; target: FrameTarget; nonce: number; ready: boolean; /** Draws the page in the browser (browser-preview.ts); null: the frames load the Worker's preview. */ draw?: ((options?: DrawOptions) => string | null) | null; /** The browser drawing is still loading (site-frame.tsx `waiting`). */ waiting?: boolean;
  onEdit: (key: TextFieldKey, value: string) => void; onConfirm: (key: TextFieldKey) => void;
};

export function NameAreaScreen({ t, model, values, fields, aiFilled, personName, foundByAi, templateId, target, nonce, ready, draw = null, waiting = false, onEdit, onConfirm }: NameAreaProps) {
  const [open, setOpen] = useState<"name" | "area" | null>(() => (model.businessName.trim() ? null : "name"));
  const rows = [{ id: "name", keys: ["nameAr", "nameEn"] }, { id: "area", keys: ["area"] }] as const;
  /** What a closed row says about its fields: a red one first, then a missing one, then where the text came from. */
  const state = (keys: readonly TextFieldKey[]): { note: string; tone: RowTone; status: string } => {
    if (keys.some((key) => statusOf(fields, key) === "unsure")) return { note: t.page.tags.unsure, tone: "unsure", status: "unsure" };
    const empty = keys.filter((key) => statusOf(fields, key) === "empty");
    if (empty.length === keys.length) return { note: t.page.tags.empty, tone: "empty", status: "empty" };
    const found = keys.some((key) => aiFilled.has(key)) ? t.page.tags.ok : "";
    const missing = empty[0] ? `${t.page.fields[empty[0] as "nameAr" | "nameEn" | "area"]}: ${t.page.tags.empty}` : "";
    return { note: [found, missing].filter(Boolean).join(" · "), tone: "quiet", status: "ok" };
  };
  return (
    <div className="grid gap-2">
      <h1 className="text-xl font-semibold leading-snug">{foundByAi ? t.page.found : t.page.plain(personName)}</h1>
      <figure className="mx-auto w-full max-w-[300px]" data-testid="hero-preview">
        <div className="overflow-hidden rounded-xl border">
          {ready
            ? <ScaledSiteFrame src={pageSrc(target, { template: templateId, nonce })} draw={draw ? () => draw({ template: templateId }) : null} waiting={waiting} title={t.page.preview} loadingLabel={t.styles.loading} retryLabel={t.styles.failed} height={HERO_HEIGHT} />
            : <p role="status" className="p-4 text-sm text-muted-foreground">{t.styles.loading}</p>}
        </div>
        <figcaption className="sr-only">{t.page.preview}</figcaption>
      </figure>
      <div className="grid">
        {rows.map((row, index) => {
          const { note, tone, status } = state(row.keys);
          const filled = row.keys.map((key) => values[key]).filter(Boolean);
          const found = row.keys.some((key) => aiFilled.has(key));
          return (
            <div key={row.id} className={found ? "ob-fill" : ""} style={found ? ({ "--ob-i": index } as React.CSSProperties) : undefined}>
              <OpenRow label={t.page.rows[row.id]} note={note} tone={tone} open={open === row.id} onToggle={() => setOpen(open === row.id ? null : row.id)} data={{ "data-row": row.id, "data-field-status": status }}
                summary={filled.map((value, position) => <span key={position}>{position > 0 && " · "}<bdi>{value}</bdi></span>)}>
                {row.keys.map((key) => (
                  <FieldRow key={key} id={`ob-${key}`} label={t.page.fields[key]} value={values[key]} status={statusOf(fields, key)} tags={t.page.tags} plainTag
                    fromPhotos={aiFilled.has(key)} confirmLabel={t.confirmField} onChange={(value) => onEdit(key, value)} onConfirm={() => onConfirm(key)} />
                ))}
              </OpenRow>
            </div>
          );
        })}
      </div>
    </div>
  );
}
