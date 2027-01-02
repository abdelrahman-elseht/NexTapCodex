// Help on the cashier phone (screens/counter/cashier-app.tsx, at /owner/help and /owner/help/<topic id>), in its own lazy
// chunk. Only the cashier's own topics, one list with search: no screen of the owner's app and no link that leads to one.
import { useCallback, useMemo, useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { Search } from "lucide-react";
import { Input } from "@/apps/shared/components/ui/input";
import { counterDocs, type CounterHelp } from "../../help/counter";
import { search } from "../../help/search";
import { helpDocs } from "../../help/topics/docs";
import { hostWords } from "../../help/tour/words";
import type { Locale } from "../../help/types";
import { BackButton, Row } from "./parts";
import { HelpTopicPage } from "./topic";
import { helpWords } from "./words";

const BASE = "/owner/help";

export default function CashierHelp({ locale, topicId, can, examples, onShow }: { locale: Locale; topicId: string; can: CounterHelp;
  /** The example orders, first in the list; not `open` while an order waits, which would close them at once. */ examples: { to: string; open: boolean }; onShow: (lessonId: string) => void }) {
  const words = helpWords[locale];
  const docs = useMemo(() => counterDocs(helpDocs, can), [can.stamps, can.manager, can.camera]);
  const [query, setQuery] = useState("");
  const { key } = useLocation();
  const navigate = useNavigate();
  // An address opened first has nothing behind it: a topic goes to the list, the list to the cashier screen.
  const back = () => (key === "default" ? navigate(topicId ? BASE : "/owner/", { replace: true }) : navigate(-1));
  const headingRef = useCallback((node: HTMLHeadingElement | null) => {
    if (!node) return;
    window.scrollTo(0, 0);
    node.focus({ preventScroll: true });
  }, []);
  const doc = topicId ? docs.find((one) => one.id === topicId) : undefined;
  // An unknown topic, or one this person cannot do, goes to the list.
  if (topicId && !doc) return <Navigate to={BASE} replace />;
  if (doc) return <HelpTopicPage key={doc.id} doc={doc} related={undefined} locale={locale} base={BASE} onBack={back} headingRef={headingRef} onShow={onShow} />;
  const shown = query.trim() ? search(docs, query) : docs;
  return (
    <section className="grid gap-4" data-testid="counter-help">
      <BackButton locale={locale} onClick={back} />
      <h1 ref={headingRef} tabIndex={-1} className="text-2xl font-bold tracking-tight focus:outline-none">{words.counterTitle}</h1>
      <div className="relative">
        <Search aria-hidden="true" className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input type="search" className="h-12 ps-9 text-base" aria-label={words.search} placeholder={words.search} value={query} onChange={(event) => setQuery(event.target.value)} />
      </div>
      {shown.length ? <ul className="grid">{!query.trim() && (examples.open ? <Row to={examples.to}>{hostWords[locale].examples}</Row>
        : <li className="grid gap-0.5 border-b py-3 text-base text-muted-foreground" data-testid="examples-later">{hostWords[locale].examples}<span className="text-sm">{words.examplesLater}</span></li>)}{shown.map((one) => <Row key={one.id} to={`${BASE}/${one.id}`}>{one.title[locale]}</Row>)}</ul>
        : <p role="status" className="text-sm">{words.none}</p>}
    </section>
  );
}
