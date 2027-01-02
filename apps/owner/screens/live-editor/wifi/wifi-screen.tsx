// Owns "What is your Wi-Fi?" (docs/specs/ui-refactor/PAGE_EDITOR_SCREEN.md): the guest's window on top, the network name
// and password, and whether guests give their details first. The network saves when both boxes are right and one is left,
// or on Done. Excludes what guests are asked (wifi-ask.tsx) and reading and writing (use-wifi.ts).
import { useEffect, useMemo, useRef, useState } from "react";
import { LoaderCircle, Pencil } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/apps/shared/components/ui/button";
import { pathFor } from "../../../ui";
import { pick } from "../copy";
import { SwitchRow } from "../editors/controls";
import type { EditorContext } from "../editors/photo-picker";
import { useCloseWarning, useLeaveAsk, viewToo } from "../leave-ask";
import { useSaveOnPageLeave } from "../use-save-on-page-leave";
import { PagePicture } from "../picture/page-picture";
import type { ProfileModel } from "../profile-model";
import { TextBox } from "../question-screen/answers";
import { QuestionScreen } from "../question-screen/question-screen";
import { useWifi, passwordProblem, ssidProblem, wifiCode, type WifiWrites } from "./use-wifi";
import { WifiAsk } from "./wifi-ask";
import { wifiCut, type WifiWindow } from "./wifi-picture";

const NOTHING = {} as ProfileModel;

export type WifiScreenProps = {
  ctx: EditorContext;
  model: ProfileModel;
  writes: WifiWrites;
  /** The questions before the password are open. */
  asking: boolean;
  onAsk: () => void;
  onBack?: (() => void) | undefined;
  /** On the app's own Wi-Fi address: the "?" beside the title. */
  corner?: React.ReactNode;
  /** The same on "What do you ask". */
  askCorner?: React.ReactNode;
  /** Leaves the questions for the Wi-Fi screen. */
  onBackFromAsk: () => void;
  onSaved: () => void;
};

export function WifiScreen(props: WifiScreenProps) {
  const { ctx, model, writes, asking, onBack } = props;
  const { locale } = ctx;
  const t = (en: string, ar: string) => pick(locale, en, ar);
  const wifi = useWifi(ctx, writes, props.onSaved);
  const navigate = useNavigate();
  if (!wifi.form || !wifi.network) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-4" data-testid="page-wifi">
        {wifi.loadError ? (
          <>
            <p role="alert" className="text-center text-sm text-destructive">{wifi.loadError}</p>
            <Button type="button" variant="outline" className="min-h-11" onClick={() => void wifi.reload()}>{t("Try again", "حاول مرة أخرى")}</Button>
            {onBack && <Button type="button" variant="ghost" className="min-h-11" onClick={onBack}>{t("Back", "رجوع")}</Button>}
          </>
        ) : <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><LoaderCircle aria-hidden="true" className="size-4 animate-spin" />{t("Loading Wi-Fi", "جارٍ تحميل الواي فاي")}</p>}
      </div>
    );
  }
  const picture = (shown: WifiWindow) => <Picture ctx={ctx} model={model} shown={shown} />;
  if (asking && wifi.network.entitled) {
    return <WifiAsk corner={props.askCorner} locale={locale} language={model.language} form={wifi.form} state={wifi.state} save={wifi.saveForm} settled={wifi.settled} clashed={wifi.clashed} reset={wifi.reset} picture={picture} onBack={props.onBackFromAsk}
      onAnswers={() => void navigate(pathFor(ctx.businessId, ctx.pageId, "leads"))} />;
  }
  return <Network {...props} wifi={wifi} picture={picture} />;
}

/** The guest page draws its Wi-Fi window only for a page with Wi-Fi, so the picture always says it has one. */
function Picture({ ctx, model, shown }: { ctx: EditorContext; model: ProfileModel; shown: WifiWindow }) {
  const { locale } = ctx;
  const drawn = useMemo(() => ({ ...model, wifi: { slug: "wifi", skipEnabled: false, fields: [], ...(model.wifi as object | undefined), ssid: "-" } }) as ProfileModel, [model]);
  const key = JSON.stringify(shown);
  const cut = useMemo(() => wifiCut(shown), [key]);
  return <PagePicture businessId={ctx.businessId} pageId={ctx.pageId} locale={locale} model={drawn} cut={cut} testId="wifi-picture" help="wifi.picture"
    title={pick(locale, "What guests see", "ما يراه العملاء")} maxHeight="max(150px, 36dvh)" />;
}

function Network({ ctx, onBack, corner, onAsk, wifi, picture }: WifiScreenProps & { wifi: ReturnType<typeof useWifi>; picture: (shown: WifiWindow) => React.ReactNode }) {
  const { locale } = ctx;
  const t = (en: string, ar: string) => pick(locale, en, ar);
  const form = wifi.form!, network = wifi.network!;
  const [ssid, setSsid] = useState(network.ssid);
  const [password, setPassword] = useState(network.password ?? "");
  // A saved network without a password is open; one never set up starts with a password, the safer choice.
  const [open, setOpen] = useState(network.password === null && network.ssid.trim() !== "");
  const [touched, setTouched] = useState(false);
  const [left, setLeft] = useState({ ssid: false, password: false });

  // Another phone's version was loaded: the boxes follow it.
  useEffect(() => {
    if (touched) return;
    setSsid(network.ssid);
    setPassword(network.password ?? "");
  }, [network.ssid, network.password]);

  // The owner chose between this phone's change and another phone's: the boxes show what was chosen.
  useEffect(() => {
    const chosen = wifi.reset.network;
    if (!chosen) return;
    setSsid(chosen.ssid);
    setPassword(chosen.password ?? "");
    setOpen(chosen.password === null && chosen.ssid.trim() !== "");
    setTouched(true);
  }, [wifi.reset.version]);

  const typed = { ssid, password: open ? null : password };
  const ssidError = ssidProblem(ssid, locale), passwordError = passwordProblem(typed.password, locale);
  const good = !ssidError && !passwordError;
  const nothing = !network.ssid && !ssid.trim() && !password;
  const unsaved = touched && network.entitled && !nothing && !(ssid.trim() === network.ssid && typed.password === network.password);

  async function saveTyped(): Promise<boolean> {
    if (!unsaved) return wifi.settled();
    if (!good) return false;
    setTouched(false);
    const ok = await wifi.saveNetwork(typed);
    if (!ok) setTouched(true);
    return ok;
  }
  const leaving = useRef(saveTyped);
  leaving.current = saveTyped;
  useEffect(() => () => { void leaving.current(); }, []);
  useSaveOnPageLeave(() => unsaved && saveTyped());
  const leave = useLeaveAsk({ open: true, visit: 1, working: NOTHING }, NOTHING, locale, () => onBack?.(), viewToo);
  // Leaving before choosing, or after a save that did not go through, would drop what was typed, so it asks first.
  const failed = wifi.state.status === "error";
  useEffect(() => { if ((unsaved && !good) || wifi.clashed || failed) leave.typed(); else leave.stored(); });
  useCloseWarning(() => unsaved || failed);

  const shownPassword = open ? null : password;
  const code = useMemo(() => (ssid.trim() ? wifiCode({ ssid: ssid.trim(), password: open ? null : password || null }) : null), [ssid, password, open]);
  const asks = form.fields.map((field) => field.label).join(t(", ", "، "));
  const locked = !network.entitled;

  function openNetwork(next: boolean) {
    setOpen(next);
    setTouched(true);
    setLeft((current) => ({ ...current, password: false }));
    // With a name already there, "no password" is a whole answer.
    if (next && !ssidError && !locked) void wifi.saveNetwork({ ssid, password: null }).then((ok) => { if (ok) setTouched(false); });
  }

  return (
    <>
      <QuestionScreen locale={locale} testId="page-wifi" onBack={onBack ? leave.request : undefined} corner={corner} save={wifi.state} title={t("What is your Wi-Fi?", "ما بيانات الواي فاي عندك؟")}
        picture={picture({ side: "code", ssid, password: shownPassword, qrSvg: code })}
        onDone={async () => {
          setLeft({ ssid: true, password: true });
          const ok = await saveTyped();
          if (ok) onBack?.();
          return ok;
        }}
        foot={locked ? undefined : (
          <div className="grid gap-2 py-2" data-help="wifi.ask">
            <div data-help="wifi.form-switch">
              <SwitchRow checked={form.enabled} onCheckedChange={(enabled) => void wifi.saveForm({ ...form, enabled })}
                label={t("Ask guests for their details first", "اطلب بيانات العميل أولًا")} />
            </div>
            {form.enabled && (
              <button type="button" data-help="wifi.asked" onClick={() => { void saveTyped(); onAsk(); }}
                className="flex min-h-12 w-full items-center gap-2 rounded-xl border-2 border-input px-3 text-start font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
                <span className="min-w-0 flex-1 truncate">{asks ? t(`You ask: ${asks}`, `تطلب: ${asks}`) : t("You ask: nothing yet", "تطلب: لا شيء بعد")}</span>
                <Pencil aria-hidden="true" className="size-5 shrink-0" />
              </button>
            )}
          </div>
        )}>
        {locked && <p className="text-sm text-muted-foreground" data-help="wifi.locked">{t("Visitor Wi-Fi is not included in your plan, so these details cannot be saved.", "الواي فاي للزوار غير مشمول في خطتك، لذلك لا يمكن حفظ هذه التفاصيل.")}</p>}
        <div className="grid gap-3" data-help="wifi.section">
          <TextBox id="wifi-ssid" help="wifi.network" label={t("Network name", "اسم الشبكة")} value={ssid} maxLength={32} disabled={locked} autoComplete="off" autoCapitalize="none"
            placeholder={t("Type the network name", "اكتب اسم الشبكة")} error={left.ssid && !nothing ? ssidError : undefined}
            onChange={(event) => { setSsid(event.target.value); setTouched(true); }} onBlur={() => { if (ssid) setLeft((current) => ({ ...current, ssid: true })); void saveTyped(); }} />
          {open ? <p className="text-sm font-medium">{t("It has no password.", "الشبكة بلا كلمة مرور.")}</p> : (
            <TextBox id="wifi-password" help="tour.wifi.password" label={t("Password", "كلمة المرور")} value={password} maxLength={63} disabled={locked} autoComplete="off" autoCapitalize="none" spellCheck={false}
              placeholder={t("Type the password", "اكتب كلمة المرور")} error={left.password && !nothing ? passwordError : undefined}
              onChange={(event) => { setPassword(event.target.value); setTouched(true); }} onBlur={() => { if (password) setLeft((current) => ({ ...current, password: true })); void saveTyped(); }} />
          )}
          <Button type="button" variant="link" className="min-h-11 justify-self-start px-0 font-semibold text-foreground underline underline-offset-4" data-help="tour.wifi.open" disabled={locked} onClick={() => openNetwork(!open)}>
            {open ? t("It has a password", "الشبكة لها كلمة مرور") : t("It has no password", "الشبكة بلا كلمة مرور")}
          </Button>
        </div>
      </QuestionScreen>
      {leave.question}
    </>
  );
}
