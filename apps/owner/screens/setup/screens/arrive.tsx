// The "arrive" screen of the new setup (piece M of docs/specs/ui-refactor/ONBOARDING.md): "Where do new orders reach
// you?". Delivery and pickup on the page's WhatsApp, with the message that arrives; on a plan with the ringing phone, the
// counter phone, a test ring and whether delivery and pickup ring too; below it, how table orders are taken instead. The
// phones are connected and saved by the Pager devices screen's own calls, at once. A number typed and not saved yet is
// kept in this browser. Excludes the rules (arrive-model.ts), the phones (arrive-phones.ts), the drawn pieces
// (arrive-parts.tsx) and the words (arrive-copy.ts).
import { useEffect, useRef, useState } from "react";
import { BellRing, Info, QrCode, ScanLine, Smartphone } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { cn } from "@/apps/shared/utils";
import type { CatalogDraft } from "@/apps/owner/screens/catalog/catalog-model";
import { ownerPost } from "@/apps/owner/api";
import { say } from "@/apps/owner/screens/loyalty-parts/errors";
import { loadCatalog } from "@/apps/owner/screens/live-editor/editors/catalog-api";
import { currencyLabel, pageCurrency } from "@/apps/owner/screens/live-editor/editors/currency";
import { localWhatsapp } from "@/workers/phase1-foundation/src/domain/profile-contacts";
import type { OrderCharges } from "@/workers/phase1-foundation/src/domain/order-charges";
import type { VisitorMessages } from "@/workers/phase1-foundation/src/domain/profile-visitor-settings";
import { useSetup, useStepFrame } from "../step";
import { arriveCopy } from "./arrive-copy";
import { exampleOrder, waysOf } from "./arrive-model";
import { ConnectSheet, NumberSheet, WaiterSheet, WhatsappBox } from "./arrive-parts";
import { usePhones } from "./arrive-phones";
import { peopleCopy } from "./people-copy";
import type { AddTyped } from "./people-model";
import { AddStaffSheet, useStaff } from "./people-staff";
import { numberIn, numberWords, spaced, statusesAfter, writeMain } from "./reach-contacts";
import { SetupRow } from "./setup-row";

const typedKey = (businessId: string, pageId: string) => `nextap.owner.setup.arrive.${businessId}.${pageId}`;
const readTyped = (key: string): string | null => { try { return localStorage.getItem(key); } catch { return null; } };

const LABEL = "pt-1 text-sm font-semibold text-muted-foreground";

export default function Screen() {
  const { locale, businessId, pageId, ctx, plan, model, draft, update, fields, setFields, confirm, save, skip } = useSetup();
  const t = arriveCopy(locale);
  const ways = waysOf(model, draft.draft?.businessTypePresetId);
  const remote = ways.delivery || ways.pickup;

  // undefined while it is read; null when it cannot be: the preview then shows its example items
  const [menu, setMenu] = useState<CatalogDraft | null | undefined>(undefined);
  const context = useRef(ctx);
  context.current = ctx;
  useEffect(() => {
    if (!remote) return;
    let current = true;
    loadCatalog(context.current).then((value) => { if (current) setMenu(value); }, () => { if (current) setMenu(null); });
    return () => { current = false; };
  }, [businessId, pageId, remote]);

  // The number as typed, until it is on the page.
  const key = typedKey(businessId, pageId);
  const [typed, setTyped] = useState(() => readTyped(key));
  const typedNow = useRef(typed);
  function type(value: string | null) {
    typedNow.current = value;
    setTyped(value);
    try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); } catch { /* storage refused: it lasts as long as the screen */ }
  }
  const [open, setOpen] = useState<"number" | "phone" | "waiter" | "manager" | null>(null);
  const [numberProblem, setNumberProblem] = useState("");
  const number = model.contact.whatsapp?.trim() ?? "";
  const shown = spaced(localWhatsapp(number)); // a wa.me link reads as the number it opens

  /** Puts the typed number on the page; false when it cannot be one, and it stays as typed. */
  function writeNumber(): boolean {
    const text = typedNow.current;
    if (text === null) return true;
    const read = numberIn("whatsapp", text);
    if ("problem" in read) { setNumberProblem(numberWords(text, locale)); return false; }
    if (!read.value) { setNumberProblem(t.numberMissing); return false; }
    update((current) => writeMain(current, "whatsapp", read.value));
    setFields((current) => statusesAfter(current, writeMain(model, "whatsapp", read.value)));
    confirm(["whatsapp"]);
    setNumberProblem("");
    type(null);
    return true;
  }
  function saveNumber() {
    // saving what is already there says it is right
    if (typedNow.current === null) { if (number) confirm(["whatsapp"]); setOpen(null); return; }
    if (writeNumber()) setOpen(null);
  }
  /** Closing the window is leaving the box: a whole number is kept, anything else stays typed. */
  function closeNumber() { writeNumber(); setOpen(null); }

  const phones = usePhones(businessId, pageId, plan.ringing);
  // Read as the screen opens, so it travels with the phones in one request. A cashier phone needs a manager's PIN.
  const { staff, reload: reloadStaff } = useStaff(businessId, pageId, plan.ringing);
  const active = (staff ?? []).filter((one) => one.active);
  const noManager = staff !== null && !active.some((one) => one.role === "manager");
  const [manager, setManager] = useState<AddTyped>({ name: "", role: "manager", tables: "" });
  const [added, setAdded] = useState("");
  const people = peopleCopy(locale);
  const list = phones.phones?.devices ?? [];
  const thisPhone = list.find((device) => device.thisDevice);
  const support = phones.support();
  const broken = Boolean(thisPhone) && (support === "denied" || Boolean(phones.phones?.noPush));
  const here = !thisPhone ? (phones.phones?.lost ? t.lost : null) : broken ? t.willNotRing : thisPhone.quiet ? t.hereQuiet : t.here;
  const branches = phones.failed === "pager_branch_pages";

  // "Do it later" sends the number to the server at once, as "Finish later" does: within a part the page waits to be saved.
  useStepFrame({ onPrimary: () => { writeNumber(); }, keep: () => { writeNumber(); }, onSkip: () => { void save(); skip(); } });

  const unit = currencyLabel(pageCurrency(model), locale);
  const charges = model.orderCharges as OrderCharges | undefined;
  const messages = (model as { visitorMessages?: VisitorMessages }).visitorMessages;
  const label = ways.delivery && ways.pickup ? t.label.both : ways.delivery ? t.label.delivery : t.label.pickup;

  return (
    <div className="grid gap-3" data-arrive>
      <h1 className="text-2xl font-semibold">{t.title}</h1>
      {remote && (
        <section className="grid gap-2">
          <h2 className={LABEL}>{label}</h2>
          <WhatsappBox t={t} locale={locale} number={shown} unsure={fields.whatsapp === "unsure" && Boolean(number)} messages={messages} unit={unit}
            order={menu === undefined ? null : exampleOrder(menu, ways, charges, locale)} onChange={() => { setNumberProblem(""); setOpen("number"); }} />
          {typed !== null && open !== "number" && <p role="status" className="text-sm text-destructive">{numberWords(typed, locale)}</p>}
        </section>
      )}

      {plan.ringing && (
        <section className="grid gap-1">
          <h2 className={LABEL}>{t.ringing}</h2>
          {branches ? <p className="text-sm">{t.branches}</p> : phones.failed && !phones.phones ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p role="alert" className="text-sm text-destructive">{t.phonesFailed}</p>
              <Button type="button" variant="secondary" size="touch" onClick={() => void phones.retry()}>{t.tryAgain}</Button>
            </div>
          ) : (
            <div>
              <SetupRow icon={Smartphone} testId="counter-phone" help="tour.setup.arrive.phone" wrap open={false} title={list.length ? t.counter : t.setUp}
                sub={thisPhone ? here ?? "" : list.length ? t.others(list.length) : here ?? t.untilAnswered} onPress={() => setOpen("phone")} />
              <div className={cn(!list.length && "opacity-45")} aria-disabled={!list.length}>
                <SetupRow icon={BellRing} testId="test-ring" help="tour.setup.arrive.test" wrap open={false} title={t.test}
                  sub={!list.length ? t.testAfter : phones.test === "sending" ? t.testing : phones.test === "sent" ? t.testSent : t.testNow}
                  warn={typeof phones.test === "object" ? t.errors[phones.test.problem] ?? phones.test.problem : undefined}
                  {...(list.length ? { onPress: () => { if (phones.test !== "sending") void phones.sendTest(); } } : {})} />
              </div>
            </div>
          )}
        </section>
      )}

      {plan.ringing && remote && ways.tables && phones.phones && !branches && (
        <section className="grid gap-2">
          <h2 className={LABEL} id="setup-ring-remote">{t.remoteTitle}</h2>
          <div role="radiogroup" data-help="tour.setup.arrive.remote" aria-labelledby="setup-ring-remote" className="grid grid-cols-2 gap-1 rounded-2xl bg-muted p-1">
            {([true, false] as const).map((value) => (
              <button key={String(value)} type="button" role="radio" aria-checked={phones.phones!.ringRemote === value} data-ring-remote={String(value)}
                onClick={() => { if (phones.phones!.ringRemote !== value) phones.chooseRemote(value); }}
                className={cn("min-h-12 rounded-xl px-2 text-sm transition-[background-color,transform] active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100",
                  phones.phones!.ringRemote === value && "bg-foreground font-semibold text-background")}>
                {value ? t.every : t.tablesOnly}
              </button>
            ))}
          </div>
          {phones.ringProblem ? <p role="alert" className="text-sm text-destructive">{t.notSaved}</p> : <p className="text-sm text-muted-foreground">{t.either}</p>}
        </section>
      )}

      {!plan.ringing && plan.waiterScan && ways.tables && (
        <section className="grid gap-1">
          <h2 className={LABEL}>{t.tables}</h2>
          <div>
            <SetupRow icon={ScanLine} testId="waiter-scan" help="tour.setup.arrive.scan" wrap title={t.scan} sub={t.scanSub} />
            <SetupRow icon={QrCode} testId="waiter-page" help="tour.setup.arrive.waiter" wrap open={false} title={t.waiter} sub={t.waiterSub} onPress={() => setOpen("waiter")} />
          </div>
        </section>
      )}
      {!plan.ringing && (
        <p className="flex items-start gap-2 rounded-2xl bg-muted px-3 py-3 text-sm"><Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />{t.bigger}</p>
      )}

      <NumberSheet t={t} locale={locale} open={open === "number"} value={typed ?? shown} problem={numberProblem}
        onType={(value) => { setNumberProblem(""); type(value); }} onSave={saveNumber} onClose={closeNumber} />
      <ConnectSheet t={t} locale={locale} loyalty={plan.loyalty} open={open === "phone"} support={support} here={here} connected={Boolean(thisPhone)} broken={broken}
        connecting={phones.connecting} problem={phones.connectProblem} onConnect={() => void phones.connect()} onClose={() => { setAdded(""); setOpen(null); }}
        onAddManager={noManager ? () => setOpen("manager") : undefined} managerAdded={added} />
      <AddStaffSheet t={people} locale={locale} waiterTables={false} tableCount={null} extras={plan.staffExtras} active={active} open={open === "manager"}
        typed={manager} onType={setManager} onClose={() => setOpen("phone")}
        onAdd={async (person) => {
          try {
            await ownerPost(businessId, pageId, "/loyalty/cashiers", person);
          } catch (error) {
            return say(error, locale === "ar", "cashiers");
          }
          await reloadStaff();
          setManager({ name: "", role: "manager", tables: "" });
          setAdded(people.saved(person.name));
          setOpen("phone");
          return null;
        }} />
      <WaiterSheet t={t} locale={locale} businessId={businessId} pageId={pageId} open={open === "waiter"} onClose={() => setOpen(null)} />
    </div>
  );
}
