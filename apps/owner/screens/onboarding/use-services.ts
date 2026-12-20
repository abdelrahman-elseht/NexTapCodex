// Owns the services step's actions: ticking a card puts the service on the page at once (its name and a WhatsApp button that follows the
// main number) and asks the brand assistant for its wording in the background, which fills only what the owner has not written;
// unticking removes it; the owner's own cards and every edit go straight into the draft. Excludes the rules (services.ts) and the layout (steps/services.tsx).
import { useCallback, useState } from "react";
import type { ProfileModel, ProfileService } from "@/apps/owner/screens/live-editor/profile-model";
import { finishBrandCard } from "./api";
import { cardFor, customCard, finishBody, serviceById, serviceIdOf, withService, withWriting, withoutService } from "./services";
import type { BrandSuggestion, ServiceOption } from "./types";

type Options = { businessId: string; pageId: string; model: ProfileModel; suggestion: BrandSuggestion | null; update: (change: (model: ProfileModel) => ProfileModel) => void };

export function useServicesStep({ businessId, pageId, model, suggestion, update }: Options) {
  const [writing, setWriting] = useState<ReadonlySet<string>>(new Set());
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set());
  const mark = (set: React.Dispatch<React.SetStateAction<ReadonlySet<string>>>, id: string, on: boolean) =>
    set((current) => { const next = new Set(current); if (on) next.add(id); else next.delete(id); return next; });

  const tick = useCallback(async (option: ServiceOption) => {
    const id = serviceIdOf(option.id);
    if (serviceById(model, id)) { update((current) => withoutService(current, id)); mark(setFailed, id, false); return; }
    update((current) => withService(current, cardFor(option, current.language)));
    mark(setWriting, id, true); mark(setFailed, id, false);
    try {
      const written = await finishBrandCard(businessId, pageId, finishBody(model, suggestion, option.id, model.about?.heading ?? ""));
      if (written) update((current) => { const card = serviceById(current, id); return card ? withService(current, withWriting(card, written as ProfileService & { i18n?: unknown })) : current; });
      else mark(setFailed, id, true);
    } catch { mark(setFailed, id, true); } finally { mark(setWriting, id, false); }
  }, [businessId, pageId, model, suggestion, update]);

  /** Adds an empty card of the owner's own; returns its id. */
  const addCustom = useCallback((): string => {
    const card = customCard(model);
    update((current) => withService(current, card));
    return card.id;
  }, [model, update]);
  const change = useCallback((service: ProfileService) => update((current) => withService(current, service)), [update]);
  const remove = useCallback((id: string) => update((current) => withoutService(current, id)), [update]);
  return { writing, failed, tick, addCustom, change, remove };
}
