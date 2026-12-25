// Owns what the page editor knows about the page style: which one the page has, whether the owner may still choose it, and
// the one-time choice. Excludes the screen that picks it (style-screen.tsx).
import { useEffect, useRef, useState } from "react";
import { chooseOwnerTemplate, ownerBusinessRequest, type OwnerProfilePalettes } from "@/apps/owner/api";

type Options = Pick<OwnerProfilePalettes, "brand" | "canChooseTemplate">;

export type StyleChoice = {
  /** Null until read. */
  options: Options | null;
  failed: boolean;
  retry: () => void;
  /** The style is not chosen yet and the owner may choose it. */
  waiting: boolean;
  /** Chosen on this visit, so a lesson can tell it from one already set. */
  chosenNow: boolean;
  busy: boolean;
  error: string;
  clearError: () => void;
  choose: (id: string) => Promise<boolean>;
};

export function useStyleChoice(businessId: string): StyleChoice {
  const [options, setOptions] = useState<Options | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [chosenNow, setChosenNow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const saving = useRef(false);

  useEffect(() => {
    const request = new AbortController();
    setFailed(false);
    ownerBusinessRequest<Options>(businessId, "/profile-palettes", { signal: request.signal })
      .then((value) => { if (!request.signal.aborted) setOptions(value); })
      .catch(() => { if (!request.signal.aborted) setFailed(true); });
    return () => request.abort();
  }, [businessId, attempt]);

  async function choose(id: string) {
    if (!options?.canChooseTemplate || saving.current) return false;
    saving.current = true;
    setBusy(true);
    setError("");
    try {
      const brand = await chooseOwnerTemplate(businessId, id, options.brand.revision);
      setOptions({ canChooseTemplate: false, brand: { ...options.brand, ...brand, siteTemplateId: brand.siteTemplateId ?? id } });
      setChosenNow(true);
      return true;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
      // another phone may have chosen meanwhile: read again
      setAttempt((value) => value + 1);
      return false;
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return { options, failed, retry: () => setAttempt((value) => value + 1), waiting: Boolean(options?.canChooseTemplate), chosenNow, busy, error, clearError: () => setError(""), choose };
}
