// Owns the editor control shared by staff and owner; the Worker owns validation and persistence.
import { useId } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./components/ui/select";
import {
  isQuickActionsPerRow, quickActionsPerRowOptions, resolveQuickActionsPerRow, type QuickActionsPerRow,
} from "@/workers/phase1-foundation/src/domain/profile-quick-actions";

export function QuickActionsSelect({ columns, locale, onChange, disabled }: {
  columns: unknown;
  locale: "en" | "ar";
  onChange: (columns: QuickActionsPerRow) => void;
  disabled?: boolean;
}) {
  const fieldId = useId();
  return <label htmlFor={fieldId} className="grid gap-1.5 text-sm font-medium">
    {locale === "ar" ? "الإجراءات السريعة لكل صف" : "Quick actions per row"}
    <Select value={String(resolveQuickActionsPerRow(columns))} disabled={disabled ?? false} onValueChange={(choice) => {
      const next = Number(choice);
      if (isQuickActionsPerRow(next)) onChange(next);
    }}>
      <SelectTrigger id={fieldId} className="w-full sm:w-36"><SelectValue /></SelectTrigger>
      <SelectContent>
        {quickActionsPerRowOptions.map((option) => <SelectItem key={option} value={String(option)}>{option}</SelectItem>)}
      </SelectContent>
    </Select>
  </label>;
}
