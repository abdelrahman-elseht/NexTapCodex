// The only part of Help in the owner app's first download: it waits for a request (startLesson, startTour, a
// #lesson=<id> address, or a lesson left midway on this phone) and only then loads the on-screen host.
import { useEffect, useState, type ComponentType } from "react";
import { helpKey } from "./key";
import type { HelpRequest, HostProps } from "./tour/host";

let asked: HelpRequest | null = null;
let listener: ((request: HelpRequest) => void) | null = null;
const ask = (request: HelpRequest) => { if (listener) listener(request); else asked = request; };

export const startLesson = (topicId: string) => ask({ id: topicId });
export const startTour = (screenId: string) => ask({ id: `tour-${screenId}`, tour: true });

function addressRequest(): HelpRequest | null {
  const id = /^#lesson=([\w-]+)$/.exec(window.location.hash)?.[1];
  if (!id) return null;
  window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
  return { id };
}

function leftMidway(businessId: string, pageId: string) {
  try { return Boolean(window.localStorage.getItem(helpKey(businessId, pageId))?.includes('"resume"')); } catch { return false; }
}

export function HelpLauncher(props: Omit<HostProps, "request" | "onHandled">) {
  const [request, setRequest] = useState<HelpRequest | null>(null);
  const [Host, setHost] = useState<ComponentType<HostProps> | null>(null);
  useEffect(() => {
    listener = setRequest;
    const fromAddress = () => { const next = addressRequest(); if (next) setRequest(next); };
    fromAddress();
    if (asked) { setRequest(asked); asked = null; }
    window.addEventListener("hashchange", fromAddress);
    return () => { listener = null; window.removeEventListener("hashchange", fromAddress); };
  }, []);
  const wanted = Boolean(request) || leftMidway(props.businessId, props.pageId);
  useEffect(() => {
    // A failed load (offline, an old cached app) leaves the app as it is.
    if (wanted && !Host) void import("./tour/host").then((module) => setHost(() => module.default), () => undefined);
  }, [wanted, Host]);
  return Host ? <Host key={`${props.businessId}/${props.pageId}`} {...props} request={request} onHandled={() => setRequest(null)} /> : null;
}
