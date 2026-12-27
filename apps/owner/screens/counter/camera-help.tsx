// Owns "how to allow the camera" on the cashier phone: a few numbered steps for the phone in the cashier's hand (iPhone or
// Android, browser tab or Home Screen app), each with a small picture of what to press. The reader is assumed to know
// nothing about phones (owner, 2026-12-25). Shown by free-code-scan.tsx under "Take a photo of the code" when the camera
// was refused. Menu names are the phone's own, so the Arabic adds the English word a phone set to English shows.
import type { ReactNode } from "react";
import { ArrowUp, Camera, ChevronRight, EllipsisVertical, Lock, Settings } from "lucide-react";
import { whereOpenSafe, type WhereOpen } from "../../order-history/safety";

export type Step = { en: string; ar: string; picture?: (ar: boolean) => ReactNode };

const box = "flex min-h-11 w-full items-center gap-2 rounded-lg border bg-background px-3 py-1.5 text-sm";
const key = "inline-flex min-h-8 min-w-8 shrink-0 items-center justify-center rounded-md bg-primary px-2 font-semibold text-primary-foreground";

/** The browser's address line, with the button to press filled in. */
const address = (press: ReactNode, host: string) => () => (
  <div className={box} dir="ltr"><span className={key}>{press}</span><span className="min-w-0 truncate rounded-full bg-muted px-3 py-1 text-muted-foreground">{host}</span></div>
);
/** One line of a menu, the one to press. */
const menu = (en: string, arabic: string, icon?: ReactNode) => (ar: boolean) => (
  <div className={box}>{icon && <span className={key}>{icon}</span>}<span className="min-w-0 flex-1 font-medium">{ar ? arabic : en}</span>
    <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" /></div>
);
/** A setting turned to "Allow". */
const allowed = (ar: boolean) => (
  <div className={box}><Camera aria-hidden="true" className="size-4 shrink-0" /><span className="min-w-0 flex-1 font-medium">{ar ? "الكاميرا" : "Camera"}</span>
    <span className={key}>{ar ? "سماح" : "Allow"}</span></div>
);
const swipe = () => (
  <div className={box}><span className={key}><ArrowUp aria-hidden="true" className="size-4" /></span><span className="h-1.5 w-24 rounded-full bg-foreground/60" /></div>
);

const tryAgain: Step = { en: "Come back here and press Try again.", ar: "ارجع إلى هنا واضغط «حاول مرة أخرى»." };

/** The steps for one phone, and what to check if it still does not open. */
export function cameraSteps(where: WhereOpen | null, host: string): { steps: Step[]; still?: Step } {
  const browser = where?.browser ?? "";
  const phoneSettings: Step = {
    en: `Still closed? Open the phone's Settings, then Apps, ${browser}, Permissions, Camera, and choose Allow.`,
    ar: `ما زالت لا تفتح؟ افتح إعدادات الهاتف، ثم التطبيقات (Apps)، ثم ${browser}، ثم الأذونات (Permissions)، ثم الكاميرا، واختر «سماح».`,
  };
  if (where?.device === "iphone") {
    if (where.installed) return {
      steps: [
        { en: "Close this app: slide one finger up from the bottom of the screen, stop in the middle, then slide the app away. If the phone has a round button under the screen, press it twice.",
          ar: "أغلق هذا التطبيق: اسحب إصبعك من أسفل الشاشة إلى أعلى وتوقف في المنتصف، ثم اسحب التطبيق بعيدًا. إذا كان في الهاتف زر مستدير أسفل الشاشة فاضغطه مرتين.", picture: swipe },
        { en: "Open it again from its picture on the phone.", ar: "افتحه مرة أخرى من صورته على الهاتف." },
        { en: "Press the scan button again. When the phone asks about the camera, press Allow.", ar: "اضغط زر المسح مرة أخرى. عندما يسأل الهاتف عن الكاميرا اضغط «سماح» (Allow).", picture: allowed },
      ],
      still: { en: "The phone does not ask? Open Settings (the grey wheel), then Apps, Safari, Camera, and choose Ask.",
        ar: "الهاتف لا يسأل؟ افتح الإعدادات (الترس الرمادي)، ثم التطبيقات (Apps)، ثم Safari، ثم الكاميرا، واختر «اسأل» (Ask)." },
    };
    if (browser === "Safari") return {
      steps: [
        { en: "Press aA or ••• next to the address. It is at the bottom or the top of the screen.", ar: "اضغط aA أو ••• بجانب العنوان. تجده أسفل الشاشة أو أعلاها.", picture: address("aA", host) },
        { en: "Press Website Settings.", ar: "اضغط «إعدادات موقع الويب» (Website Settings).", picture: menu("Website Settings", "إعدادات موقع الويب", <Settings aria-hidden="true" className="size-4" />) },
        { en: "Next to Camera, choose Allow.", ar: "بجانب «الكاميرا» (Camera) اختر «سماح» (Allow).", picture: allowed },
        tryAgain,
      ],
    };
    return {
      steps: [
        { en: "Open Settings on the phone: the grey wheel.", ar: "افتح «الإعدادات» (Settings) في الهاتف: الترس الرمادي.", picture: menu("Settings", "الإعدادات", <Settings aria-hidden="true" className="size-4" />) },
        { en: `Press Apps, then ${browser}.`, ar: `اضغط «التطبيقات» (Apps)، ثم ${browser}.`, picture: menu(browser, browser) },
        { en: "Turn Camera on.", ar: "شغّل «الكاميرا» (Camera).", picture: allowed },
        tryAgain,
      ],
    };
  }
  if (where?.device === "android") {
    if (browser === "Samsung Internet") return {
      steps: [
        { en: "Open the Samsung Internet browser and press the three lines at the bottom.", ar: "افتح متصفح Samsung Internet واضغط الخطوط الثلاثة في الأسفل." },
        { en: "Press Settings, then Sites and downloads, then Site permissions, then Camera.", ar: "اضغط «الإعدادات»، ثم «المواقع والتنزيلات»، ثم «أذونات المواقع»، ثم «الكاميرا».", picture: menu("Site permissions", "أذونات المواقع") },
        { en: `Find ${host} and turn it on.`, ar: `ابحث عن ${host} وشغّله.`, picture: allowed },
        tryAgain,
      ],
      still: phoneSettings,
    };
    if (where.installed) return {
      steps: [
        { en: `Open the ${browser} browser, not this app.`, ar: `افتح متصفح ${browser}، وليس هذا التطبيق.`, picture: menu(browser, browser) },
        { en: "Press the three dots at the top, then Settings, then Site settings, then Camera.", ar: "اضغط النقاط الثلاث في الأعلى، ثم «الإعدادات»، ثم «إعدادات المواقع الإلكترونية» (Site settings)، ثم «الكاميرا».",
          picture: menu("Site settings", "إعدادات المواقع الإلكترونية", <EllipsisVertical aria-hidden="true" className="size-4" />) },
        { en: `Press ${host} and choose Allow.`, ar: `اضغط ${host} واختر «سماح» (Allow).`, picture: allowed },
        { en: "Open this app again and press Try again.", ar: "افتح هذا التطبيق مرة أخرى واضغط «حاول مرة أخرى»." },
      ],
      still: phoneSettings,
    };
    return {
      steps: [
        { en: "Press the small sign just before the site's address, at the top: a lock or two short lines.", ar: "اضغط العلامة الصغيرة بجانب عنوان الموقع في الأعلى: قفل أو خطان قصيران.", picture: address(<Lock aria-hidden="true" className="size-4" />, host) },
        { en: "Press Permissions, then Camera.", ar: "اضغط «الأذونات» (Permissions)، ثم «الكاميرا» (Camera).", picture: menu("Permissions", "الأذونات") },
        { en: "Turn Camera on, or choose Allow.", ar: "شغّل الكاميرا، أو اختر «سماح» (Allow).", picture: allowed },
        tryAgain,
      ],
      still: phoneSettings,
    };
  }
  return {
    steps: [
      { en: "Press the small sign just before the site's address.", ar: "اضغط العلامة الصغيرة بجانب عنوان الموقع.", picture: address(<Lock aria-hidden="true" className="size-4" />, host) },
      { en: "Set Camera to Allow.", ar: "اجعل الكاميرا «سماح» (Allow).", picture: allowed },
      tryAgain,
    ],
  };
}

export function CameraHelp({ ar }: { ar: boolean }) {
  const { steps, still } = cameraSteps(whereOpenSafe(), window.location.host);
  return (
    <section className="grid gap-3 border-t pt-3" data-testid="camera-help">
      <h2 className="text-base font-semibold">{ar ? "لفتح الكاميرا هنا في المرة القادمة:" : "To open the camera here next time:"}</h2>
      <ol className="grid gap-4">
        {steps.map((step, index) => (
          <li key={step.en} className="flex gap-3">
            <span aria-hidden="true" className="flex size-7 shrink-0 items-center justify-center rounded-md bg-muted text-sm font-semibold">{index + 1}</span>
            <div className="grid min-w-0 flex-1 gap-2"><p className="text-base leading-snug">{ar ? step.ar : step.en}</p>{step.picture?.(ar)}</div>
          </li>
        ))}
      </ol>
      {still && <p className="text-sm text-muted-foreground">{ar ? still.ar : still.en}</p>}
    </section>
  );
}
