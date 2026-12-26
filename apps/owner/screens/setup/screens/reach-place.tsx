// Owns "Find you" on the "reach" screen: the address or map link, other branches and the guest Wi-Fi, one row open at a
// time. A new branch is written once it has a name and an address. Excludes the numbers and links (reach.tsx); a branch's
// fields are the page editor's (branch-editor.tsx) and the Wi-Fi's rules today's setup's (onboarding/wifi.ts).
import { useEffect, useState } from "react";
import { MapPin, Plus, Store, Wifi } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { pick } from "@/apps/owner/screens/live-editor/copy";
import { BranchEditor } from "@/apps/owner/screens/live-editor/editors/branch-editor";
import type { ProfileBranch, ProfileModel } from "@/apps/owner/screens/live-editor/profile-model";
import { editValidation } from "@/apps/owner/screens/live-editor/validation";
import { loadWifiEntitled } from "../../onboarding/api";
import { readWifi, wifiProblem, writeWifi, type WifiForm } from "../../onboarding/wifi";
import { useSetup } from "../step";
import { statusesAfter, writeAddress } from "./reach-contacts";
import { SetupRow } from "./setup-row";

export type PlaceRow = "address" | "branches" | "wifi" | null;
export const NEW_BRANCH: ProfileBranch = { name: "", address: "", directionsHref: "" };

/** What is typed here and not saved yet lives in the screen, so its main button can save it or say what is missing. */
export type PlaceTyped = {
  open: PlaceRow; setOpen: (row: PlaceRow) => void;
  branch: ProfileBranch | null; setBranch: (next: ProfileBranch | null) => void;
  wifi: WifiForm | null; setWifi: (next: WifiForm) => void;
};

export function ReachPlace({ open, setOpen, branch, setBranch, wifi, setWifi }: PlaceTyped) {
  const { locale, businessId, pageId, model, update, setFields } = useSetup();
  const t = (en: string, ar: string) => pick(locale, en, ar);
  const toggle = (row: PlaceRow) => setOpen(open === row ? null : row);
  const [wifiOffered, setWifiOffered] = useState(false);
  useEffect(() => {
    let current = true;
    void loadWifiEntitled(businessId, pageId).then((offered) => { if (current) setWifiOffered(offered); });
    return () => { current = false; };
  }, [businessId, pageId]);

  const typed = typeof model.addressText === "string" ? model.addressText : "";
  const directions = model.actions.directions;
  const place = typed || model.location || (directions ? t("Map link added", "أُضيف رابط الخريطة") : t("Add your address", "أضف عنوانك"));
  const branches = model.branches;

  return (
    <div>
      <SetupRow icon={MapPin} title={place} sub={t("Map and directions", "الخريطة والاتجاهات")} testId="address" open={open === "address"} onPress={() => toggle("address")}>
        <AddressBox key={typed || directions} start={typed || directions} label={t("Address or Google Maps link", "العنوان أو رابط خرائط Google")}
          onSave={(value) => {
            let saved: ProfileModel = model;
            update((current) => { saved = writeAddress(current, value); return saved; });
            setFields((now) => statusesAfter(now, saved));
          }} />
      </SetupRow>
      <SetupRow icon={Store} title={t("Branches", "الفروع")} testId="branches" open={open === "branches"}
        onPress={() => { if (open !== "branches" && !branches.length && !branch) setBranch(NEW_BRANCH); toggle("branches"); }}
        sub={branches.length ? branches.map((branch) => branch.name).join(t(", ", "، ")) : model.location ? t(`${model.location} only`, `${model.location} فقط`) : t("This place only", "هذا المكان فقط")}
        end={branches.length ? undefined : <Plus aria-hidden="true" className="size-[18px] shrink-0 text-muted-foreground" />}>
        <Branches draft={branch} setDraft={setBranch} />
      </SetupRow>
      {(wifiOffered || Boolean(model.wifi)) && (
        <SetupRow icon={Wifi} title={t("Wi-Fi for guests", "واي فاي للعملاء")} sub={readWifi(model).ssid || t("Not set", "لم يُضبط")} testId="wifi" open={open === "wifi"} onPress={() => toggle("wifi")}>
          <WifiBoxes form={wifi ?? readWifi(model)} setForm={setWifi} />
        </SetupRow>
      )}
    </div>
  );
}

/** The address as it is typed; saved when the owner leaves the box. */
function AddressBox({ start, label, onSave }: { start: string; label: string; onSave: (value: string) => void }) {
  const [value, setValue] = useState(start);
  const commit = () => { if (value.trim() !== start) onSave(value.trim()); };
  return (
    <Input autoFocus dir="auto" aria-label={label} placeholder={label} maxLength={300} className="h-12 text-base" enterKeyHint="done"
      value={value} onChange={(event) => setValue(event.target.value)} onBlur={commit} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); } }} />
  );
}

/** The first thing wrong with a branch, or null; used here and by the screen's main button. */
export function branchesProblem(model: ProfileModel, locale: "en" | "ar"): string | null {
  for (let index = 0; index < model.branches.length; index += 1) {
    const problem = editValidation("branches", model, index, locale);
    if (problem) return problem;
  }
  return null;
}

function Branches({ draft, setDraft }: { draft: ProfileBranch | null; setDraft: (next: ProfileBranch | null) => void }) {
  const { locale, ctx, model, update } = useSetup();
  const t = (en: string, ar: string) => pick(locale, en, ar);
  const [editing, setEditing] = useState<number | null>(null);
  const drafted: ProfileModel = { ...model, branches: draft ? [draft] : [] };
  const draftProblem = draft ? editValidation("branches", drafted, 0, locale) : null;
  return (
    <>
      {model.branches.map((branch, index) => (
        <div key={index} className="grid gap-3 rounded-xl bg-muted/60 p-3" data-branch={index}>
          <button type="button" aria-expanded={editing === index} onClick={() => setEditing(editing === index ? null : index)} className="grid min-h-11 text-start">
            <span className="font-semibold"><bdi>{branch.name || t("Branch", "فرع")}</bdi></span>
            <span className="text-sm text-muted-foreground"><bdi>{branch.address}</bdi></span>
          </button>
          {editing === index && (
            <>
              <BranchEditor ctx={ctx} model={model} index={index} onChange={(next) => update((current) => ({ ...current, branches: next.branches }))} />
              <Button type="button" variant="ghost" className="min-h-11 justify-self-start text-destructive"
                onClick={() => { setEditing(null); update((current) => ({ ...current, branches: current.branches.filter((_, position) => position !== index) })); }}>{t("Remove this branch", "احذف هذا الفرع")}</Button>
            </>
          )}
        </div>
      ))}
      {draft ? (
        <div className="grid gap-3" data-branch-new>
          <p className="text-sm text-muted-foreground">{t("Another branch of yours? Add its name and address.", "لديك فرع آخر؟ أضف اسمه وعنوانه.")}</p>
          <BranchEditor ctx={ctx} model={drafted} index={0} onChange={(next) => setDraft(next.branches[0]!)} />
          {draft.name.trim() && draft.address.trim() && draftProblem && <p role="alert" className="text-sm text-destructive">{draftProblem}</p>}
          <Button type="button" size="touch" variant="secondary" className="h-12 text-base font-semibold" disabled={Boolean(draftProblem)}
            onClick={() => { update((current) => ({ ...current, branches: [...current.branches, draft] })); setDraft(null); }}>{t("Add this branch", "أضف هذا الفرع")}</Button>
        </div>
      ) : (
        <Button type="button" size="touch" variant="secondary" className="h-12 text-base font-semibold" onClick={() => setDraft(NEW_BRANCH)}><Plus aria-hidden="true" />{t("Add a branch", "أضف فرعًا")}</Button>
      )}
    </>
  );
}

function WifiBoxes({ form, setForm }: { form: WifiForm; setForm: (next: WifiForm) => void }) {
  const { locale, update } = useSetup();
  const t = (en: string, ar: string) => pick(locale, en, ar);
  const [left, setLeft] = useState(false);
  const problem = wifiProblem(form);
  const save = () => { setLeft(true); if (!wifiProblem(form)) update((current) => writeWifi(current, form)); };
  return (
    <>
      <label className="grid gap-1.5 text-sm font-semibold">
        {t("Network name", "اسم الشبكة")}
        <Input dir="auto" autoComplete="off" maxLength={32} className="h-12 text-base font-normal" value={form.ssid} onChange={(event) => setForm({ ...form, ssid: event.target.value })} onBlur={save} />
      </label>
      <label className="grid gap-1.5 text-sm font-semibold">
        {t("Password (leave empty if none)", "كلمة السر (اتركها فارغة إن لم توجد)")}
        <Input dir="ltr" autoComplete="off" maxLength={63} className="h-12 text-base font-normal" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} onBlur={save} />
      </label>
      {left && problem && <p role="alert" className="text-sm text-destructive">{wifiWords(problem, locale)}</p>}
    </>
  );
}

export const wifiWords = (problem: "name" | "password", locale: "en" | "ar") => (problem === "name"
  ? pick(locale, "Type the Wi-Fi network name.", "اكتب اسم شبكة الواي فاي.")
  : pick(locale, "A Wi-Fi password has 8 characters or more.", "كلمة سر الواي فاي 8 أحرف أو أكثر."));
