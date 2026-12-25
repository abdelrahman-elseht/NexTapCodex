// The Pages route: the live editor with its open part read from the address, and its link to Products.
import { useNavigate } from "react-router-dom";
import type { Access } from "@/apps/owner/destinations";
import type { ContextProps } from "@/apps/owner/types";
import { pathFor } from "@/apps/owner/ui";
import LiveEditor from "../live-editor-screen";
import { usePageViewAddress } from "./page-view";

export default function PagesRoute(props: ContextProps & { onToggleLocale: () => void; access?: Access }) {
  const address = usePageViewAddress();
  const navigate = useNavigate();
  return <LiveEditor {...props} {...address} onProducts={() => void navigate(pathFor(props.businessId, props.pageId, "catalog"))} />;
}
