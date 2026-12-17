// Owns where the owner-photo tests find their sample photos and write their evidence; no test logic here.
// The 14 PNGs in this folder are the photo set every quality/size measurement in tests/unit/owner-photo-*.test.ts uses.
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const samplePhotoFolder = fileURLToPath(new URL(".", import.meta.url));

// Windows dev machines keep test output on the E: SSD; elsewhere (Linux CI, cloud agents) it goes to the OS temp folder.
export const evidenceRoot =
  process.env.NEXTAP_EVIDENCE_DIR ?? (process.platform === "win32" ? "E:/nextap-tmp/evidence" : join(tmpdir(), "nextap-evidence"));
