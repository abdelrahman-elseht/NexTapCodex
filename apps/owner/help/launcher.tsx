// The only part of Help in the owner app's first download: it waits for a request (startLesson, startTour, a
// #lesson=<id> or #tour address, or a lesson left midway on this phone) and only then loads the on-screen host. Once the
// app is up it also loads the offer of a screen's tour (tour/offer.tsx).
import { useEffect, useState, type ComponentType } from "react";
import { helpKey } from "./key";
import type { HelpRequest, HostProps } from "./tour/host";
import type { OfferProps } from "./tour/offer";

let asked: HelpRequest | null = null;
let listener: ((request: HelpRequest) => void) | null = null;
const ask = (request: HelpRequest) => { if (listener) listener(request); else asked = request; };

export const startLesson = (topicId: string) => ask({ id: topicId });
/** The tour of `screenId`, or of the screen on view. */
export const startTour = (screenId?: string) => ask({ id: screenId ? `tour-${screenId}` : "", tour: true });
/** The same from the page's own help control, which is its only one: with too little to light, the written steps open. */
export const showPage = (subPage?: string) => ask({ id: subPage ? `tour-${subPage}` : "", tour: true, pressed: true });

function addressRequest(): HelpRequest | null {
  const found = /^#(lesson=|tour=?)([\w-]*)$/.exec(window.location.hash);
  if (!found || (found[1] === "lesson=" && !found[2])) return null;
  window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
  if (found[1] === "lesson=") return { id: found[2]! };
  return { id: found[2] ? `tour-${found[2]}` : "", tour: true };
}

function leftMidway(businessId: string, pageId: string) {
  try { return Boolean(window.localStorage.getItem(helpKey(businessId, pageId))?.includes('"resume"')); } catch { return false; }
}

/** `ready` false: who is looking is not known yet, so a lesson asked for waits (a team member gets only theirs). */
export function HelpLauncher({ ready = true, ...props }: Omit<HostProps, "request" | "onHandled"> & { ready?: boolean }) {
  const [request, setRequest] = useState<HelpRequest | null>(null);
  const [Host, setHost] = useState<ComponentType<HostProps> | null>(null);
  const fromAddress = () => {
    if (props.toursOnly) return; const next = addressRequest(); if (next) setRequest(next); };
  useEffect(() => {
    listener = setRequest;
    if (asked) { setRequest(asked); asked = null; }
    window.addEventListener("hashchange", fromAddress);
    return () => { listener = null; window.removeEventListener("hashchange", fromAddress); };
  }, []);
  // A link to another screen that ends in #tour changes the screen without a hashchange.
  useEffect(() => fromAddress(), [props.screen]);
  const [Offer, setOffer] = useState<ComponentType<OfferProps> | null>(null);
  // Nothing is offered on the cashier phone (its "?" opens its tour), nor while an order has the screen.
  const offers = !props.counter && !props.aside && !props.toursOnly;
  useEffect(() => {
    if (!props.counter && !props.toursOnly) void import("./tour/offer").then((module) => setOffer(() => module.default), () => undefined);
  }, [props.counter, props.toursOnly]);
  const wanted = ready && (Boolean(request) || (!props.toursOnly && leftMidway(props.businessId, props.pageId)));
  useEffect(() => {
    // A failed load (offline, an old cached app) leaves the app as it is.
    if (wanted && !Host) void import("./tour/host").then((module) => setHost(() => module.default), () => undefined);
  }, [wanted, Host]);
  return <>
    {Offer && offers && <Offer {...props} />}
    {Host && <Host key={`${props.businessId}/${props.pageId}`} {...props} request={request} onHandled={() => setRequest(null)} />}
  </>;
}
