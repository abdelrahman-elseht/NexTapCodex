// The "services" screen of the new setup (piece E of docs/specs/ui-refactor/ONBOARDING.md): what the café offers, as the
// cards of the page's Services part. It holds what both views share (the ticks, the wording on its way, the picture) and
// shows the list (services-list.tsx) or one card (service-view.tsx). The rules and words are services-data.ts.
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ProfileModel, ProfileService } from "@/apps/owner/screens/live-editor/profile-model";
import { customCard, withService, withoutService } from "../../onboarding/services";
import { useReading } from "../reading";
import { useSetup } from "../step";
import { usePageDrawing } from "./part-picture";
import { ServiceView } from "./service-view";
import { ideaCard, ideaRows, serviceRows, servicesCopy, inListOrder, pictureLanguage, type IdeaRow, type ServiceRow } from "./services-data";
import { ServicesList } from "./services-list";
import { useUnticked } from "./ticks";
import { useCardWording } from "./word-cards";

export type OpenCard = { id: string; side: "front" | "back"; /** A card of the owner's own, held here until it has a name. */ draft?: ProfileService | undefined };

export default function Screen() {
  const setup = useSetup();
  const { businessId, pageId, model, update, locale } = setup;
  const { suggestion } = useReading();
  const wording = useCardWording({ businessId, pageId, model, suggestion, update });
  const memory = useUnticked(pageId, "services");
  const [open, setOpen] = useState<OpenCard | null>(null);
  const [stash, setStash] = useState<Record<string, ProfileService>>({});
  const order = useRef<string[]>([]);
  const options = suggestion?.serviceOptions ?? [];
  const rows = serviceRows({ model, options, stash, off: memory.off, order: order.current });
  const ideas = ideaRows(rows, options, setup.draft.draft?.businessTypePresetId, locale);

  const keep = (card: ProfileService) => setStash((current) => ({ ...current, [card.id]: card }));
  const forget = (id: string) => setStash((current) => { const next = { ...current }; delete next[id]; return next; });
  /** Puts a card on the page: as it was when unticked here, else with the reader's words, else as it is. */
  function add(row: { id: string; card: ProfileService; option: ServiceRow["option"] }) {
    memory.mark(row.id, false);
    const kept = stash[row.id];
    forget(row.id);
    if (!kept && row.option) void wording.word([row.option]);
    else update((current) => withService(current, kept ?? row.card));
  }
  function toggle(row: ServiceRow) {
    if (!row.on) { add(row); return; }
    memory.mark(row.id, true);
    if (!row.pending) { keep(row.card); update((current) => withoutService(current, row.id)); }
  }
  function addIdea(idea: IdeaRow) {
    memory.mark(idea.id, false);
    if (idea.option) void wording.word([idea.option]);
    else if (idea.idea) update((current) => withService(current, ideaCard(idea.idea!, current.language)));
  }
  /** Continue: what came ticked goes on the page, its words asked for together. */
  function addPending() {
    const pending = rows.filter((row) => row.pending);
    if (!pending.length) return;
    void wording.word(pending.flatMap((row) => row.option ?? []));
    update((current) => ({ ...current, services: inListOrder(current.services, new Set(pending.map((row) => row.id)), order.current) }));
  }
  function openRow(row: ServiceRow, side: "front" | "back" = "front") {
    if (!model.services.some((service) => service.id === row.id)) add(row);
    setOpen({ id: row.id, side });
  }
  function addOwn() {
    const card = customCard(model);
    setOpen({ id: card.id, side: "front", draft: card });
  }

  // the card shown large: the open one, else the first ticked one with something on its back
  const opened = open ? model.services.find((service) => service.id === open.id) ?? open.draft ?? rows.find((row) => row.id === open.id)?.card : undefined;
  const ticked = rows.filter((row) => row.on);
  const first = (ticked.find((row) => row.card.price || row.card.points?.length) ?? ticked[0])?.card;
  const pictured = opened ?? first;
  const untitled = servicesCopy(locale).untitled;
  const previewModel = useMemo<ProfileModel>(() => ({ ...model, services: pictured ? [{ ...pictured, title: pictured.title || untitled }] : [], hiddenSections: [] }), [model, pictured, untitled]);
  const viewer = pictured ? pictureLanguage(pictured, model.language, locale) : locale;
  const { html, failed } = usePageDrawing({ model: previewModel, businessId, pageId, viewer });
  const picture = failed || !pictured ? null : html;

  // a card opens at its top; going back returns to where the list was
  const listAt = useRef(0);
  const inside = open !== null;
  useLayoutEffect(() => { window.scrollTo(0, inside ? 0 : listAt.current); }, [inside]);

  if (open) {
    return (
      <ServiceView key={open.id} open={open} html={picture} writing={wording.writing.has(open.id)}
        onSide={(side) => setOpen((current) => current && { ...current, side })}
        onDraft={(draft) => setOpen((current) => current && { ...current, draft })}
        onClose={() => setOpen(null)} />
    );
  }
  const remember = (then: () => void) => { listAt.current = window.scrollY; then(); };
  return (
    <ServicesList rows={rows} ideas={ideas} html={picture} hasPicture={Boolean(pictured) && !failed} writing={wording.writing}
      onToggle={toggle} onOpen={(row) => remember(() => openRow(row))} onIdea={addIdea} onOwn={() => remember(addOwn)} onContinue={addPending} />
  );
}
