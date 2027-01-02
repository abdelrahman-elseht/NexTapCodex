// Owns the bot's short conversation state per business: the request being built, the buttons on screen (by index, so
// callback data stays short and an old button is refused), voice misses in a row and requests waiting their turn.
import type { D1Database } from "@cloudflare/workers-types";
import type { DealWhen } from "../domain/order-deal-edit";
import type { OfferIdea } from "../domain/offer-ideas";
import type { OrderStopType, StopDuration } from "../domain/order-stops";
import type { BotPerson } from "./links";
import type { Intent } from "./questions";
import type { NewItemDraft } from "./models";
import type { NoticeKind } from "./notices";
import type { SpecialDraft } from "./special-menu-draft";

export const SESSION_IDLE_MS = 60 * 60_000;

/** One side of "buy N get M free": how many, of which item, and the owner's words for it until the item is known. */
export interface OfferSide {
  count?: number | undefined;
  text?: string | undefined;
  itemId?: string | undefined;
  /** Items to offer as buttons when the words did not decide one. */
  near?: string[] | undefined;
}
/** What ends tomorrow and gets another last day: a print of its id, and the last day the button's message said. */
export interface ExtendDraft {
  kind: "deal" | "offer" | "menu";
  print: string;
  to: string;
  by?: "week" | "month" | "none" | undefined;
}

/** When a checkout offer runs; what is absent has no limit. `times`: hours said without morning or evening, which is asked. `weekday`: one week day
 *  said with no "every", which is asked too (`once`: it is one date, and today is that day as well). */
export interface OfferWhen extends DealWhen {
  weekday?: { day: number; once?: true | undefined } | undefined;
  times?: Array<{ minute: number; unsaid?: boolean | undefined }> | undefined;
}
/** An offer on one item or a meal being made (timed-offer-chat.ts), or (`id`) the one being ended. What is not known yet is absent and asked. */
export interface TimedDraft {
  /** One item, or the two or more of a meal. */
  itemIds?: string[] | undefined;
  /** The owner's words for items not known yet, and the items to offer as buttons for the first of them. */
  words?: string[] | undefined;
  near?: string[] | undefined;
  /** Percent off, one item only. */
  pct?: number | undefined;
  /** The new price of the item, or the price of the meal, in minor units. */
  priceMinor?: number | undefined;
  /** false: several items at one price, and the message does not say they are one meal, which is asked. */
  meal?: boolean | undefined;
  /** The price the owner said it has now, until it is known to be right. */
  was?: number | undefined;
  /** "This week": an end was meant, so it is asked also of an offer that could go on without one. */
  needsEnd?: boolean | undefined;
  /** The offer being ended. */
  id?: string | undefined;
  /** The print of what the owner was shown, so a yes never makes or ends another one. */
  shown?: string | undefined;
}
/** A checkout offer being made, or (`offerId`) the one being ended. */
export interface OfferDraft {
  /** "app": an offer the bot cannot make, `why` says which reply it gets. */
  kind?: "buy_get" | "order_off" | "app" | undefined;
  why?: "item" | "conditions" | "size" | "other" | "unread" | "limit" | "oneByOne" | "endHour" | undefined;
  /** The words of the message that reply is about. */
  said?: string | undefined;
  buy?: OfferSide | undefined;
  get?: OfferSide | undefined;
  /** The free item is the one bought. */
  same?: boolean | undefined;
  pct?: number | undefined;
  /** null: the owner wants no smallest order; absent: not known yet. */
  minMinor?: number | null | undefined;
  when?: OfferWhen | undefined;
  offerId?: string | undefined;
  /** An offer on an item or a meal instead; its days, hours and end are in `when`. */
  timed?: TimedDraft | undefined;
  /** The suggestions on screen (offer-ideas-chat.ts), then the one pressed. */
  ideas?: OfferIdea[] | undefined;
  idea?: OfferIdea | undefined;
  /** It came from a suggestion: its confirmation also offers another percent or price. */
  suggested?: true | undefined;
}

export type LoyaltyField = "friends" | "stamps" | "prize" | "gap" | "minimum";
/** The loyalty settings the owner wants changed; one not said is absent and stays as it is. */
export interface LoyaltyDraft {
  /** Who gets a stamp in a group order. */
  friends?: "owner" | "members" | undefined;
  stamps?: number | undefined;
  /** Percent off the order. */
  prize?: number | undefined;
  /** Minutes between two stamps. */
  gap?: number | undefined;
  /** The smallest order, in minor units; 0 is none. */
  minimum?: number | undefined;
  /** Said, but not its value: asked one by one. */
  ask?: LoyaltyField[] | undefined;
  /** The message also names a prize that is made in the app. */
  prizeInApp?: boolean | undefined;
  /** A number in the message was not understood. */
  partly?: boolean | undefined;
  /** The change as the owner saw it, so a yes never saves another one. */
  shown?: string | undefined;
}

/** Ending one of the special menus there are, or choosing which one a wish is about (the message stays in `text`). */
export interface MenusDraft {
  id?: string | undefined;
  how?: "now" | "after" | "skip" | undefined;
  /** A print of the confirmation the owner saw. */
  shown?: string | undefined;
}

/** What the owner wants with the opening hours, or with taking orders; what is not said is asked. */
export interface HoursDraft {
  act?: "show" | "week" | "date" | "today" | "stop" | "open" | undefined;
  /** Week days, 0 Sunday (a change of every week). */
  days?: number[] | undefined;
  /** One date, YYYY-MM-DD. */
  date?: string | undefined;
  /** Minutes of the day, opening then closing; `unsaid`: no morning or evening was said, and the minute is the morning's. */
  times?: Array<{ minute: number; unsaid?: boolean | undefined }> | undefined;
  /** Only one side was said; the other stays as it is. */
  only?: "open" | "close" | undefined;
  allDay?: boolean | undefined;
  closed?: boolean | undefined;
  type?: OrderStopType | "all" | undefined;
  duration?: StopDuration | undefined;
  /** To open again: the stopped orders, or the café that is closed today. */
  what?: "orders" | "day" | undefined;
  /** The message says something here the bot cannot do. */
  cannot?: "dates" | "duration" | undefined;
  /** The confirmation as the owner saw it, so a yes never saves another change. */
  shown?: string | undefined;
}

/** What the owner wants with the messages the bot sends by itself. */
export interface NoticeDraft {
  /** "hour": choose the report's hour; "type": it will be typed. */
  act?: "show" | "change" | "hour" | "type" | undefined;
  kinds?: NoticeKind[] | undefined;
  on?: boolean | undefined;
  /** The report's minute of the day; `unsaid`: no morning or evening was said, and the minute is the morning's. */
  minute?: number | undefined;
  unsaid?: boolean | undefined;
  /** The report's days, a bit for each (notices.ts), or the days it should no longer come. */
  weekdays?: number | undefined;
  without?: number | undefined;
  /** The confirmation as the owner saw it, so a yes never saves another change. */
  shown?: string | undefined;
}

/** An announcement being posted, or (`id`) the one being removed. */
export interface AnnouncementDraft {
  act?: "post" | "show" | "remove" | undefined;
  /** The owner's words, as written. */
  words?: string | undefined;
  /** The guard passed them. */
  checked?: boolean | undefined;
  /** The last day it shows (YYYY-MM-DD), or "remove". */
  until?: string | undefined;
  /** The words written better by the text model, and how often it was asked. */
  polished?: string | undefined;
  rewrites?: number | undefined;
  rewrite?: boolean | undefined;
  /** What goes on the page; "" in the language the model could not write. */
  text?: Record<"ar" | "en", string> | undefined;
  id?: string | undefined;
  /** Words that say which one to remove. */
  named?: string[] | undefined;
  /** A print of the confirmation the owner saw. */
  shown?: string | undefined;
}

/** A request being built from one message, filled step by step (by patterns, the model, buttons or a typed answer). */
export interface RequestDraft {
  intent: Intent;
  itemId?: string | undefined;
  /** "whole" or opt:<group>:<value> for a price change. */
  target?: string | undefined;
  priceMinor?: number | undefined;
  newItem?: NewItemDraft | undefined;
  offer?: OfferDraft | undefined;
  extend?: ExtendDraft | undefined;
  loyalty?: LoyaltyDraft | undefined;
  special?: SpecialDraft | undefined;
  menus?: MenusDraft | undefined;
  hours?: HoursDraft | undefined;
  announcement?: AnnouncementDraft | undefined;
  notices?: NoticeDraft | undefined;
  /** The text the request came from (typed messages only), kept until the request ends, for the steps that read it. */
  text?: string | undefined;
  /** Set once the owner chose what happens with other unpublished app edits. */
  publishAll?: boolean | undefined;
  /** The owner confirmed a price change of more than half. */
  bigChangeConfirmed?: boolean | undefined;
}

export type Awaiting = "item_name" | "price_number" | "new_item_name" | "confirm" | "choice" | "offer" | "loyalty" | "special" | "hours" | "announcement" | "notices";

export interface SessionState {
  draft?: RequestDraft | undefined;
  awaiting?: Awaiting | undefined;
  /** What each on-screen button means, by index; nonce ties the buttons to this state. */
  nonce?: string | undefined;
  choices?: string[] | undefined;
  voiceMisses?: number | undefined;
  queue?: string[] | undefined;
  /** The conversation was idle too long and is over: a button of it gets an answer. Never saved. */
  forgotten?: true | undefined;
}

/** Whose state it is: the membership and its chat. Kept inside the saved state, so a command of an earlier person that ends after
 *  the link passed on (links.ts deletes the state then) leaves nothing the next one could confirm. */
type Holder = Pick<BotPerson, "businessId" | "membershipId" | "chatId">;
const ownerOf = ({ membershipId, chatId }: Holder) => `${membershipId} ${chatId}`;

/** Empty when it is somebody else's; one saved before states had an owner is taken as it is. */
export async function loadSession(db: D1Database, person: Holder, now: Date): Promise<SessionState> {
  const row = await db.prepare("SELECT state_json, updated_at FROM telegram_bot_sessions WHERE business_id=?").bind(person.businessId)
    .first<{ state_json: string; updated_at: string }>();
  if (!row || now.getTime() - Date.parse(row.updated_at) > SESSION_IDLE_MS) return { forgotten: true };
  try {
    const { owner, ...state } = JSON.parse(row.state_json) as SessionState & { owner?: string };
    return owner === undefined || owner === ownerOf(person) ? state : {};
  } catch { return {}; }
}

export async function saveSession(db: D1Database, person: Holder, state: SessionState, now: Date): Promise<void> {
  const owner = ownerOf(person);
  let json = JSON.stringify({ ...state, forgotten: undefined, owner });
  if (new TextEncoder().encode(json).byteLength > 8192) json = JSON.stringify({ ...state, forgotten: undefined, owner, queue: [], draft: state.draft ? { ...state.draft, text: undefined } : undefined });
  await db.prepare(`INSERT INTO telegram_bot_sessions (business_id,state_json,updated_at) VALUES (?,?,?)
    ON CONFLICT(business_id) DO UPDATE SET state_json=excluded.state_json, updated_at=excluded.updated_at`)
    .bind(person.businessId, json, now.toISOString()).run();
}

export function newNonce(): string {
  return crypto.randomUUID().replaceAll("-", "").slice(0, 6);
}

/** p:<nonce>:<index> for a button; null when it does not belong to the current buttons. */
export function buttonChoice(state: SessionState, data: string): string | null {
  const match = /^p:([a-f0-9]{6}):(\d{1,2})$/.exec(data);
  if (!match || match[1] !== state.nonce) return null;
  return state.choices?.[Number(match[2])] ?? null;
}
