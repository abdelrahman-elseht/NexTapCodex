// "Copy the editing link": the page editor's address for the team (not the customers' link, which is on Share).
import { useState } from "react";
import { pathFor } from "./ui";

export function useCopyEditingLink(businessId: string, pageId: string) {
  const [copied, setCopied] = useState(false);
  const copy = () => void navigator.clipboard?.writeText(window.location.origin + pathFor(businessId, pageId, "pages")).then(() => {
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  });
  return { copied, copy };
}
