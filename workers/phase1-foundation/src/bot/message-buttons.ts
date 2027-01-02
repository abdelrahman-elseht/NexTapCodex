// Owns which conversation a button under a message the bot sent by itself opens (the daily report and the alerts). Such a button is not tied to
// the open request, so it works days later. Excludes what the conversations do.
import type { ActionContext } from "./chat";
import { extendFromData, pressExtend } from "./extend";
import { openOrdersFromData, pressOpenOrders } from "./hours";
import { noticeFromData } from "./notice-read";
import { pressNotice } from "./notice-settings";
import type { SessionState } from "./session";

/** Null when the button is not one of these. */
export async function pressMessageButton(ctx: ActionContext, state: SessionState, data: string): Promise<SessionState | null> {
  const notice = noticeFromData(data), open = openOrdersFromData(data), extend = extendFromData(data);
  return notice ? pressNotice(ctx, state, notice) : open ? pressOpenOrders(ctx, state, open) : extend ? pressExtend(ctx, state, extend) : null;
}
