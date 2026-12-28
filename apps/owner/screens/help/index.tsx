// Owner route "How to use" (/help and /help/<topic id>): Help home and the topic pages, in its own lazy chunk.
// Words live in help/topics; who sees what in help/visible.ts. One document source for every business.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import { LoadingState } from "@/apps/shared/data-state";
import { helpDocs } from "../../help/topics/docs";
import { visibleDocs, type HelpContext } from "../../help/visible";
import { pathFor } from "../../ui";
import type { ContextProps } from "../../types";
import { oldAddress } from "./address";
import { readHelpContext } from "./context";
import { HelpHome } from "./home";
import { HelpTopicPage } from "./topic";
import { helpWords } from "./words";

type Props = ContextProps & { ready: boolean; store: boolean | null; role: HelpContext["role"]; access: NonNullable<HelpContext["access"]> | null };

export default function Help({ businessId, pageId, locale, ready, store, role, access }: Props) {
  const [context, setContext] = useState<HelpContext | null>(null);
  useEffect(() => {
    if (!ready) return;
    let active = true;
    void readHelpContext(businessId, pageId, store, role, access).then((read) => { if (active) setContext(read); });
    return () => { active = false; };
  }, [businessId, pageId, ready, store, role, access]);
  const docs = useMemo(() => context && visibleDocs(helpDocs, context), [context]);

  const { "*": topicId = "" } = useParams();
  const { hash, key, search } = useLocation();
  const params = new URLSearchParams(search);
  const navigate = useNavigate();
  const base = pathFor(businessId, pageId, "help");
  // The address opened first has nothing of Help behind it, so Back goes to Help home.
  const back = () => (key === "default" ? navigate(base) : navigate(-1));

  // Each new page starts at its heading, for the eye and for a screen reader.
  const view = topicId || (params.get("all") ?? (params.get("screen") ? "screen" : "home"));
  const heading = useRef<HTMLHeadingElement | null>(null);
  const shown = useRef("");
  const headingRef = useCallback((node: HTMLHeadingElement | null) => { heading.current = node; }, []);
  useEffect(() => {
    if (!docs || shown.current === view || !heading.current) return;
    shown.current = view;
    window.scrollTo(0, 0);
    heading.current.focus({ preventScroll: true });
  });

  if (!docs || !context) return <LoadingState label={helpWords[locale].loading} />;
  const moved = topicId ? null : oldAddress(hash, params.get("for"), docs, helpDocs);
  // An old topic link that leads nowhere says so on Help home (a tour link is the launcher's, not a topic).
  if (moved !== null) return <Navigate to={base + moved} replace state={moved === "" && !hash.startsWith("#tour") && params.get("for") === null ? { gone: true } : null} />;
  const doc = topicId ? docs.find((one) => one.id === topicId) : undefined;
  // A topic this business does not have (or an unknown one) goes to Help home, which says so.
  if (topicId && !doc) return <Navigate to={base} replace state={{ gone: true }} />;
  return (
    <div data-testid="owner-main" data-page="owner-help">
      {doc ? <HelpTopicPage key={doc.id} doc={doc} related={docs.find((one) => one.id === doc.related)} locale={locale} base={base} onBack={back} headingRef={headingRef} />
        : <HelpHome docs={docs} all={helpDocs} context={context} locale={locale} base={base} onBack={back} headingRef={headingRef} />}
    </div>
  );
}
