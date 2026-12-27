// Owns how a saved Wi-Fi network goes back into the draft on screen, the same way the server writes it into the draft
// (domain/wifi-network.ts saveOwnerWifiNetwork). Excludes saving.
import type { ProfileModel } from "../profile-model";
import type { useProfileDraft } from "../use-profile-draft";
import type { Network, WifiWrites } from "./use-wifi";

export function withNetwork(model: ProfileModel, network: Network & { qrSvg: string | null }): Partial<ProfileModel> {
  const existing = (model.wifi ?? {}) as Record<string, unknown>;
  const wifi: Record<string, unknown> = {
    ...existing,
    slug: typeof existing.slug === "string" && existing.slug ? existing.slug : "wifi",
    skipEnabled: typeof existing.skipEnabled === "boolean" ? existing.skipEnabled : false,
    ssid: network.ssid,
  };
  if (network.password === null) delete wifi.password; else wifi.password = network.password;
  if (network.qrSvg) wifi.qrSvg = network.qrSvg; else delete wifi.qrSvg;
  return { wifi } as Partial<ProfileModel>;
}

export function wifiWrites(draft: ReturnType<typeof useProfileDraft>, model: () => ProfileModel | null): WifiWrites {
  return {
    flush: () => draft.flush(),
    savedRevision: draft.savedRevision,
    reload: draft.reload,
    adoptNetwork: (revision, network) => {
      const current = model();
      draft.adoptDraftRevision(revision, current ? withNetwork(current, network) : undefined);
    },
  };
}
