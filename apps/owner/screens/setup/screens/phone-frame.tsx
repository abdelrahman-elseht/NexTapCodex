// The phone-shaped picture at a checkpoint: what is given is drawn still inside a phone's shape, and pressing it opens
// more. Excludes what is drawn (a ScaledSiteFrame of height PHONE_PAGE_HEIGHT) and what the press opens.
import type { ReactNode } from "react";

/** The height to give ScaledSiteFrame, so that the picture has a phone's shape. */
export const PHONE_PAGE_HEIGHT = 600;

export function PhoneFrame({ label, onPress, children }: { /** What pressing it does, for a screen reader. */ label: string; onPress: () => void; children: ReactNode }) {
  return (
    <div className="relative mx-auto w-[220px] overflow-hidden rounded-2xl border" data-phone-picture>
      {children}
      <button type="button" aria-label={label} onClick={onPress}
        className="absolute inset-0 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset" />
    </div>
  );
}
