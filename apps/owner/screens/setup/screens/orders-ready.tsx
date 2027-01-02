// The "orders-ready" checkpoint (piece O of docs/specs/ui-refactor/ONBOARDING.md), the end of setup: "Your café is
// ready". Small pictures of the page, then what is done (press a line to change it) and what is left for any time. The
// publishing and what follows are the frame's (checkpoint.tsx). Excludes the pictures (orders-ready-pictures.tsx) and the
// lines' words (orders-ready-model.ts).
import type { Anchor } from "@/apps/owner/help/anchors";
import { useEffect, useState, type ComponentProps } from "react";
import { CircleAlert, CircleCheck, type LucideIcon } from "lucide-react";
import { cn } from "@/apps/shared/utils";
import { ownerGet } from "@/apps/owner/api";
import type { OrderCharges } from "@/workers/phase1-foundation/src/domain/order-charges";
import type { Program } from "../../counter/counter-api";
import { offerWords } from "../../loyalty-parts/stamp-card";
import { invitationPlace } from "../../team/model";
import { Checkpoint } from "../checkpoint";
import type { SetupScreen } from "../flow";
import { useSetup } from "../step";
import { waysOf } from "./arrive-model";
import { usePhones } from "./arrive-phones";
import { sectionOf } from "./menu-model";
import { menuWords, offerLine, orderWords, peopleWords, taxPercent } from "./orders-ready-model";
import { ReadyPictures } from "./orders-ready-pictures";
import { useHelpers } from "./people-helpers";
import { useStaff } from "./people-staff";
import { SetupRow } from "./setup-row";
import { useMenu } from "./use-menu";

const Done: LucideIcon = ((props: ComponentProps<typeof CircleCheck>) => <CircleCheck {...props} className={cn(props.className, "size-6 text-green-700")} />) as unknown as LucideIcon;
const Left: LucideIcon = ((props: ComponentProps<typeof CircleAlert>) => <CircleAlert {...props} className={cn(props.className, "size-6 text-amber-700")} />) as unknown as LucideIcon;

/** The stamp card as the server holds it: undefined while read, null when it is off, absent from the plan or unread. */
function useStampCard(businessId: string, pageId: string, wanted: boolean): Program | null | undefined {
  const [program, setProgram] = useState<Program | null | undefined>(wanted ? undefined : null);
  useEffect(() => {
    if (!wanted) return;
    let current = true;
    ownerGet<{ program: Program }>(businessId, pageId, "/loyalty/settings")
      .then((view) => { if (current) setProgram(view.program.enabled ? view.program : null); }, () => { if (current) setProgram(null); });
    return () => { current = false; };
  }, [businessId, pageId, wanted]);
  return program;
}

type Line = { key: string; title: string; sub: string; to: SetupScreen };

export default function Screen() {
  const { locale, businessId, pageId, plan, model, draft, go } = useSetup();
  const t = (en: string, ar: string) => (locale === "en" ? en : ar);
  const { menu } = useMenu();
  const { staff } = useStaff(businessId, pageId, plan.ringing);
  const helpers = useHelpers(businessId);
  const stamps = useStampCard(businessId, pageId, plan.loyalty);
  const { phones } = usePhones(businessId, pageId, plan.ringing);

  const items = menu?.products.filter((product) => product.visible && sectionOf(product)) ?? [];
  const sections = menu?.categories.filter((section) => items.some((product) => sectionOf(product) === section.id)).length ?? 0;
  const ways = waysOf(model, draft.draft?.businessTypePresetId);
  const offers = plan.offers ? (model.orderDeals ?? []).filter((deal) => deal.on).length : 0;
  const offerSub = offerLine(offers, stamps ? offerWords(stamps.stampsNeeded, stamps, locale === "ar") : "", locale);
  const offerTitle = plan.loyalty ? t("Offers and stamps", "العروض والأختام") : t("Offers", "العروض");
  const offerScreen: SetupScreen = plan.offers ? "offers" : "stamps";
  const helperCount = (helpers.team?.collaborators.filter((one) => one.active).length ?? 0)
    + (helpers.team?.invitations.filter((one) => invitationPlace(one, Date.now()) === "waiting").length ?? 0);
  const staffCount = staff?.filter((one) => one.active).length ?? 0;
  // said only once everything it counts has been read (or cannot be)
  const peopleRead = (!plan.ringing || staff !== null) && helpers.state !== "loading";

  const done: Line[] = [{ key: "page", title: t("Page", "الصفحة"), sub: t("Name, look, hours, contacts", "الاسم والشكل والمواعيد والأرقام"), to: "cafe" }];
  const left: Line[] = [];
  if (plan.catalog && menu) {
    if (items.length) done.push({ key: "menu", title: t("Menu", "القائمة"), sub: menuWords(sections, items.length, locale), to: "prices" });
    else left.push({ key: "menu", title: t("Add your menu", "أضف قائمتك"), sub: t("Guests can't order without it", "لا يمكن للعملاء الطلب بدونها"), to: "sections" });
  }
  if (plan.cart) done.push({ key: "orders", title: t("Orders", "الطلبات"), sub: orderWords(ways, taxPercent(model.orderCharges as OrderCharges | undefined), locale), to: "ways" });
  if ((plan.offers || plan.loyalty) && stamps !== undefined) {
    if (offerSub) done.push({ key: "offers", title: offerTitle, sub: offerSub, to: offers ? "offers" : "stamps" });
    else left.push({ key: "offers", title: offerTitle, sub: t("None yet", "لا يوجد بعد"), to: offerScreen });
  }
  done.push({ key: "people", title: t("People", "الفريق"), sub: peopleRead ? peopleWords(staffCount, helperCount, locale) : "…", to: "people" });

  if ((ways.delivery || ways.pickup) && !model.contact.whatsapp?.trim()) {
    left.push({ key: "whatsapp", title: t("Add your WhatsApp number", "أضف رقم واتساب"), sub: t("Delivery and pickup orders arrive on it", "تصل عليه طلبات التوصيل والاستلام"), to: "arrive" });
  }
  if (plan.ringing && phones && !phones.devices.length) {
    left.push({ key: "phone", title: t("Set up the counter phone", "جهّز هاتف الكاونتر"), sub: t("Until then orders do not ring", "حتى تجهّزه لن يرن مع الطلبات"), to: "arrive" });
  }

  const row = (line: Line, icon: LucideIcon, mark: { help: Anchor }) => (
    <li key={line.key} className="border-b">
      <SetupRow {...mark} icon={icon} testId={`ready-${line.key}`} wrap title={line.title} sub={line.sub} onPress={() => go(line.to)} />
    </li>
  );

  return (
    <Checkpoint preview={<ReadyPictures menu={items.length > 0} />}>
      {done.map((line) => row(line, Done, { help: "tour.setup.ready.done" }))}
      {left.length > 0 && <li><h2 className="pt-3 text-sm font-semibold text-muted-foreground">{t("Still to do, any time", "يمكنك عملها في أي وقت")}</h2></li>}
      {left.map((line) => row(line, Left, { help: "tour.setup.ready.left" }))}
    </Checkpoint>
  );
}
