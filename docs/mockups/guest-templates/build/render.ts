// Renders the real guest page (demo fixture, English and Arabic) with the repo's own renderer.
// Bundled and run by run.sh; writes raw HTML into GT_WORK. Not part of any app build.
import { writeFileSync } from "node:fs";
import { renderSitePage } from "../../../../workers/phase1-foundation/src/profile-ui/site/render-site-page";
import { northsideDemoProfile } from "../../../../workers/phase1-foundation/src/profile-ui/demo-fixtures";
import { northsideDemoProfileAr } from "../../../../workers/phase1-foundation/src/profile-ui/site/site-demo-ar";

const work = process.env.GT_WORK ?? "/tmp/nextap-guest-templates-work";
// publicPageSlug turns on the dine-in group order button, as on a published page.
writeFileSync(`${work}/raw-en.html`, renderSitePage(northsideDemoProfile, { publicPageSlug: "northside-coffee" }));
writeFileSync(`${work}/raw-ar.html`, renderSitePage(northsideDemoProfileAr, { publicPageSlug: "northside-coffee" }));
