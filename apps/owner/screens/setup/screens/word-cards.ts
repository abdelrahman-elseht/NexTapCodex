// Puts the services the reader offers on the page and asks for their words: today's setup's card, request body and filling
// rules (onboarding/services.ts), with up to three cards in one request, so ticking them all costs one wording, not one
// each. The suggestion's other name fills in where the wording brings none. Excludes which cards are asked for (services.tsx).
import { useCallback, useState } from "react";
import { ownerPost } from "@/apps/owner/api";
import type { ProfileModel, ProfileService } from "@/apps/owner/screens/live-editor/profile-model";
import { cardFor, serviceById, serviceIdOf, withService, withWriting } from "../../onboarding/services";
import type { BrandSuggestion, ServiceOption } from "../../onboarding/types";
import { withName, wordingBody } from "./services-data";
import { readChoice } from "./voice-pick";

/** The wording route takes this many cards at a time. */
const CARDS_A_REQUEST = 3;

type Written = { ok: boolean; profilePatch?: { services?: Array<ProfileService & { i18n?: unknown }> } };
type Options = { businessId: string; pageId: string; model: ProfileModel; suggestion: BrandSuggestion | null; update: (change: (model: ProfileModel) => ProfileModel) => void };

export function useCardWording({ businessId, pageId, model, suggestion, update }: Options) {
  const [writing, setWriting] = useState<ReadonlySet<string>>(new Set());

  const word = useCallback(async (wanted: readonly ServiceOption[]) => {
    const options = wanted.filter((option) => !serviceById(model, serviceIdOf(option.id)));
    if (!options.length) return;
    const ids = options.map((option) => serviceIdOf(option.id));
    const mark = (on: boolean) => setWriting((current) => { const next = new Set(current); for (const id of ids) if (on) next.add(id); else next.delete(id); return next; });
    update((current) => options.reduce((next, option) => withService(next, cardFor(option, next.language)), current));
    mark(true);
    try {
      for (let at = 0; at < options.length; at += CARDS_A_REQUEST) {
        const some = options.slice(at, at + CARDS_A_REQUEST);
        // the voice picked on the "voice" screen goes with the request: its tone, a second voice, the owner's own lines
        const body = { ...wordingBody(model, suggestion, some), ...readChoice(pageId).writing };
        const result = await ownerPost<Written>(businessId, pageId, "/onboarding/brand/finish", body);
        const written = result.ok ? result.profilePatch?.services ?? [] : [];
        update((current) => written.reduce((next, entry) => { const card = serviceById(next, entry.id); return card ? withService(next, withWriting(card, entry)) : next; }, current));
      }
    } catch { /* without the wording the cards keep their names; the owner writes the rest */ }
    finally {
      update((current) => options.reduce((next, option) => { const card = serviceById(next, serviceIdOf(option.id)); return card ? withService(next, withName(card, option, next.language)) : next; }, current));
      mark(false);
    }
  }, [businessId, pageId, model, suggestion, update]);

  return { writing, word };
}
