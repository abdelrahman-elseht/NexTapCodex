// The action palette's dialog body (cmdk search list). Loaded on first open by action-palette.tsx so it is not in the
// apps' first download.
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/apps/shared/components/ui/command";
import { useLocale } from "./locale";
import type { PaletteAction } from "./action-palette";

export default function ActionPaletteDialog({
  actions,
  open,
  onOpenChange,
  onActionDone,
}: {
  actions: readonly PaletteAction[];
  open: boolean;
  /** The dialog's own close (Escape, outside press). */
  onOpenChange: (next: boolean) => void;
  /** Closes after an action ran, without moving focus back to the opener. */
  onActionDone: () => void;
}) {
  const ar = useLocale() === "ar";
  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChange}
      title={ar ? "قائمة الإجراءات" : "Actions"}
      description={ar ? "ابحث عن إجراء لتشغيله." : "Search for an action to run."}
    >
      <Command>
        <CommandInput
          placeholder={ar ? "ابحث عن إجراء…" : "Find an action…"}
          aria-label={ar ? "البحث عن إجراء" : "Find an action"}
        />
        <CommandList label={ar ? "الإجراءات المقترحة" : "Suggested actions"}>
          <CommandEmpty>
            {ar ? "لا توجد إجراءات مطابقة." : "No matching actions."}
          </CommandEmpty>
          {[...new Set(actions.map((action) => action.group))].map((group) => (
            <CommandGroup key={group} heading={group}>
              {actions
                .filter((action) => action.group === group)
                .map((action) => (
                  <CommandItem
                    key={action.id}
                    value={action.label}
                    onSelect={() => {
                      action.onSelect();
                      onActionDone();
                    }}
                  >
                    {action.icon}
                    <span>{action.label}</span>
                    {action.shortcut && (
                      <kbd className="ms-auto text-xs text-muted-foreground">
                        {action.shortcut}
                      </kbd>
                    )}
                  </CommandItem>
                ))}
            </CommandGroup>
          ))}
        </CommandList>
      </Command>
    </CommandDialog>
  );
}
