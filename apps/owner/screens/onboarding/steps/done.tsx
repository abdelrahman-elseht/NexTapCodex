// Owns the done step: the page is live. Its link, share and copy buttons, and the Share & QR screen (reused, not rebuilt).
import { useState } from "react";
import { Link } from "react-router-dom";
import { Check, Copy, QrCode, Share2 } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { absoluteProfileUrl } from "@/apps/shared/qr/profile-qr-files";
import { pathFor } from "@/apps/owner/ui";
import type { OnboardingCopy } from "../copy";

type Props = { t: OnboardingCopy; businessId: string; pageId: string; url: string | null; personName: string; title: string };

export function DoneStep({ t, businessId, pageId, url, personName, title }: Props) {
  const [copied, setCopied] = useState(false);
  const address = url ? absoluteProfileUrl(url) : "";
  async function share() {
    if (!address) return;
    if (typeof navigator.share === "function") await navigator.share({ title, url: address }).catch(() => undefined);
    else await copy();
  }
  async function copy() {
    if (!address) return;
    await navigator.clipboard?.writeText(address).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 2000); }, () => undefined);
  }
  return (
    <div className="ob-fill grid justify-items-center gap-3 pt-6 text-center">
      <span className="flex size-[60px] items-center justify-center rounded-full bg-muted"><Check aria-hidden="true" className="size-7" /></span>
      <h1 className="text-[22px] font-semibold">{t.done.title}</h1>
      {t.done.congrats(personName) && <p className="text-base text-muted-foreground">{t.done.congrats(personName)}</p>}
      {address && <bdi dir="ltr" className="break-all text-sm text-muted-foreground" data-testid="page-link">{address.replace(/^https?:\/\//, "")}</bdi>}
      <div className="mt-2 grid w-full gap-2">
        <Button type="button" size="touch" className="h-12 text-base" disabled={!address} onClick={() => void share()}><Share2 aria-hidden="true" />{t.done.share}</Button>
        <div className="grid grid-cols-2 gap-2">
          <Button type="button" size="touch" variant="outline" className="h-12" disabled={!address} onClick={() => void copy()}>{copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}{copied ? t.done.copied : t.done.copy}</Button>
          <Button nativeButton={false} size="touch" variant="outline" className="h-12" render={<Link to={pathFor(businessId, pageId, "share")} />}><QrCode aria-hidden="true" />{t.done.qr}</Button>
        </div>
      </div>
    </div>
  );
}
