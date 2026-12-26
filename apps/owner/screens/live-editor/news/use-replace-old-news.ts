// "One news at a time": once a change to the page's own news is published, a news with an end that was on show before the
// change is ended, so guests see the new words at once and the old ones do not return. Lives with the live editor, so a
// Publish from any of its screens counts. Ending needs Planned changes and Publish changes; without them nothing is done.
import { useEffect, useRef, useState } from "react";
import type { ProfileModel } from "../profile-model";
import { publishUnconfirmed } from "@/apps/owner/publish-feedback";
import { endNews } from "./news-api";
import { forgetNewsChange, newsChangedAt } from "./standing";
import type { EditorContext } from "../editors/photo-picker";

export type OldNews = {
  ending: boolean;
  /** The old news could not be ended and may still be on the page. */
  failed: boolean;
  /** It failed with no answer from NexTap. */
  offline?: boolean;
  /** Goes up each time ending was tried, so the news screen reads the planned changes again. */
  tried: number;
  retry: () => void;
};

export function useReplaceOldNews({ ctx, model, unpublished, published, allowed }: {
  ctx: EditorContext;
  model: ProfileModel | null;
  unpublished: boolean;
  /** A Publish from this editor just succeeded. */
  published: boolean;
  allowed: boolean;
}): OldNews {
  const [state, setState] = useState({ ending: false, failed: false, offline: false, tried: 0 });
  const latest = useRef({ model, unpublished });
  latest.current = { model, unpublished };
  const busy = useRef(false);

  async function replace() {
    const { model: page, unpublished: waiting } = latest.current;
    // A change still waiting for Publish is replaced when it is published.
    if (!page || waiting || busy.current) return;
    const changedAt = newsChangedAt(ctx.pageId, page);
    if (!changedAt || !allowed) return forgetNewsChange(ctx.pageId);
    busy.current = true;
    setState((now) => ({ ...now, ending: true, failed: false }));
    let failed = false, offline = false;
    try {
      await endNews(ctx, { startedBy: changedAt });
      forgetNewsChange(ctx.pageId);
    } catch (error) {
      failed = true;
      offline = publishUnconfirmed(error);
    }
    busy.current = false;
    setState((now) => ({ ending: false, failed, offline, tried: now.tried + 1 }));
  }

  // After a Publish here, and once when the page is opened already published (the app was closed in between).
  // Two effects: an edit turns `published` off again, and that must not count as "opened already published".
  const loaded = model !== null;
  useEffect(() => { if (published) void replace(); }, [published]);
  useEffect(() => { if (loaded) void replace(); }, [loaded]);

  return { ...state, retry: () => void replace() };
}
