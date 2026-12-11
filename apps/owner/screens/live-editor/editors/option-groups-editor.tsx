// Owns the option-group form shared by the product and bundle editors: group names, choices typed and removed by tap, and the page-language text of each choice.
// Excludes saving (catalog-api.ts, offers-api.ts) and the rest of each form; the stored option shape is the catalog's (catalog-model.ts).
import type { Dispatch, KeyboardEvent, SetStateAction } from "react";
import { Input } from "@/apps/shared/components/ui/input";
import { Button } from "@/apps/shared/components/ui/button";
import { choiceLabel, type CatalogOption } from "@/apps/owner/screens/catalog/catalog-model";
import { pick, type Locale } from "../copy";
import { suggestCatalogTranslation } from "./catalog-translation";
import { Chips, Field } from "./controls";

/** An option group as the form edits it: page-language text only. */
export type OptionDraft = { id: string; name: string; otherName: string; values: Array<{ value: string; other: string }> };

export function optionDraftsFrom(options: CatalogOption[], locale: Locale): OptionDraft[] {
  return options.map((option) => ({
    id: option.id,
    name: option.title[locale] ?? "", otherName: option.title[locale === "en" ? "ar" : "en"] ?? "",
    values: option.values.map((value) => ({ value: choiceLabel(value, locale), other: choiceLabel(value, locale === "en" ? "ar" : "en") })).filter((value) => value.value),
  }));
}

/** Converts the form's option groups back to the stored shape; returns null when a group is incomplete. */
export function optionsFrom(drafts: OptionDraft[], locale: Locale): CatalogOption[] | null {
  const options: CatalogOption[] = [];
  for (const draft of drafts) {
    const name = draft.name.trim();
    if (!name && draft.values.length === 0) continue;
    if (!name || draft.values.length === 0) return null;
    const other = locale === "en" ? "ar" : "en";
    options.push({ id: draft.id, title: { [locale]: name, ...(draft.otherName.trim() ? { [other]: draft.otherName.trim() } : {}) }, values: draft.values.map(({ value, other: translated }) => ({ [locale]: value, ...(translated.trim() ? { [other]: translated.trim() } : {}) })) });
  }
  return options;
}

type Props = { locale: Locale; groups: OptionDraft[]; setGroups: Dispatch<SetStateAction<OptionDraft[]>> };

export function OptionGroupsEditor({ locale, groups, setGroups }: Props) {
  function updateOption(index: number, next: OptionDraft) {
    setGroups((current) => current.map((entry, position) => (position === index ? next : entry)));
  }

  function addChoice(index: number, event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    const value = event.currentTarget.value.trim();
    const group = groups[index];
    if (!group || !value) return;
    if (!group.values.some((entry) => entry.value === value) && group.values.length < 100) {
      const next = [...group.values, { value, other: "" }];
      updateOption(index, { ...group, values: next });
      void suggestCatalogTranslation(value, locale).then((other) => { if (!other) return; setGroups((current) => current.map((entry, position) => position === index ? { ...entry, values: entry.values.map((item, i) => i === next.length - 1 && !item.other ? { ...item, other } : item) } : entry)); });
    }
    event.currentTarget.value = "";
  }

  return (
    <div className="grid gap-3">
      <p className="text-sm font-medium">{pick(locale, "Options", "الخيارات")}</p>
      {groups.map((group, index) => (
        <div key={group.id} className="grid gap-3 rounded-lg border p-3">
          <Field id={`option-name-${index}`} label={pick(locale, "Option name", "اسم الخيار")}>
            <Input id={`option-name-${index}`} value={group.name} placeholder={pick(locale, "e.g. Milk", "مثال: الحليب")} onChange={(event) => { const value = event.target.value; updateOption(index, { ...group, name: value }); if (!group.otherName.trim()) void suggestCatalogTranslation(value, locale).then((otherName) => { if (otherName) setGroups((current) => current.map((entry, position) => position === index && !entry.otherName.trim() ? { ...entry, otherName } : entry)); }); }} className="min-h-11" />
            <Input aria-label={pick(locale, "Other language option name", "اسم الخيار باللغة الأخرى")} value={group.otherName} onChange={(event) => updateOption(index, { ...group, otherName: event.target.value })} className="mt-2 min-h-11" />
          </Field>
          <Field id={`option-choice-${index}`} label={pick(locale, "Choices", "الاختيارات")} hint={pick(locale, "Type a choice and press Enter. Tap a choice to remove it.", "اكتب اختيارًا واضغط Enter. اضغط على الاختيار لحذفه.")}>
            <Input id={`option-choice-${index}`} placeholder={pick(locale, "e.g. Oat", "مثال: شوفان")} onKeyDown={(event) => addChoice(index, event)} className="min-h-11" />
          </Field>
          {group.values.length > 0 && (
            <div className="grid gap-2">{group.values.map((value, valueIndex) => <div key={`${value.value}-${valueIndex}`} className="grid gap-2"><Input aria-label={pick(locale, "Choice", "الخيار")} value={value.value} onChange={(event) => updateOption(index, { ...group, values: group.values.map((entry, i) => i === valueIndex ? { ...entry, value: event.target.value } : entry) })} /><Input aria-label={pick(locale, "Choice in other language", "الخيار باللغة الأخرى")} value={value.other} onChange={(event) => updateOption(index, { ...group, values: group.values.map((entry, i) => i === valueIndex ? { ...entry, other: event.target.value } : entry) })} /></div>)}<Chips label={pick(locale, "Remove choices", "حذف الاختيارات")} selected={group.values.map((entry) => entry.value)} options={group.values.map((entry) => ({ value: entry.value, label: entry.value }))} onToggle={(value) => updateOption(index, { ...group, values: group.values.filter((entry) => entry.value !== value) })} /></div>
          )}
          <Button type="button" variant="ghost" className="justify-self-start" onClick={() => setGroups((current) => current.filter((_, position) => position !== index))}>
            {pick(locale, "Remove option", "حذف الخيار")}
          </Button>
        </div>
      ))}
      <Button type="button" variant="outline" className="min-h-11 justify-self-start" onClick={() => setGroups((current) => [...current, { id: crypto.randomUUID(), name: "", otherName: "", values: [] }])}>
        {pick(locale, "+ Add option", "+ إضافة خيار")}
      </Button>
    </div>
  );
}
