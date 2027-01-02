// The "menu-ready" checkpoint (piece K of docs/specs/ui-refactor/ONBOARDING.md): the menu as guests will see it and what
// is in it, then "Publish now" or "Keep going". What publishes and what follows is the frame's (checkpoint.tsx).
import { CircleDollarSign, Image, LayoutGrid } from "lucide-react";
import { arCount, enCount } from "@/apps/shared/plural";
import { Checkpoint } from "../checkpoint";
import { useSetup } from "../step";
import { MenuPicture } from "./menu-picture";
import { sectionOf } from "./menu-model";
import { askForUnpriced } from "./prices-ask";
import { unpricedOf } from "./prices-model";
import { needsMainPrice } from "@/apps/owner/screens/catalog/catalog-model";
import { SetupRow } from "./setup-row";
import { useMenu } from "./use-menu";

export default function Screen() {
  const { locale, go } = useSetup();
  const t = (en: string, ar: string) => (locale === "en" ? en : ar);
  const { menu } = useMenu();
  // what guests see: items that are shown, and the sections that hold one
  const items = menu?.products.filter((product) => product.visible && sectionOf(product)) ?? [];
  const sections = menu?.categories.filter((section) => items.some((product) => sectionOf(product) === section.id)).length ?? 0;
  const bare = items.filter((product) => !product.imageAssetId).length;
  const unpriced = menu ? unpricedOf(menu).length : 0;
  // sized items: what they lack is the price the sizes add to
  const main = menu ? unpricedOf(menu).some(needsMainPrice) : false;

  const sectionCount = locale === "en" ? enCount(sections, "section") : arCount(sections, ["قسم واحد", "قسمان", "أقسام", "قسمًا"]);
  const itemCount = locale === "en" ? enCount(items.length, "item") : arCount(items.length, ["صنف واحد", "صنفان", "أصناف", "صنفًا"]);
  const bareLine = locale === "en"
    ? `${enCount(bare, "item")} ${bare === 1 ? "has" : "have"} no photo`
    : `${arCount(bare, ["صنف واحد", "صنفان", "أصناف", "صنفًا"])} بلا صورة`;

  const unpricedLine = locale === "en"
    ? `${enCount(unpriced, "item")} ${unpriced === 1 ? "has" : "have"} no ${main ? "main " : ""}price`
    : `${arCount(unpriced, ["صنف واحد", "صنفان", "أصناف", "صنفًا"])} بلا سعر${main ? " أساسي" : ""}`;

  // with no items there is no menu to open: the frame shows the page, and says what guests will find
  const empty = Boolean(menu) && items.length === 0;
  return (
    <Checkpoint {...(!menu || items.length ? { preview: <MenuPicture /> } : {})}
      {...(empty ? { warning: t("Your menu has no items, so guests will see no items. You can still publish and add them later.", "قائمتك بلا أصناف، فلن يرى العملاء أي صنف. يمكنك النشر الآن وإضافتها لاحقًا.") } : {})}>
      {items.length > 0 && (
        <li className="border-b">
          <SetupRow icon={LayoutGrid} testId="menu-count" help="tour.setup.ready.menu" title={t(`${sectionCount}, ${itemCount}`, `${sectionCount}، ${itemCount}`)}
            sub={t("Change names, prices, order", "عدّل الأسماء والأسعار والترتيب")} onPress={() => go("prices")} />
        </li>
      )}
      {unpriced > 0 && (
        <li className="border-b">
          <SetupRow icon={CircleDollarSign} testId="no-price" help="tour.setup.ready.no-price" title={unpricedLine}
            sub={unpriced === 1 ? t("Guests don’t see it until it has one", `لا يراه العملاء قبل كتابة سعره${main ? " الأساسي" : ""}`) : t("Guests don’t see them until they have one", `لا يظهر للعملاء صنف قبل كتابة سعره${main ? " الأساسي" : ""}`)} onPress={() => { askForUnpriced(); go("prices"); }} />
        </li>
      )}
      {bare > 0 && (
        <li className="border-b">
          <SetupRow icon={Image} testId="no-photo" help="tour.setup.ready.no-photo" title={bareLine} sub={t("Add them any time", "أضف الصور في أي وقت")} onPress={() => go("photos")} />
        </li>
      )}
    </Checkpoint>
  );
}
