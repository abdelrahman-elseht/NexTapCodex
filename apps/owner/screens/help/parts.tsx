// Small pieces shared by Help home and the topic page.
import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, ChevronRight } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { contactUrl } from "../../contact";
import type { Device, Locale, Picture } from "../../help/types";
import { helpWords } from "./words";

/** A Help picture, lazy, in a box of its own size from the start so nothing moves when it arrives. A step without one, or
 *  whose file did not load (offline, replaced by a newer version), shows nothing: never an empty box. `frame` styles the
 *  area around it. */
export function Shot({ picture, locale, frame }: { picture?: Picture | undefined; locale: Locale; frame?: string }) {
  const [failed, setFailed] = useState("");
  const src = picture?.src[locale];
  if (!picture || !src || failed === src) return null;
  const box = (
    <span aria-hidden="true" className="block w-full overflow-hidden rounded-lg border bg-card" style={{ aspectRatio: `${picture.width} / ${picture.height}` }} data-help-shot>
      <img key={src} src={src} width={picture.width} height={picture.height} alt="" loading="lazy" decoding="async" className="size-full object-cover" onError={() => setFailed(src)} />
    </span>
  );
  return frame ? <div className={frame}>{box}</div> : box;
}

export function Row({ to, children }: { to: string; children: ReactNode }) {
  return (
    <li className="border-b">
      <Link to={to} className="flex min-h-13 items-center justify-between gap-3 rounded-sm py-3 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <span className="min-w-0 break-words">{children}</span>
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
      </Link>
    </li>
  );
}

export function BackButton({ locale, onClick }: { locale: Locale; onClick: () => void }) {
  return (
    <Button type="button" variant="outline" size="touch-icon" className="justify-self-start" aria-label={helpWords[locale].back} onClick={onClick}>
      <ArrowLeft aria-hidden="true" className="rtl:rotate-180" />
    </Button>
  );
}

export function Contact({ locale, quiet }: { locale: Locale; quiet?: boolean }) {
  return (
    <Button size="touch" variant={quiet ? "ghost" : "secondary"} className={quiet ? "w-full font-normal text-muted-foreground" : "min-h-13 w-full"}
      nativeButton={false} render={<a href={contactUrl("help", locale)} target="_blank" rel="noreferrer" />}>
      {helpWords[locale].contact}
    </Button>
  );
}

/** The phone or computer in the reader's hand, listed first. */
export function ownDevice(agent: string, touchPoints: number): Device {
  if (/iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && touchPoints > 1)) return "iphone";
  if (/SamsungBrowser/.test(agent)) return "samsung";
  if (/Android/.test(agent)) return "android";
  if (/Macintosh/.test(agent) && !/Chrome|Edg|Firefox/.test(agent)) return "mac";
  return "computer";
}
