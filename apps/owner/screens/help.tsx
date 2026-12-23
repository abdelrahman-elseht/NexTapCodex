// Owner route screen "How to use": the plain-words guide for the cashier and the owner, in the phone's language.
// Words live in ../help/content.ts so every feature adds its topic there. Its own lazy chunk; nothing loads before it opens.
// `#cashier` or `#owner` in the address opens that part; `#<topic id>` (a screen's "How to do this" link) opens that
// topic in its part, so other screens can link straight to it.
// One shared guide for every business; topics for features this business lacks are hidden (see businessFeatures below).
import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { ChevronDown, Lightbulb, Play, TriangleAlert } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { LoadingState } from "@/apps/shared/data-state";
import { ownerBusinessPath, ownerGet, ownerRequest } from "../api";
import { PageHeader } from "../ui";
import { helpParts, type HelpFeature, type HelpPart } from "../help/content";
import type { ContextProps } from "../types";

type Features = Record<HelpFeature, boolean>;

/** Which features this business and page have, from settings the owner app already serves; only fetched when the guide opens.
 * A request that fails counts as "has it", so the guide shows a topic too many rather than hide one the owner needs. */
export async function businessFeatures(businessId: string, pageId: string, runsPager: boolean): Promise<Features> {
  const ok = <T,>(request: Promise<T>) => request.catch(() => null);
  const plan = await ok(ownerRequest<{ entitlements: { catalog: boolean; cart: boolean } | null }>(ownerBusinessPath(businessId, "/plan-usage")));
  const orders = runsPager && plan?.entitlements?.cart !== false;
  const [loyalty, modes] = orders
    ? await Promise.all([
      ok(ownerGet<{ program?: { enabled?: boolean } }>(businessId, pageId, "/loyalty/settings")),
      ok(ownerGet<{ orderModes?: string[] }>(businessId, pageId, "/order-modes")),
    ])
    : [null, null];
  return {
    orders,
    loyalty: orders && loyalty?.program?.enabled !== false,
    catalog: plan?.entitlements?.catalog !== false,
    delivery: orders && (modes?.orderModes?.includes("delivery") ?? true),
  };
}

export default function Help({ businessId, pageId, locale, runsPager }: ContextProps & { runsPager: boolean }) {
  const en = locale === "en";
  const [features, setFeatures] = useState<Features | null>(null);
  useEffect(() => {
    let active = true;
    void businessFeatures(businessId, pageId, runsPager).then((value) => { if (active) setFeatures(value); });
    return () => { active = false; };
  }, [businessId, pageId, runsPager]);
  const parts = helpParts(locale, (feature) => features?.[feature] ?? true);
  const { hash } = useLocation();
  const linked = hash.slice(1);
  const linkedPart = parts.find((p) => p.id === linked || p.topics.some((topic) => topic.id === linked))?.id;
  const [partId, setPartId] = useState<HelpPart["id"] | null>(null);
  // Open and show the linked topic once the guide has drawn it.
  useEffect(() => {
    const topic = features && linked ? document.getElementById(`help-${linked}`) : null;
    if (topic instanceof HTMLDetailsElement) { topic.open = true; topic.scrollIntoView({ block: "start" }); }
  }, [features, linked]);
  const part = parts.find((p) => p.id === (partId ?? linkedPart ?? "cashier")) ?? parts.find((p) => p.id === "owner") ?? parts[0]!;
  if (!features) return <LoadingState label={en ? "Loading" : "جارٍ التحميل"} />;
  return (
    <div data-testid="owner-main" data-page="owner-help">
      <PageHeader
        title={en ? "How to use" : "طريقة الاستخدام"}
        description={en ? "Short steps for every job. Tap a topic to open it." : "خطوات قصيرة لكل مهمة. اضغط على أي موضوع لفتحه."}
      />
      {parts.length > 1 && <div className="mb-4 grid grid-cols-2 gap-2" role="group" aria-label={en ? "Who is reading" : "من يقرأ"}>
        {parts.map((p) => (
          <Button key={p.id} type="button" size="touch" variant={p.id === part.id ? "default" : "outline"} aria-pressed={p.id === part.id} onClick={() => setPartId(p.id)}>
            {p.title}
          </Button>
        ))}
      </div>}
      {/* Keyed so the chosen part rises in like a new screen (phone.css .nx-screen). */}
      <div key={part.id} className="nx-screen grid gap-3">
        <p className="text-sm text-muted-foreground">{part.intro}</p>
        {part.topics.map((topic) => (
          <details key={topic.id} id={`help-${topic.id}`} className="group rounded-xl border bg-card">
            <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 text-base font-medium [&::-webkit-details-marker]:hidden">
              {topic.title}
              <ChevronDown aria-hidden="true" className="ms-auto size-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
            </summary>
            <div className="grid gap-3 px-4 pb-4">
              {topic.video && <HelpVideo id={topic.video} title={topic.title} en={en} />}
              <ol className="grid list-decimal gap-2 ps-5 text-base">
                {topic.steps.map((step) => <li key={step}>{step}</li>)}
              </ol>
              {topic.platforms && (
                <ul className="grid gap-2 text-sm" aria-label={en ? "On your phone or computer" : "على هاتفك أو جهازك"}>
                  {topic.platforms.map((p) => <li key={p.name} className="rounded-lg border p-3"><strong>{p.name}: </strong>{p.how}</li>)}
                </ul>
              )}
              {topic.careful?.map((line) => (
                <p key={line} className="flex gap-2 rounded-lg bg-muted p-3 text-sm">
                  <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-destructive" />
                  <span><strong>{en ? "Careful: " : "انتبه: "}</strong>{line}</span>
                </p>
              ))}
              {topic.tips?.map((line) => (
                <p key={line} className="flex gap-2 text-sm text-muted-foreground">
                  <Lightbulb aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                  <span><strong>{en ? "Tip: " : "نصيحة: "}</strong>{line}</span>
                </p>
              ))}
            </div>
          </details>
        ))}
      </div>
    </div>
  );
}

// Nothing from YouTube loads until the tap (no thumbnail, no script), so the guide stays light on 3G and private.
function HelpVideo({ id, title, en }: { id: string; title: string; en: boolean }) {
  const [playing, setPlaying] = useState(false);
  if (!playing) {
    return (
      <Button type="button" size="touch" variant="secondary" className="justify-self-start" onClick={() => setPlaying(true)}>
        <Play aria-hidden="true" />
        {en ? "Watch video" : "شاهد الفيديو"}
      </Button>
    );
  }
  return (
    <iframe
      className="aspect-video w-full rounded-lg border-0"
      src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&playsinline=1`}
      title={title}
      allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
      allowFullScreen
    />
  );
}
