/** What the signed-in staff role may do (GET /admin/me, read once), and the line under a button it may not use: the
 * button stays, grey, and the line names the role and who to ask (docs/specs/ui-refactor/TASKS.md section 8, S-10).
 * The Worker checks every write; this only saves people filling a form it would refuse. */
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { StaffMe } from "./staff-api";
import { roleLabel } from "./screens/staff-access-model";

/** A capability of security/capabilities.ts, or answering new web-address requests (granted per person). */
export type StaffRight = "edit" | "media" | "publish" | "inventory" | "export" | "delete" | "leads:read" | "entitlement:manage" | "leads:export" | "palettes:manage" | "address-requests";

const administrator: [string, string] = ["an administrator", "مسؤول"];
const editor: [string, string] = ["an editor or an administrator", "محرر أو مسؤول"];
const stock: [string, string] = ["someone with the Inventory role or an administrator", "موظف بدور إدارة المخزون أو مسؤول"];
const whoToAsk: Record<StaffRight, [string, string]> = {
  edit: editor, media: editor, publish: ["a publisher or an administrator", "ناشر أو مسؤول"], inventory: stock, export: stock,
  delete: administrator, "leads:read": ["an administrator or an auditor", "مسؤول أو مراجع"], "entitlement:manage": administrator, "leads:export": administrator, "palettes:manage": administrator, "address-requests": administrator,
};

const RightsContext = createContext<StaffMe | null>(null);

export function StaffRightsProvider({ me, children }: { me: StaffMe | null; children: ReactNode }) {
  return <RightsContext.Provider value={me}>{children}</RightsContext.Provider>;
}

export function StaffRights({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<StaffMe | null>(null);
  // This provider is in the first file every screen downloads: import the service client and the shared request
  // helpers only on demand, or everything behind them lands in that file. A failed read leaves every button usable.
  useEffect(() => {
    const controller = new AbortController();
    import("./staff-api").then(({ staffApi }) => staffApi.me(controller.signal)).then((result) => setMe(result.data)).catch(() => {});
    return () => controller.abort();
  }, []);
  return <StaffRightsProvider me={me}>{children}</StaffRightsProvider>;
}

/** Unknown rights (still being read, or the read failed) block nothing. */
export function mayDo(me: StaffMe | null, right: StaffRight): boolean {
  if (!me?.capabilities) return true;
  return right === "address-requests" ? me.addressRequests : me.capabilities.includes(right);
}

export function useAllowed(right: StaffRight): boolean {
  return mayDo(useContext(RightsContext), right);
}

/** `does` finishes "Your role can't …" and its Arabic "دورك لا يسمح …". Renders nothing for a role that may. */
export function NoRight({ right, does, locale }: { right: StaffRight; does: [en: string, ar: string]; locale: "en" | "ar" }) {
  const me = useContext(RightsContext);
  if (!me || mayDo(me, right)) return null;
  const at = locale === "ar" ? 1 : 0;
  const role = roleLabel(me.role, locale);
  return <p className="text-xs text-muted-foreground">{locale === "ar"
    ? `دورك (${role}) لا يسمح ${does[at]}. اطلب من ${whoToAsk[right][at]}.`
    : `Your role (${role}) can't ${does[at]}. Ask ${whoToAsk[right][at]}.`}</p>;
}
