// Owns which conversation a button under a message the bot sent by itself opens (the daily report and the alerts). Such a button is not tied to
// the open request, so it works days later. Also the one line for a button of a conversation that is over. Excludes what the conversations do.
import { reply, type ActionContext } from "./chat";
import { extendFromData, pressExtend } from "./extend";
import { openOrdersFromData, pressOpenOrders } from "./hours";
import { noticeFromData } from "./notice-read";
import { pressNotice } from "./notice-settings";
import { offerChatText } from "./offer-chat-texts";
import type { SessionState } from "./session";

/** Null when the button is not one of these. */
export async function pressMessageButton(ctx: ActionContext, state: SessionState, data: string): Promise<SessionState | null> {
  // within the hour an old button stays silent: it is most often the second press of a yes that was just done
  if (state.forgotten && data.startsWith("p:")) { await reply(ctx, offerChatText.oldMessage); return state; }
  const notice = noticeFromData(data), open = openOrdersFromData(data), extend = extendFromData(data);
  return notice ? pressNotice(ctx, state, notice) : open ? pressOpenOrders(ctx, state, open) : extend ? pressExtend(ctx, state, extend) : null;
}
